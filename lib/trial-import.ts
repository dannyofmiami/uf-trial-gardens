// Reading a planting list (CSV) into new trials for /admin's CSV import tab.
//
// The CSV has the same columns as the trial spreadsheet (YEAR, Plant Name, GENUS, SUPPLIER,
// the scores, FLOWER COLOR, PLANT IMAGE 1). Only the trial's details are taken from it: a
// planting list is made before anything is scored or photographed, so score and photo columns
// are ignored. Two optional columns, PLANTING and LIGHT EXPOSURE, override the choices made on
// the page for that row (e.g. the same cultivar planted in full sun and in partial shade).

import { LIGHT_EXPOSURES, PLANTING_TYPES, trialKey, validateCultivarEdit } from '@/lib/cultivar-validate.mjs';
import type { CultivarFields } from '@/lib/cultivar-edits';

export const TEMPLATE_COLUMNS = ['YEAR', 'Plant Name', 'GENUS', 'SUPPLIER', 'FLOWER COLOR', 'PLANTING', 'LIGHT EXPOSURE'];
export const MAX_ROWS = 1000;

/** Rows of cells from CSV text: quoted cells, "" inside quotes, commas and new lines in quotes. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [], cell = '', quoted = false;
  const s = text.replace(/^﻿/, '');   // Excel's byte-order mark
  for (let i = 0; i < s.length; i++) {
    const ch = s[i];
    if (quoted) {
      if (ch === '"' && s[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') quoted = true;
    else if (ch === ',') { row.push(cell); cell = ''; }
    else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && s[i + 1] === '\n') i++;
      row.push(cell); rows.push(row); row = []; cell = '';
    } else cell += ch;
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter((r) => r.some((c) => c.trim() !== ''));
}

// header names compared on letters only, any case ("Plant Name", "PLANT_NAME", "plantname")
const headerKey = (h: string) => h.toLowerCase().replace(/[^a-z]/g, '');
const COLUMNS = {
  name: ['plantname', 'name', 'cultivar', 'variety'],
  genus: ['genus'],
  year: ['year'],
  supplier: ['supplier', 'plantsource', 'source'],
  flowerColor: ['flowercolor', 'color'],
  planting: ['planting', 'plantingtype', 'status'],
  light: ['lightexposure', 'light', 'exposure'],
} as const;
type Column = keyof typeof COLUMNS;

const PLANTING_WORDS: Record<string, string> = { inground: 'In Ground', ground: 'In Ground', inbasket: 'In Basket', basket: 'In Basket' };
const LIGHT_WORDS: Record<string, string> = { fullsun: 'Full sun', sun: 'Full sun', partialshade: 'Partial Shade', partshade: 'Partial Shade', shade: 'Partial Shade' };

export type RowState = 'new' | 'exists' | 'repeat' | 'problem';
export type ImportRow = { line: number; fields: CultivarFields; state: RowState; problems: string[] };
export type ImportPlan = { rows: ImportRow[]; error?: string; ignored: string[] };

export function planImport(
  text: string,
  defaults: { status: string; lightExposure: string },
  existing: CultivarFields[],
): ImportPlan {
  const cells = parseCsv(text);
  if (!cells.length) return { rows: [], ignored: [], error: 'The file is empty.' };
  const header = cells[0].map(headerKey);
  const at: Partial<Record<Column, number>> = {};
  for (const [col, names] of Object.entries(COLUMNS) as [Column, readonly string[]][]) {
    const i = header.findIndex((h) => names.includes(h));
    if (i >= 0) at[col] = i;
  }
  const missing = (['name', 'genus', 'year'] as Column[]).filter((c) => at[c] === undefined);
  if (missing.length) {
    const label = { name: 'Plant Name', genus: 'GENUS', year: 'YEAR' } as Record<string, string>;
    return { rows: [], ignored: [], error: `The first row needs the column${missing.length > 1 ? 's' : ''} ${missing.map((m) => label[m]).join(', ')}. Is it the planting list CSV?` };
  }
  const used = new Set(Object.values(at));
  const ignored = cells[0].filter((h, i) => !used.has(i) && h.trim()).map((h) => h.trim());
  const body = cells.slice(1);
  if (body.length > MAX_ROWS) return { rows: [], ignored, error: `That's ${body.length} rows; import up to ${MAX_ROWS} at a time.` };

  const taken = new Set(existing.map(trialKey));
  const inFile = new Set<string>();
  const rows = body.map((r, i): ImportRow => {
    const get = (c: Column) => (at[c] === undefined ? '' : (r[at[c]!] ?? '').trim());
    const problems: string[] = [];
    let status = defaults.status, lightExposure = defaults.lightExposure;
    if (get('planting')) {
      status = PLANTING_WORDS[headerKey(get('planting'))] ?? '';
      if (!status) problems.push(`planting "${get('planting')}" isn't in-ground or in-basket`);
    }
    if (get('light')) {
      lightExposure = LIGHT_WORDS[headerKey(get('light'))] ?? '';
      if (!lightExposure) problems.push(`light "${get('light')}" isn't full sun or partial shade`);
    }
    const year = get('year');
    const fields: CultivarFields = {
      name: get('name'), genus: get('genus'), supplier: get('supplier') || null,
      flowerColor: get('flowerColor') || null,
      year: /^\d{4}$/.test(year) ? Number(year) : (year as unknown as number),
      status: (status || defaults.status) as CultivarFields['status'],
      lightExposure: LIGHT_EXPOSURES.includes(lightExposure) ? lightExposure : '', comments: null,
    };
    // the same rules the admin service checks a save against
    const checked = validateCultivarEdit({ added: true, fields: toSave(fields), rounds: {} });
    const say: Record<string, string> = { name: 'Plant Name', genus: 'GENUS', year: 'YEAR', supplier: 'SUPPLIER', flowerColor: 'FLOWER COLOR', status: 'planting' };
    for (const [k, msg] of Object.entries(checked.errors ?? {})) problems.push(`${say[k] ?? k}: ${String(msg).replace(/\.$/, '').toLowerCase()}`);
    if (!PLANTING_TYPES.includes(fields.status)) problems.push('choose a planting type');

    const key = trialKey(fields);
    let state: RowState = 'new';
    if (problems.length) state = 'problem';
    else if (taken.has(key)) state = 'exists';
    else if (inFile.has(key)) state = 'repeat';
    inFile.add(key);
    return { line: i + 2, fields, state, problems };
  });
  return { rows, ignored };
}

/** The fields as saved: a blank flower color is left out (the service wants one or none). */
export function toSave(f: CultivarFields): Partial<CultivarFields> {
  const { flowerColor, ...rest } = f;
  return flowerColor ? f : rest;
}

export function templateCsv(): string {
  return `${TEMPLATE_COLUMNS.join(',')}\n`;
}
