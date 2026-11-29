// TEMPORARY demo of /admin for sharing before hosting is set up. Imported as '@admin-demo',
// which only build:demo points here (next.config.mjs); other builds get admin-demo.off.ts.
//
// It stands in for the admin API inside the browser: the password is hardcoded below
// (so anyone who reads the site's code can find it), and a saved banner is kept in this
// browser's localStorage, so only the person who saved it sees the change. Nothing here
// is secure or shared. Remove it once the real admin API is hosted (server/admin-core.mjs).
// Uploaded photos are kept in this browser's IndexedDB, since they're too big for localStorage.

import { BANNER_PATH, type Banner } from '@/lib/banner';
import { validateBanner } from '@/lib/banner-validate.mjs';
import {
  isCultivarId, isEmptyEdit, validateCultivarEdit, photoPath, thumbName, PHOTO_MAX_BYTES,
} from '@/lib/cultivar-validate.mjs';
import type { EditsFile } from '@/lib/cultivar-edits';
import { setLocalPhoto, withBase } from '@/lib/data';

export const ADMIN_DEMO = true;
export const DEMO_PASSWORD = 'trial-gardens-demo';

const BANNER_KEY = 'trial-gardens-demo-banner';
const EDITS_KEY = 'trial-gardens-demo-cultivars';
const DEMO_TOKEN = 'demo-session';

export function demoBanner(): Banner | null {
  try {
    const saved = localStorage.getItem(BANNER_KEY);
    return saved ? (JSON.parse(saved) as Banner) : null;
  } catch {
    return null;
  }
}

export function demoCultivarEdits(): EditsFile | null {
  try {
    const saved = localStorage.getItem(EDITS_KEY);
    return saved ? (JSON.parse(saved) as EditsFile) : null;
  } catch {
    return null;
  }
}

// ---- photos: { path: data URL } in IndexedDB, registered with photoSrc() once loaded ----
const PHOTO_DB = 'trial-gardens-demo-photos';
const openDb = () => new Promise<IDBDatabase>((resolve, reject) => {
  const req = indexedDB.open(PHOTO_DB, 1);
  req.onupgradeneeded = () => req.result.createObjectStore('photos');
  req.onsuccess = () => resolve(req.result);
  req.onerror = () => reject(req.error);
});
async function putPhotos(entries: [string, string][]) {
  const db = await openDb();
  await new Promise<void>((resolve, reject) => {
    const tx = db.transaction('photos', 'readwrite');
    for (const [path, url] of entries) tx.objectStore('photos').put(url, path);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
  for (const [path, url] of entries) setLocalPhoto(path, url);
}
let photosLoaded: Promise<void> | undefined;
export function loadDemoPhotos(): Promise<void> {
  photosLoaded ??= openDb().then((db) => new Promise<void>((resolve) => {
    const req = db.transaction('photos').objectStore('photos').openCursor();
    req.onsuccess = () => {
      const cur = req.result;
      if (!cur) return resolve();
      setLocalPhoto(String(cur.key), String(cur.value));
      cur.continue();
    };
    req.onerror = () => resolve();
  })).catch(() => {});
  return photosLoaded;
}

type Reply = { ok: boolean; status: number; data: any };
const reply = (status: number, data: unknown): Reply => ({ ok: status < 400, status, data });

// Same routes and responses as the admin API, so the admin page works unchanged.
export async function demoCall(path: string, init: RequestInit & { token?: string } = {}): Promise<Reply> {
  const method = init.method ?? 'GET';
  const body = typeof init.body === 'string' ? JSON.parse(init.body) : {};

  if (method === 'POST' && path === '/login') {
    return body.password === DEMO_PASSWORD
      ? reply(200, { token: DEMO_TOKEN })
      : reply(401, { error: 'Incorrect password.' });
  }
  if (method === 'GET' && path === '/session') {
    return init.token === DEMO_TOKEN ? reply(200, { ok: true }) : reply(401, {});
  }
  if (method === 'GET' && path === '/banner') {
    const saved = demoBanner();
    if (saved) return reply(200, saved);
    const r = await fetch(withBase(BANNER_PATH), { cache: 'no-store' });
    return reply(200, r.ok ? await r.json() : {});
  }
  if (method === 'PUT' && path === '/banner') {
    if (init.token !== DEMO_TOKEN) return reply(401, { error: 'Your session has expired. Sign in again.' });
    const result = validateBanner(body);
    if (result.errors) return reply(400, { error: 'Please fix the highlighted fields.', fields: result.errors });
    const saved = { ...result.banner, updatedAt: new Date().toISOString() };
    try { localStorage.setItem(BANNER_KEY, JSON.stringify(saved)); } catch {
      return reply(500, { error: "This browser blocked saving. Nothing was saved." });
    }
    return reply(200, saved);
  }
  if (method === 'GET' && path === '/cultivars') {
    await loadDemoPhotos();
    return reply(200, demoCultivarEdits() ?? { cultivars: {} });
  }
  const photoFor = /^\/photos\/([^/]+)$/.exec(path)?.[1];
  if (method === 'POST' && photoFor) {
    if (init.token !== DEMO_TOKEN) return reply(401, { error: 'Your session has expired. Sign in again.' });
    if (!isCultivarId(photoFor)) return reply(404, { error: 'Not found.' });
    const ext = ({ 'image/jpeg': 'jpg', 'image/webp': 'webp' } as Record<string, string>)[body.type];
    if (!ext || typeof body.photo !== 'string' || typeof body.thumb !== 'string' || body.photo.length > PHOTO_MAX_BYTES * 1.4) {
      return reply(400, { error: 'That photo couldn’t be read, or it’s too large.' });
    }
    const file = `${crypto.randomUUID()}.${ext}`;
    try {
      await putPhotos([
        [photoPath(photoFor, file), `data:${body.type};base64,${body.photo}`],
        [photoPath(photoFor, thumbName(file)), `data:${body.type};base64,${body.thumb}`],
      ]);
    } catch {
      return reply(500, { error: 'This browser blocked saving the photo. Nothing was saved.' });
    }
    return reply(200, { file });
  }
  const id = /^\/cultivars\/([^/]+)$/.exec(path)?.[1];
  if (method === 'PUT' && id) {
    if (init.token !== DEMO_TOKEN) return reply(401, { error: 'Your session has expired. Sign in again.' });
    if (!isCultivarId(id)) return reply(404, { error: 'Not found.' });
    const result = validateCultivarEdit(body);
    if (result.errors) return reply(400, { error: 'Please fix the highlighted fields.', fields: result.errors });
    const all: EditsFile = demoCultivarEdits() ?? { cultivars: {} };
    const updatedAt = new Date().toISOString();
    const saved = { ...result.edit, updatedAt };
    if (isEmptyEdit(result.edit)) delete all.cultivars[id];
    else all.cultivars[id] = saved;
    try { localStorage.setItem(EDITS_KEY, JSON.stringify({ ...all, updatedAt })); } catch {
      return reply(500, { error: 'This browser blocked saving. Nothing was saved.' });
    }
    return reply(200, saved);
  }
  return reply(404, { error: 'Not found.' });
}
