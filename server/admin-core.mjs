// Admin API core: password login, signed sessions, and banner and cultivar-edit reads/writes.
// Plain Node, no dependencies, and no HTTP framework -- the same handler runs behind the
// local dev server (scripts/admin-server.mjs), the test server (tests/serve.mjs) and an
// AWS Lambda (server/lambda.mjs). Storage is passed in, so files locally and S3 in prod.
//
// Routes (relative to the API base, e.g. /api/admin):
//   POST /login    {password}      -> {token, expiresAt}
//   GET  /banner                   -> banner JSON
//   PUT  /banner   (Bearer token)  -> saved banner JSON
//   GET  /session  (Bearer token)  -> {ok: true, expiresAt}
//   GET  /cultivars                -> all cultivar edits {cultivars: {id: edit}}
//   PUT  /cultivars/:id  (Bearer)  -> saved edit: corrections, added or removed rounds, or a
//                                     whole trial added in /admin (see lib/cultivar-validate.mjs).
//                                     An empty edit restores the sheet's values, or deletes an
//                                     added trial.
//   POST /photos/:id  (Bearer)      {type, photo, thumb} -> {file}: stores one round photo and its
//                                     thumbnail (base64 JPEG or WebP, already resized in the
//                                     browser). The photo only shows once a saved edit lists it.

import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import { validateBanner } from '../lib/banner-validate.mjs';
import {
  isCultivarId, isEmptyEdit, validateCultivarEdit, thumbName, PHOTO_MAX_BYTES, THUMB_MAX_BYTES,
} from '../lib/cultivar-validate.mjs';

export { validateBanner };

const SESSION_HOURS = 8;
const MAX_FAILED_LOGINS = 5;
const LOCKOUT_MS = 15 * 60 * 1000;

const sha256 = (s) => createHash('sha256').update(String(s)).digest();
const b64url = (b) => Buffer.from(b).toString('base64url');

export function createAdminApi({ password, sessionSecret = '', store, now = () => Date.now() }) {
  if (!password || password.length < 12) {
    throw new Error('ADMIN_PASSWORD must be set and at least 12 characters');
  }
  const secret = sessionSecret || randomBytes(32).toString('hex');
  const passwordDigest = sha256(password);
  const failures = new Map(); // ip -> {count, until}

  const sign = (payload) => {
    const body = b64url(JSON.stringify(payload));
    return `${body}.${b64url(createHmac('sha256', secret).update(body).digest())}`;
  };
  const verify = (token) => {
    const [body, mac] = String(token || '').split('.');
    if (!body || !mac) return null;
    const expected = createHmac('sha256', secret).update(body).digest();
    const given = Buffer.from(mac, 'base64url');
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    try {
      const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
      return payload.exp > now() ? payload : null;
    } catch {
      return null;
    }
  };
  const bearer = (headers) => /^Bearer (.+)$/i.exec(headers.authorization || headers.Authorization || '')?.[1];

  const json = (status, data) => ({
    status,
    headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' },
    body: JSON.stringify(data),
  });

  async function handle({ method, path, headers = {}, body = '', ip = 'unknown' }) {
    const route = `${method.toUpperCase()} ${path.replace(/\/+$/, '') || '/'}`;
    try {
      if (route === 'POST /login') {
        const f = failures.get(ip);
        if (f && f.count >= MAX_FAILED_LOGINS && f.until > now()) {
          return json(429, { error: 'Too many attempts. Try again in a few minutes.' });
        }
        const { password: given } = parseJson(body);
        // compare fixed-length digests so the check takes the same time for any input
        if (typeof given !== 'string' || !timingSafeEqual(sha256(given), passwordDigest)) {
          const prev = f && f.until > now() ? f.count : 0;
          failures.set(ip, { count: prev + 1, until: now() + LOCKOUT_MS });
          return json(401, { error: 'Incorrect password.' });
        }
        failures.delete(ip);
        const expiresAt = now() + SESSION_HOURS * 3600 * 1000;
        return json(200, { token: sign({ exp: expiresAt }), expiresAt });
      }

      if (route === 'GET /banner') return json(200, await store.getBanner());
      if (route === 'GET /cultivars') return json(200, await store.getEdits());

      const session = verify(bearer(headers));
      if (route === 'GET /session') {
        return session ? json(200, { ok: true, expiresAt: session.exp }) : json(401, { error: 'Not signed in.' });
      }
      if (route === 'PUT /banner') {
        if (!session) return json(401, { error: 'Your session has expired. Sign in again.' });
        const result = validateBanner(parseJson(body));
        if (result.errors) return json(400, { error: 'Please fix the highlighted fields.', fields: result.errors });
        const saved = { ...result.banner, updatedAt: new Date(now()).toISOString() };
        await store.putBanner(saved);
        return json(200, saved);
      }
      const cultivarId = /^PUT \/cultivars\/([^/]+)$/.exec(route)?.[1];
      if (cultivarId) {
        if (!session) return json(401, { error: 'Your session has expired. Sign in again.' });
        if (!isCultivarId(cultivarId)) return json(404, { error: 'Not found.' });
        const result = validateCultivarEdit(parseJson(body));
        if (result.errors) return json(400, { error: 'Please fix the highlighted fields.', fields: result.errors });
        const updatedAt = new Date(now()).toISOString();
        const saved = { ...result.edit, updatedAt };
        const all = await store.getEdits();
        if (isEmptyEdit(result.edit)) delete all.cultivars[cultivarId];
        else all.cultivars[cultivarId] = saved;
        await store.putEdits({ ...all, updatedAt });
        return json(200, saved);
      }
      const photoFor = /^POST \/photos\/([^/]+)$/.exec(route)?.[1];
      if (photoFor) {
        if (!session) return json(401, { error: 'Your session has expired. Sign in again.' });
        if (!isCultivarId(photoFor)) return json(404, { error: 'Not found.' });
        const photo = readImage(parseJson(body), PHOTO_MAX_BYTES, THUMB_MAX_BYTES);
        if (photo.error) return json(400, { error: photo.error });
        if (!store.putPhoto) return json(501, { error: 'Photo upload isn’t set up here.' });
        const file = `${randomUUID()}.${photo.ext}`;
        // thumbnail first: a photo whose thumbnail failed would show as broken in lists
        await store.putPhoto(photoFor, thumbName(file), photo.thumb, photo.type);
        await store.putPhoto(photoFor, file, photo.photo, photo.type);
        return json(200, { file });
      }
      return json(404, { error: 'Not found.' });
    } catch (err) {
      if (err instanceof SyntaxError) return json(400, { error: 'Request body must be JSON.' });
      console.error('[admin-api]', err);
      return json(500, { error: 'Something went wrong saving that. Try again.' });
    }
  }

  return { handle };
}

// The upload is checked by its bytes, not the type it claims: only JPEG and WebP are kept,
// so nothing that a browser would run (HTML, SVG) can be stored and served from /plants.
const TYPES = { 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const isJpeg = (b) => b.length > 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff;
const isWebp = (b) => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP';
function readImage(input, maxBytes, maxThumbBytes) {
  const ext = TYPES[input.type];
  if (!ext) return { error: 'Photos must be JPEG or WebP.' };
  const decode = (v, max) => {
    if (typeof v !== 'string' || !/^[A-Za-z0-9+/]+={0,2}$/.test(v) || v.length > Math.ceil(max / 3) * 4) return null;
    const b = Buffer.from(v, 'base64');
    return b.length && b.length <= max && (ext === 'jpg' ? isJpeg(b) : isWebp(b)) ? b : null;
  };
  const photo = decode(input.photo, maxBytes);
  const thumb = decode(input.thumb, maxThumbBytes);
  if (!photo || !thumb) return { error: 'That photo couldn’t be read, or it’s too large.' };
  return { ext, type: input.type, photo, thumb };
}

function parseJson(body) {
  const v = JSON.parse(body || '{}');
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new SyntaxError('expected an object');
  return v;
}
