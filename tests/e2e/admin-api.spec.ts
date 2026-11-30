import { test, expect } from './fixtures';
import { createAdminApi } from '../../server/admin-core.mjs';

// The admin API core on its own: an in-memory store and a fake clock, so lockout and
// expiry can be tested without waiting and without affecting the browser tests.
test.describe('admin API', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'no browser involved; run once'));

  const PASSWORD = 'correct-horse-battery';
  const setup = ({ photoStore = true } = {}) => {
    let clock = 1_800_000_000_000;
    let saved: unknown = { enabled: false };
    let edits: any = { cultivars: {} };
    const photos: { id: string; file: string; bytes: Buffer; type: string }[] = [];
    const api = createAdminApi({
      password: PASSWORD,
      sessionSecret: 'test-secret',
      now: () => clock,
      store: {
        getBanner: async () => saved, putBanner: async (b: unknown) => { saved = b; },
        getEdits: async () => structuredClone(edits), putEdits: async (e: unknown) => { edits = e; },
        ...(photoStore ? {
          putPhoto: async (id: string, file: string, bytes: Buffer, type: string) => { photos.push({ id, file, bytes, type }); },
        } : {}),
      },
    });
    const call = async (method: string, path: string, body?: unknown, token?: string, ip = '10.0.0.1') => {
      const r = await api.handle({
        method, path, ip, body: body === undefined ? '' : JSON.stringify(body),
        headers: token ? { authorization: `Bearer ${token}` } : {},
      });
      return { status: r.status, data: JSON.parse(r.body) };
    };
    const login = async () => (await call('POST', '/login', { password: PASSWORD })).data.token as string;
    return { call, login, advance: (ms: number) => { clock += ms; }, saved: () => saved, edits: () => edits, photos };
  };
  // the first bytes are what the API checks; the rest just pads them out
  const jpeg = Buffer.concat([Buffer.from([0xff, 0xd8, 0xff, 0xe0]), Buffer.alloc(200, 1)]).toString('base64');
  const webp = Buffer.concat([Buffer.from('RIFF'), Buffer.alloc(4), Buffer.from('WEBPVP8 '), Buffer.alloc(200, 1)]).toString('base64');
  const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/;
  const valid = {
    enabled: true, title: 'Open House', message: 'Come by', linkLabel: 'Visit', linkUrl: '/visit/',
    showFrom: '', showUntil: '2027-01-01',
  };

  test('refuses to start without a strong password', () => {
    const store = { getBanner: async () => ({}), putBanner: async () => {} };
    expect(() => createAdminApi({ password: '', store })).toThrow();
    expect(() => createAdminApi({ password: 'short', store })).toThrow();
  });

  test('wrong password is rejected, right one returns a session', async () => {
    const { call } = setup();
    expect((await call('POST', '/login', { password: 'nope' })).status).toBe(401);
    const ok = await call('POST', '/login', { password: PASSWORD });
    expect(ok.status).toBe(200);
    expect(ok.data.token).toBeTruthy();
  });

  test('locks out an address after 5 failed logins, not other addresses', async () => {
    const { call, advance } = setup();
    for (let i = 0; i < 5; i++) await call('POST', '/login', { password: 'nope' });
    expect((await call('POST', '/login', { password: PASSWORD })).status).toBe(429);
    expect((await call('POST', '/login', { password: PASSWORD }, undefined, '10.0.0.2')).status).toBe(200);
    advance(16 * 60 * 1000);
    expect((await call('POST', '/login', { password: PASSWORD })).status).toBe(200);
  });

  test('saving requires a valid, unexpired, untampered session', async () => {
    const { call, login, advance } = setup();
    expect((await call('PUT', '/banner', valid)).status).toBe(401);
    const token = await login();
    expect((await call('PUT', '/banner', valid, token + 'x')).status).toBe(401);
    const [body, mac] = token.split('.');
    const forged = Buffer.from(JSON.stringify({ exp: 9e15 })).toString('base64url') + '.' + mac;
    expect((await call('PUT', '/banner', valid, forged)).status).toBe(401);
    expect(body).toBeTruthy();
    expect((await call('PUT', '/banner', valid, token)).status).toBe(200);
    advance(9 * 3600 * 1000);
    expect((await call('PUT', '/banner', valid, token)).status).toBe(401);
  });

  test('rejects unsafe or invalid banner fields', async () => {
    const { call, login, saved } = setup();
    const token = await login();
    for (const [field, value] of [
      ['linkUrl', 'javascript:alert(1)'], ['linkUrl', 'http://insecure.example'], ['linkUrl', '//evil.example'],
      ['title', 'x'.repeat(121)], ['showUntil', '01/01/2027'],
    ] as const) {
      const r = await call('PUT', '/banner', { ...valid, [field]: value }, token);
      expect(r.status, `${field}=${value}`).toBe(400);
      expect(r.data.fields[field]).toBeTruthy();
    }
    expect((await call('PUT', '/banner', { ...valid, showFrom: '2027-02-01' }, token)).status).toBe(400);
    expect((await call('PUT', '/banner', { ...valid, enabled: true, title: '' }, token)).status).toBe(400);
    expect(saved()).toEqual({ enabled: false }); // nothing invalid was stored
  });

  test('saves a valid banner and drops unknown fields', async () => {
    const { call, login, saved } = setup();
    const token = await login();
    const r = await call('PUT', '/banner', { ...valid, title: '  Open House  ', injected: '<script>' }, token);
    expect(r.status).toBe(200);
    expect(r.data.title).toBe('Open House');
    expect(r.data.updatedAt).toBeTruthy();
    expect(saved()).not.toHaveProperty('injected');
  });

  test('cultivar edits need a session, and saving one changes only that cultivar', async () => {
    const { call, login, edits } = setup();
    const edit = { fields: { name: 'Akila Sunshine Gold', lightExposure: 'Full sun' }, rounds: { '2026-05-06': { foliage: 4.5 } } };
    expect((await call('PUT', '/cultivars/akila', edit)).status).toBe(401);
    const token = await login();
    const r = await call('PUT', '/cultivars/akila', edit, token);
    expect(r.status).toBe(200);
    expect(r.data).toMatchObject(edit);
    await call('PUT', '/cultivars/other', { fields: { genus: 'Vinca' } }, token);
    expect(Object.keys(edits().cultivars)).toEqual(['akila', 'other']);
    expect((await call('GET', '/cultivars')).data.cultivars.akila.fields.name).toBe('Akila Sunshine Gold');
  });

  test('an empty cultivar edit restores the spreadsheet values', async () => {
    const { call, login, edits } = setup();
    const token = await login();
    await call('PUT', '/cultivars/akila', { fields: { genus: 'Vinca' } }, token);
    expect((await call('PUT', '/cultivars/akila', { fields: {}, rounds: {} }, token)).status).toBe(200);
    expect(edits().cultivars).toEqual({});
  });

  test('rejects invalid cultivar edits and odd ids', async () => {
    const { call, login, edits } = setup();
    const token = await login();
    for (const bad of [
      { fields: { name: '' } },
      { fields: { name: 'x'.repeat(121) } },
      { fields: { year: 'soon' } },
      { fields: { status: 'On the roof' } },
      { fields: { lightExposure: 'Full shade' } },
      { rounds: { '2026-05-06': { foliage: 6 } } },
      { rounds: { '2026-05-06': { foliage: 3.3 } } },
      { rounds: { 'not-a-date': { foliage: 3 } } },
    ]) {
      expect((await call('PUT', '/cultivars/akila', bad, token)).status, JSON.stringify(bad)).toBe(400);
    }
    for (const id of ['__proto__', 'Akila', 'a/b', '..']) {
      expect((await call('PUT', `/cultivars/${id}`, { fields: { genus: 'Vinca' } }, token)).status, id).toBe(404);
    }
    expect(edits().cultivars).toEqual({});
  });

  test('photo uploads need a session and a real JPEG or WebP, and get a fresh name', async () => {
    const { call, login, photos } = setup();
    const upload = { type: 'image/jpeg', photo: jpeg, thumb: jpeg };
    expect((await call('POST', '/photos/akila', upload)).status).toBe(401);
    const token = await login();
    const html = Buffer.from('<html><script>alert(1)</script></html>').toString('base64');
    const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]).toString('base64');
    for (const bad of [
      { type: 'image/svg+xml', photo: jpeg, thumb: jpeg },     // type not allowed
      { type: 'image/jpeg', photo: html, thumb: jpeg },        // says JPEG, isn't
      { type: 'image/jpeg', photo: webp, thumb: jpeg },        // WebP sent as JPEG
      { type: 'image/png', photo: png, thumb: png },
      { type: 'image/jpeg', photo: 'not base64!', thumb: jpeg },
      { type: 'image/jpeg', photo: jpeg },                     // no thumbnail
      { type: 'image/jpeg', photo: jpeg, thumb: Buffer.concat([Buffer.from([0xff, 0xd8, 0xff]), Buffer.alloc(600_000)]).toString('base64') },
    ]) {
      expect((await call('POST', '/photos/akila', bad, token)).status, JSON.stringify(bad).slice(0, 60)).toBe(400);
    }
    for (const id of ['Akila', '..', '__proto__']) {
      expect((await call('POST', `/photos/${id}`, upload, token)).status, id).toBe(404);
    }
    expect(photos).toHaveLength(0);

    const a = await call('POST', '/photos/akila', upload, token);
    const b = await call('POST', '/photos/akila', { type: 'image/webp', photo: webp, thumb: webp }, token);
    expect(a.status).toBe(200);
    expect(a.data.file).toMatch(new RegExp(UUID.source + '\\.jpg$'));
    expect(b.data.file).toMatch(new RegExp(UUID.source + '\\.webp$'));
    expect(a.data.file).not.toBe(b.data.file);
    const stem = a.data.file.replace('.jpg', '');
    expect(photos.filter((p) => p.file.startsWith(stem)).map((p) => p.file).sort()).toEqual([`${stem}-t.jpg`, `${stem}.jpg`]);
    expect(photos.every((p) => p.id === 'akila')).toBe(true);
    expect(photos[0].type).toBe('image/jpeg');
  });

  test('photo uploads answer 501 where no photo storage is set up', async () => {
    const { call, login } = setup({ photoStore: false });
    const token = await login();
    expect((await call('POST', '/photos/akila', { type: 'image/jpeg', photo: jpeg, thumb: jpeg }, token)).status).toBe(501);
  });

  test('a round keeps up to 5 uploaded photos, and can hide the spreadsheet photo', async () => {
    const { call, login } = setup();
    const token = await login();
    const f = (n: number) => `0000000${n}-0000-4000-8000-000000000000.webp`;
    for (const photos of [
      [1, 2, 3, 4, 5, 6].map(f),                       // too many
      [f(1), f(1)],                                    // the same photo twice
      ['../../content/banner.json'],                   // not an uploaded file name
      ['0000-photo.png'],
      'one.webp',
    ]) {
      expect((await call('PUT', '/cultivars/akila', { rounds: { '2026-05-06': { photos } } }, token)).status, String(photos)).toBe(400);
    }
    const r = await call('PUT', '/cultivars/akila', {
      rounds: { '2026-05-06': { photos: [f(2), f(1)], hidePhoto: true }, '2026-04-07': { photos: [], hidePhoto: false } },
    }, token);
    expect(r.status).toBe(200);
    // order is kept; empty lists and hidePhoto: false aren't stored
    expect(r.data.rounds).toEqual({ '2026-05-06': { photos: [f(2), f(1)], hidePhoto: true } });
  });

  test('rounds can be removed and added', async () => {
    const { call, login } = setup();
    const token = await login();
    for (const bad of [{ removedRounds: ['soon'] }, { removedRounds: Array(61).fill('2026-01-13') }]) {
      expect((await call('PUT', '/cultivars/akila', bad, token)).status, JSON.stringify(bad)).toBe(400);
    }
    const r = await call('PUT', '/cultivars/akila', {
      removedRounds: ['2026-02-18', '2026-01-13', '2026-01-13'],
      rounds: { '2027-01-12': { heatResistance: 4, uniformity: null, flowerPower: null, foliage: 4, notes: null } },
    }, token);
    expect(r.status).toBe(200);
    expect(r.data.removedRounds).toEqual(['2026-01-13', '2026-02-18']);
    expect(r.data.rounds['2027-01-12']).toEqual({ heatResistance: 4, uniformity: null, flowerPower: null, foliage: 4, notes: null });
  });

  test('a trial added in the admin needs its name, genus, year and planting, and an empty edit deletes it', async () => {
    const { call, login, edits } = setup();
    const token = await login();
    const id = 't-0f8c2a52-3b1e-4c8e-9a51-6d2f3c1b7e90';
    const fields = { name: 'Akila Sunshine Yellow', genus: 'Osteospermum', supplier: null, flowerColor: 'Yellow', year: 2027, status: 'In Ground', lightExposure: 'Partial Shade' };
    for (const missing of ['name', 'genus', 'year', 'status']) {
      const { [missing]: _, ...rest } = fields as Record<string, unknown>;
      expect((await call('PUT', `/cultivars/${id}`, { added: true, fields: rest, rounds: {} }, token)).status, missing).toBe(400);
    }
    const r = await call('PUT', `/cultivars/${id}`, { added: true, fields, rounds: {} }, token);
    expect(r.status).toBe(200);
    expect(r.data).toMatchObject({ added: true, fields });
    expect((await call('PUT', `/cultivars/${id}`, { fields: {}, rounds: {} }, token)).status).toBe(200);
    expect(edits().cultivars).toEqual({});
  });

  test('a cultivar edit keeps only known fields', async () => {
    const { call, login } = setup();
    const token = await login();
    const r = await call('PUT', '/cultivars/akila', {
      fields: { genus: ' Vinca ', images: [], injected: '<script>' },
      rounds: { '2026-05-06': { foliage: null, notes: '  Leaf spot after rain  ', avg: 5 } },
    }, token);
    expect(r.status).toBe(200);
    expect(r.data.fields).toEqual({ genus: 'Vinca' });
    expect(r.data.rounds).toEqual({ '2026-05-06': { foliage: null, notes: 'Leaf spot after rain' } });
  });
});
