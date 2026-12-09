import { readFileSync } from 'node:fs';
import QRCode from 'qrcode';
import { test, expect as baseExpect, type Page } from './fixtures';
import type { BrowserContext } from '@playwright/test';
import type { TrialData } from '../../lib/data';
import { isEmptyEdit, validateCultivarEdit } from '../../lib/cultivar-validate.mjs';
import { derive } from '../../scripts/lib/derive.mjs';

// The research team's list: dead plants show N/A, researcher comments and round notes on the
// cultivar page, stepping through every photo from the hero, and QR plant labels that open
// the public page or (on a signed-in device) the editor. Saved edits live in memory here.

const PASSWORD = 'test-admin-password-123'; // matches playwright.config.ts
const expect = baseExpect.configure({ timeout: 15_000 });
const data = JSON.parse(readFileSync('data/trials.mock.json', 'utf8')) as TrialData;
const ID = 'osteospermum-akila-sunshine-yellow';
const NAME = 'Akila Sunshine Yellow';
const rounds = data.evaluations.filter((e) => e.cultivarId === ID).map((e) => e.date).sort();
const LAST = rounds.at(-1)!;
const fmt = (iso: string) =>
  new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

async function memoryEdits(context: BrowserContext) {
  const edits: { cultivars: Record<string, any> } = { cultivars: {} };
  await context.route('**/content/cultivar-edits.json*', (r) => r.fulfill({ json: edits }));
  await context.route('**/api/admin/cultivars', (r) => r.fulfill({ json: edits }));
  await context.route('**/api/admin/cultivars/*', (r) => {
    const id = new URL(r.request().url()).pathname.split('/').pop()!;
    const result = validateCultivarEdit(r.request().postDataJSON());
    if (result.errors) return r.fulfill({ status: 400, json: { error: 'Please fix the highlighted fields.', fields: result.errors } });
    const saved = { ...result.edit, updatedAt: new Date().toISOString() };
    if (isEmptyEdit(result.edit)) delete edits.cultivars[id];
    else edits.cultivars[id] = saved;
    return r.fulfill({ json: saved });
  });
  return edits;
}

const signIn = async (page: Page, { remember = false } = {}) => {
  await page.goto('/admin/');
  await page.getByLabel('Password').fill(PASSWORD);
  if (remember) await page.getByLabel('Keep me signed in on this device').check();
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('tab', { name: 'Cultivars' })).toHaveAttribute('aria-selected', 'true');
};
const openAkila = async (page: Page) => {
  await page.getByLabel('Find a cultivar').fill('Akila');
  await page.getByRole('navigation', { name: 'Cultivars' }).getByRole('button', { name: new RegExp(NAME) }).click();
  await expect(page.getByLabel('Cultivar name')).toHaveValue(NAME);
};
const save = async (page: Page) => {
  await page.getByRole('button', { name: 'Save changes' }).click();
  await expect(page.getByText(/Saved.*The public page shows this now/)).toBeVisible();
};

test.describe('research team updates', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'admin is a desktop task; run once'));

  test('a plant marked dead shows N/A and the generic plant picture', async ({ page, context }) => {
    test.slow();
    const edits = await memoryEdits(context);
    await signIn(page);
    await openAkila(page);
    const round = page.getByRole('article', { name: new RegExp(fmt(LAST)) });
    await round.getByLabel('Plant died').check();
    await expect(round.getByLabel('No rating: the plant died')).toBeVisible();
    await save(page);
    expect(edits.cultivars[ID].rounds[LAST]).toMatchObject({ dead: true });

    const pub = await context.newPage();
    await pub.goto(`/trial-gardens/${ID}/`);
    await expect(pub.getByLabel('No rating: the plant died')).toBeVisible();
    await expect(pub.getByText('Died during trial')).toBeVisible();
    await expect(pub.getByRole('img', { name: `No photo: ${NAME} died during the trial` }).first()).toBeVisible();
    const deadRow = pub.locator('tbody tr', { has: pub.locator('th', { hasText: fmt(LAST) }) });
    await expect(deadRow.locator('td[data-label="Average"]')).toHaveText('N/A');
    // the rounds before it keep their scores
    const before = pub.locator('tbody tr', { has: pub.locator('th', { hasText: fmt(rounds.at(-2)!) }) });
    await expect(before.locator('td[data-label="Average"]')).not.toHaveText('N/A');

    // the database card too
    await pub.goto('/trial-gardens/');
    const card = pub.getByRole('link', { name: new RegExp(NAME) }).first();
    await expect(card.getByLabel('No rating: the plant died')).toBeVisible();
  });

  test('researcher comments and round notes show on the cultivar page', async ({ page, context }) => {
    test.slow();
    await memoryEdits(context);
    await signIn(page);
    await openAkila(page);
    await page.getByLabel('Researcher comments').fill('Held color through August.\nStrong pick for baskets.');
    await page.getByRole('article', { name: new RegExp(fmt(LAST)) }).getByLabel('Notes').fill('Some leaf spot after the storm.');
    await save(page);

    const pub = await context.newPage();
    await pub.goto(`/trial-gardens/${ID}/`);
    const comments = pub.getByRole('region', { name: 'Researcher comments' });
    await expect(comments).toContainText('Held color through August.');
    await expect(comments).toContainText('Strong pick for baskets.');
    await expect(pub.getByRole('heading', { name: 'Notes from each round' })).toBeVisible();
    await expect(pub.getByRole('listitem').filter({ hasText: fmt(LAST) })).toContainText('Some leaf spot after the storm.');
  });

  test('QR labels open the public page, or the editor when signed in on the device', async ({ page, context }) => {
    test.slow();
    await memoryEdits(context);
    await page.goto(`/q/?t=${ID}`);
    await expect(page).toHaveURL(new RegExp(`/trial-gardens/${ID}/$`));
    await page.goto('/q/?t=no-such-trial');
    await expect(page.getByRole('heading', { name: 'Trial not found' })).toBeVisible();

    // signed in for this tab only: a scan (a new tab) still goes to the public page
    await signIn(page);
    const scan = await context.newPage();
    await scan.goto(`/q/?t=${ID}`);
    await expect(scan).toHaveURL(new RegExp(`/trial-gardens/${ID}/$`));

    // "Keep me signed in": a scan opens that trial's editor
    await page.getByRole('button', { name: 'Sign out' }).click();
    await signIn(page, { remember: true });
    await scan.goto(`/q/?t=${ID}`);
    await expect(scan).toHaveURL(new RegExp(`/admin/\\?trial=${ID}$`));
    await expect(scan.getByLabel('Cultivar name')).toHaveValue(NAME);

    // signing out forgets it
    await page.getByRole('button', { name: 'Sign out' }).click();
    await scan.goto(`/q/?t=${ID}`);
    await expect(scan).toHaveURL(new RegExp(`/trial-gardens/${ID}/$`));
  });

  test('QR labels: both label types hold the trial\'s link', async ({ page, context, baseURL }) => {
    await memoryEdits(context);
    await signIn(page);
    await page.getByRole('tab', { name: 'QR labels' }).click();
    await page.getByRole('radio', { name: /Choose trials/ }).check();
    await page.getByLabel('Find trials to label').fill('Akila');
    await page.getByRole('checkbox', { name: new RegExp(`${NAME}.*`) }).first().check();
    // the build under test has no NEXT_PUBLIC_SITE_URL, so links use the production address
    const expected = await QRCode.toString(`https://trialgardens.ifas.ufl.edu/q/?t=${ID}`, { type: 'svg', margin: 0, errorCorrectionLevel: 'M' });
    // same modules drawn (the browser re-serializes the markup, so compare the paths)
    const paths = (markup: string) => [...markup.matchAll(/ d="([^"]+)"/g)].map((m) => m[1]);
    for (const kind of [/Signage label/, /Production label/]) {
      await page.getByRole('radio', { name: kind }).check();
      const label = page.locator(`#panel-labels article[data-trial="${ID}"]`);
      await expect(label).toContainText(NAME);
      await expect(label.getByRole('img', { name: `QR code for ${NAME}` }).locator('svg')).toHaveCount(1);
      const svg = await label.getByRole('img', { name: `QR code for ${NAME}` }).innerHTML();
      expect(paths(svg)).toEqual(paths(expected));
      expect(paths(svg).length).toBe(2);
      await expect(page.getByRole('button', { name: 'Print labels' })).toBeEnabled();
    }
    expect(baseURL).toBeTruthy();
  });
});

test('the hero arrows step through every photo, into earlier rounds', async ({ page }) => {
  const PLANT = 'ageratum-monarch-magic';
  const c = data.cultivars.find((x) => x.id === PLANT)!;
  const dates = [...new Set(c.images.filter((i) => i.mirrored).map((i) => i.date))].sort();
  test.skip(dates.length < 2, 'needs photos from two rounds');
  await page.goto(`/trial-gardens/${PLANT}/`);
  await expect(page.getByText(`Latest photo · ${fmt(dates.at(-1)!)}`)).toBeVisible();
  await page.getByRole('button', { name: 'Previous photo' }).click();
  await expect(page.getByText(`Showing · ${fmt(dates.at(-2)!)}`)).toBeVisible();
  await page.getByRole('button', { name: 'Next photo' }).click();
  await expect(page.getByText(`Latest photo · ${fmt(dates.at(-1)!)}`)).toBeVisible();
});

test('a "dead" round in the spreadsheet leaves the plant unrated from then on', () => {
  const plant = () => ({ id: 'p', name: 'P', genus: 'G', flowerColor: 'Red', images: [] } as any);
  const list = [plant()];
  const e = (date: string, avg: number | null, dead?: boolean) => ({
    cultivarId: 'p', date, heatResistance: avg, uniformity: avg, flowerPower: avg, foliage: avg, avg, ...(dead ? { dead } : {}),
  });
  derive(list, [e('2026-01-10', 4), e('2026-02-10', null, true), e('2026-03-10', 3)]);
  expect(list[0].diedOn).toBe('2026-02-10');
  expect(list[0].currentAvg).toBeNull();
  expect(list[0].latestScores.heatResistance).toBeNull();
});
