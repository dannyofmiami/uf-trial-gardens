// Finds the day each spreadsheet photo was really taken and writes data/photo-dates.json,
// which import-xlsx.mjs uses to date the photos.
//
// Each Dropbox shoot folder is named for its day ("March 25 2026"). A sheet's PLANT IMAGE 1
// link usually points into the folder for that sheet's date, but not always:
//   - the company had no shoot that day, so the nearest shoot's photo stands in
//     (e.g. Feb 23 photos for the Feb 18 round). The photo stays the round's photo,
//     with the day it was taken.
//   - the company did have a shoot that day, and the link points at a later one
//     (e.g. Mar 25 photos on the Mar 10 sheet). That isn't the round's photo; it's
//     shown under its own day, as a photo without scores.
// Either way the photo is shown with the weather of the day it was taken.
//
//   npm run dropbox:dates -- "../../data/InitiationData 2.xlsx"

import XLSX from 'xlsx';
import * as fs from 'node:fs';
import { writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';

XLSX.set_fs(fs);

const SRC = process.argv.slice(2).find((a) => !a.startsWith('--')) ?? '../../data/InitiationData 2.xlsx';
const OUT = resolve('./data/photo-dates.json');
const CONCURRENCY = 4;

const { DROPBOX_APP_KEY, DROPBOX_APP_SECRET, DROPBOX_REFRESH_TOKEN } = process.env;
if (!DROPBOX_APP_KEY || !DROPBOX_APP_SECRET || !DROPBOX_REFRESH_TOKEN) {
  console.error('Missing Dropbox credentials in .env.local -- run `npm run dropbox:auth` first.');
  process.exit(1);
}

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// "march 25 2026", "Feb 9 2026", "March 10 ‘26" -> "2026-03-25"
export function folderDate(name) {
  const m = /^([a-z]+)\.?\s+(\d{1,2}),?\s+(?:['‘’]|20)?(\d{2})$/i.exec(name.trim());
  const month = m && MONTHS.indexOf(m[1].slice(0, 3).toLowerCase());
  if (!m || month < 0) return null;
  return `20${m[3]}-${String(month + 1).padStart(2, '0')}-${m[2].padStart(2, '0')}`;
}

const sheetToDate = (name) => {
  const m = /^(\d{2})(\d{2})(\d{4})$/.exec(name.trim());
  if (!m) throw new Error(`Unexpected sheet name: ${name}`);
  return `${m[3]}-${m[1]}-${m[2]}`;
};

// ---- auth and calls -----------------------------------------------------------

let token = null;
async function refreshToken() {
  const res = await fetch('https://api.dropboxapi.com/oauth2/token', {
    method: 'POST',
    body: new URLSearchParams({
      grant_type: 'refresh_token', refresh_token: DROPBOX_REFRESH_TOKEN,
      client_id: DROPBOX_APP_KEY, client_secret: DROPBOX_APP_SECRET,
    }),
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`token refresh failed: ${body.error_description ?? res.status}`);
  token = body.access_token;
}

async function api(endpoint, args, attempt = 1) {
  const res = await fetch(`https://api.dropboxapi.com/2/${endpoint}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(args),
  });
  if (res.status === 401 && attempt === 1) { await refreshToken(); return api(endpoint, args, 2); }
  if (res.status === 429 && attempt <= 5) {
    await new Promise((r) => setTimeout(r, Number(res.headers.get('retry-after') ?? 2 ** attempt) * 1000));
    return api(endpoint, args, attempt + 1);
  }
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(body.error_summary ?? `HTTP ${res.status}`);
  return body;
}

await refreshToken();

// ---- each link's folder -------------------------------------------------------

const wb = XLSX.readFile(SRC);
const links = new Map();   // link without its share key -> { url, sheets: Set }
for (const sheetName of wb.SheetNames) {
  const date = sheetToDate(sheetName);
  for (const row of XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: null })) {
    const url = typeof row['PLANT IMAGE 1'] === 'string' ? row['PLANT IMAGE 1'].trim() : '';
    if (!/^https?:\/\//i.test(url)) continue;
    const key = url.split('?')[0];
    if (!links.has(key)) links.set(key, { url, sheets: new Set() });
    links.get(key).sheets.add(date);
  }
}

const photos = {};
const failed = [];
const queue = [...links];
await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [key, { url }] = next;
    try {
      const meta = await api('sharing/get_shared_link_metadata', { url });
      const parts = (meta.path_display ?? meta.path_lower ?? '').split('/');
      const takenOn = parts.length > 2 ? folderDate(parts.at(-2)) : null;
      if (!takenOn) { failed.push(`${key}: folder "${parts.at(-2) ?? '?'}" isn't named for a day`); continue; }
      photos[key] = { takenOn, company: parts.slice(0, -2).join('/') };
    } catch (err) {
      failed.push(`${key}: ${err.message}`);
    }
  }
}));

// ---- each company's shoot days ------------------------------------------------

const shoots = {};
for (const company of new Set(Object.values(photos).map((p) => p.company))) {
  const days = [];
  let page = await api('files/list_folder', { path: company });
  for (;;) {
    for (const e of page.entries) if (e['.tag'] === 'folder' && folderDate(e.name)) days.push(folderDate(e.name));
    if (!page.has_more) break;
    page = await api('files/list_folder/continue', { cursor: page.cursor });
  }
  shoots[company] = [...new Set(days)].sort();
}

const sorted = Object.fromEntries(Object.entries(photos).sort(([a], [b]) => a.localeCompare(b)));
await writeFile(OUT, JSON.stringify({
  source: SRC.split('/').pop(),
  checkedAt: new Date().toISOString(),
  shoots,
  photos: sorted,
}, null, 2) + '\n');

const moved = [...links].filter(([key, l]) => photos[key] && !l.sheets.has(photos[key].takenOn)).length;
console.log(`Wrote ${OUT}: ${Object.keys(photos).length} of ${links.size} links dated, ${moved} taken on another day than their sheet.`);
if (failed.length) {
  console.log(`\n${failed.length} link(s) couldn't be dated (left on their sheet's date):`);
  failed.forEach((f) => console.log(`  ${f}`));
}
