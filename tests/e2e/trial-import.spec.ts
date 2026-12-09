import { test, expect as baseExpect, type Page } from './fixtures';
import type { BrowserContext } from '@playwright/test';
import { isEmptyEdit, validateCultivarEdit } from '../../lib/cultivar-validate.mjs';
import { parseCsv } from '../../lib/trial-import';

// Importing a season's planting list (CSV) in /admin. Saves go to memory here (checked with
// the admin API's own rules), like trials-admin.spec.ts, so the other tests see no change.

const PASSWORD = 'test-admin-password-123'; // matches playwright.config.ts
const expect = baseExpect.configure({ timeout: 15_000 });

// a planting list as Excel saves it: byte-order mark, CRLF, the spreadsheet's columns (scores
// and photo blank), a quoted name with a comma, and rows that must be skipped
const CSV = '﻿' + [
  'YEAR,Plant Name,GENUS,SUPPLIER,Uniformity,Flower Power,Foliage,Heat Resistance,Overall Rating,FLOWER COLOR,PLANT IMAGE 1,LIGHT EXPOSURE',
  '2031,Import Test Red,Pentas,Ball FloraPlant,,,,,,Red,,',
  '2031,"Import Test, Pink",Pentas,Proven Winners,,,,,,Pink,,Partial shade',
  '2031,Import Test Red,Pentas,Ball FloraPlant,,,,,,Red,,',          // repeated in the file
  '2026,Akila Sunshine Yellow,Osteospermum,Selecta,,,,,,,,',          // already a trial
  'next year,Import Test White,Pentas,,,,,,,,,',                       // bad year
  ',No Genus Given,,,,,,,,,,',                                          // missing genus
  '2031,Import Test Shade,Pentas,,,,,,,,,somewhere dark',              // unknown light
].join('\r\n') + '\r\n';

async function memoryEdits(context: BrowserContext) {
  const edits: { cultivars: Record<string, any> } = { cultivars: {} };
  const saves: string[] = [];
  await context.route('**/content/cultivar-edits.json*', (r) => r.fulfill({ json: edits }));
  await context.route('**/api/admin/cultivars', (r) => r.fulfill({ json: edits }));
  await context.route('**/api/admin/cultivars/*', (r) => {
    const id = new URL(r.request().url()).pathname.split('/').pop()!;
    const result = validateCultivarEdit(r.request().postDataJSON());
    if (result.errors) return r.fulfill({ status: 400, json: { error: 'Please fix the highlighted fields.', fields: result.errors } });
    const saved = { ...result.edit, updatedAt: new Date().toISOString() };
    if (isEmptyEdit(result.edit)) delete edits.cultivars[id]; else edits.cultivars[id] = saved;
    saves.push(id);
    return r.fulfill({ json: saved });
  });
  return { edits, saves };
}

const signIn = async (page: Page) => {
  await page.goto('/admin/');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('tab', { name: 'CSV import' }).click();
};
const chooseCsv = (page: Page, text: string, name = 'planting-list.csv') =>
  page.getByLabel('CSV file').setInputFiles({ name, mimeType: 'text/csv', buffer: Buffer.from(text) });

test('CSV reader handles quotes, commas, new lines and Excel line endings', () => {
  expect(parseCsv('﻿a,b\r\n"x, y","say ""hi"""\n"two\nlines",\n\n')).toEqual([
    ['a', 'b'], ['x, y', 'say "hi"'], ['two\nlines', ''],
  ]);
});

test.describe('importing trials from a planting list', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'admin is a desktop task; run once'));

  test('preview marks every row, then only new trials are added, and labels can be printed', async ({ page, context }) => {
    test.slow();
    const { edits, saves } = await memoryEdits(context);
    page.on('dialog', (d) => d.accept());
    await signIn(page);
    await expect(page.getByRole('button', { name: 'Add trials' })).toBeDisabled();

    await chooseCsv(page, CSV);
    const panel = page.locator('#panel-import');
    await expect(panel).toContainText('7 rows. 2 new, 1 already added (skipped), 1 repeated in the file (skipped), 3 to fix in the file (skipped).');
    await expect(panel).toContainText('Not imported: Uniformity, Flower Power, Foliage, Heat Resistance, Overall Rating, PLANT IMAGE 1.');
    const state = (line: number) => panel.locator('tbody tr').nth(line - 2);
    await expect(state(3)).toHaveAttribute('data-state', 'new');
    await expect(state(3)).toContainText('Import Test, Pink');
    await expect(state(3)).toContainText('In-ground · Partial Shade');
    await expect(state(4)).toHaveAttribute('data-state', 'repeat');
    await expect(state(5)).toHaveAttribute('data-state', 'exists');
    await expect(state(6)).toContainText('YEAR: use a year like 2026');
    await expect(state(7)).toContainText('GENUS: this can’t be empty');
    await expect(state(8)).toContainText('light "somewhere dark" isn\'t full sun or partial shade');

    // the planting choice on the page applies to every row
    // and a trial is its cultivar, year, light and planting: in-basket, Akila is a new trial
    const planting = page.getByLabel('Planting type for these trials');
    await planting.selectOption('In Basket');
    await expect(state(2)).toContainText('In-basket');
    await expect(state(5)).toHaveAttribute('data-state', 'new');
    await expect(page.getByRole('button', { name: 'Add 3 trials' })).toBeEnabled();
    await planting.selectOption('In Ground');
    await expect(state(5)).toHaveAttribute('data-state', 'exists');

    await page.getByRole('button', { name: 'Add 2 trials' }).click();
    await expect(panel.getByRole('status')).toContainText('Added 2 trials.');
    expect(saves).toHaveLength(2);
    const added = Object.values(edits.cultivars);
    expect(added.map((e) => e.fields.name).sort()).toEqual(['Import Test Red', 'Import Test, Pink']);
    expect(added.every((e) => e.added && e.fields.year === 2031 && e.fields.status === 'In Ground')).toBe(true);
    expect(added.find((e) => e.fields.name === 'Import Test Red')!.fields).toMatchObject({ supplier: 'Ball FloraPlant', flowerColor: 'Red' });

    // the same file again: nothing left to add
    await expect(state(2)).toHaveAttribute('data-state', 'exists');
    await expect(page.getByRole('button', { name: 'Add trials' })).toBeDisabled();

    // the other tabs have them without a reload: ready for their labels
    await page.getByRole('tab', { name: 'QR labels' }).click();
    await expect(page.getByLabel('Labels for year')).toHaveValue('2031');
    await expect(page.locator('#panel-labels').getByText('All trials')).toBeVisible();
    await expect(page.locator('#panel-labels article[data-trial]')).toHaveCount(2);
    await page.getByRole('tab', { name: 'Cultivars' }).click();
    await page.getByLabel('Find a cultivar').fill('Import Test');
    await expect(page.getByRole('navigation', { name: 'Cultivars' }).getByRole('button', { name: /Import Test/ })).toHaveCount(2);
  });

  test('a file that isn\'t a planting list is turned away', async ({ page, context }) => {
    await memoryEdits(context);
    await signIn(page);
    await chooseCsv(page, 'Name,Email\nsomeone,someone@example.com\n', 'contacts.csv');
    await expect(page.locator('#panel-import').getByRole('alert')).toContainText('needs the columns GENUS, YEAR');
    await expect(page.getByRole('button', { name: 'Add trials' })).toBeDisabled();
  });
});
