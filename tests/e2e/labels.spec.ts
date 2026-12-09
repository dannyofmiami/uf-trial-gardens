import { test, expect as baseExpect, type Page } from './fixtures';

// The printed labels have to fit whatever name or logo they're given, since nobody can check
// every one by eye. These trials are made up to be as awkward as possible, and the logo files
// are swapped for extreme shapes (or taken away) to check the safeguards in
// components/admin/{SignageLabel,ProductionLabel}.tsx.

const PASSWORD = 'test-admin-password-123'; // matches playwright.config.ts
const expect = baseExpect.configure({ timeout: 20_000 });
const YEAR = 2031;   // newer than the sample data, so the labels tab opens on just these

const trial = (name: string, genus: string, supplier: string | null) => ({
  added: true,
  fields: { name, genus, supplier, flowerColor: null, year: YEAR, status: 'In Ground', lightExposure: '', comments: null },
  rounds: {},
});
const TRIALS = {
  'one-long-word': trial('Supercalifragilisticexpialidociousandthensome', 'Interspecificgeraniumhybridus', 'Ball FloraPlants'),
  'very-long-name': trial(
    'Grand Prize Winning Extra Large Double Flowered Deep Burgundy Red With White Picotee Edge And Silver Foliage Selection 2031',
    'Geranium interspecific hybrid', 'Danziger'),
  'unknown-supplier': trial('Sunny', 'Lantana', 'A Very Long Unknown Supplier Company International Holdings LLC'),
  'missing-logo': trial('Lanna Lace', 'African Marigold', 'PanAmerican Seed'),
  'no-supplier': trial('X', 'Y', null),
};
const svg = (w: number, h: number) =>
  `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="${w}" height="${h}" fill="#c00"/></svg>`;

async function setUp(page: Page) {
  const edits = { cultivars: TRIALS };
  await page.context().route('**/content/cultivar-edits.json*', (r) => r.fulfill({ json: edits }));
  await page.context().route('**/api/admin/cultivars', (r) => r.fulfill({ json: edits }));
  // logos: one far too wide, one far too tall, one missing
  await page.context().route('**/partners/ballfloral.webp', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg(2000, 10) }));
  await page.context().route('**/partners/danziger.webp', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg(10, 2000) }));
  await page.context().route('**/partners/panamerican.webp', (r) => r.fulfill({ status: 404, body: '' }));
  await page.goto('/admin/');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByRole('tab', { name: 'QR labels' }).click();
  await expect(page.getByLabel('Labels for year')).toHaveValue(String(YEAR));
}

// every part of every printed label stays inside the label (and, for signage, inside the
// window the steel plate leaves open); nothing is still waiting to be fitted
async function everythingInside(page: Page, kind: 'signage' | 'production') {
  const labels = page.locator(`#qr-print article.${kind}-label`);
  await expect(labels).toHaveCount(Object.keys(TRIALS).length);
  const result = await labels.evaluateAll((els) => els.map((el) => {
    const frame = (el.querySelector('[data-window]') ?? el).getBoundingClientRect();
    const name = el.querySelector('[data-name]')!.getBoundingClientRect();
    const parts = [...el.querySelectorAll('[data-window] > *, [data-name], [role=img], img')];
    const outside = parts.filter((p) => {
      const b = p.getBoundingClientRect();
      return b.left < frame.left - 0.5 || b.right > frame.right + 0.5 || b.top < frame.top - 0.5 || b.bottom > frame.bottom + 0.5;
    }).length;
    // the name's text, wherever it ended up, stays inside its own box (it clips at worst)
    const text = [...el.querySelectorAll('[data-name] *')].map((t) => t.getBoundingClientRect());
    const nameSpill = text.some((b) => b.width && (b.left < name.left - 1 || b.right > name.right + 1 || b.top < name.top - 1 || b.bottom > name.bottom + 1));
    return { id: (el as HTMLElement).dataset.trial, fit: (el as HTMLElement).dataset.fit, outside, nameSpill };
  }));
  for (const r of result) {
    expect(r.fit, r.id).not.toBe('pending');
    expect(r.outside, `${r.id}: parts outside the label`).toBe(0);
  }
  return result;
}

test.describe('label safeguards', () => {
  test.beforeEach(({}, info) => test.skip(info.project.name !== 'desktop', 'admin is a desktop task; run once'));

  test('signage labels fit any name and any logo, and flag the ones to check', async ({ page }) => {
    test.slow();
    await setUp(page);
    await page.getByRole('radio', { name: /Signage label/ }).check();
    await page.getByRole('radio', { name: /All trials/ }).check();
    await expect(page.getByRole('button', { name: 'Print labels' })).toBeEnabled();
    const result = await everythingInside(page, 'signage');
    const by = Object.fromEntries(result.map((r) => [r.id, r]));
    // a single 45-letter word is broken to fit, and flagged, rather than cut off
    expect(by['one-long-word'].fit).toBe('small');
    expect(by['one-long-word'].nameSpill).toBe(false);
    expect(by['no-supplier'].fit).toBe('ok');

    const alert = page.locator('#panel-labels').getByRole('alert');
    await expect(alert).toContainText(/labels? to check before printing/);
    await expect(alert).toContainText("Lanna Lace’: the company logo didn't load");
    await expect(alert).toContainText('Supercalifragilisticexpialidociousandthensome');
    // the missing logo falls back to the company's name; an unknown supplier shows its name too
    const print = page.locator('#qr-print');
    await expect(print.locator('[data-trial="missing-logo"]')).toContainText('PanAmerican Seed');
    await expect(print.locator('[data-trial="unknown-supplier"]')).toContainText('A Very Long Unknown Supplier');
    // the extreme logo shapes stay in their box
    for (const id of ['one-long-word', 'very-long-name']) {
      const box = await print.locator(`[data-trial="${id}"] img[alt$=" logo"]`).boundingBox();
      expect(box!.width).toBeLessThanOrEqual(2.2 * 96 + 1);
      expect(box!.height).toBeLessThanOrEqual(0.6 * 96 + 1);
    }
  });

  test('production labels fit any name on the stake', async ({ page }) => {
    test.slow();
    await setUp(page);
    await page.getByRole('radio', { name: /Production label/ }).check();
    await page.getByRole('radio', { name: /All trials/ }).check();
    await expect(page.getByRole('button', { name: 'Print labels' })).toBeEnabled();
    const result = await everythingInside(page, 'production');
    const by = Object.fromEntries(result.map((r) => [r.id, r]));
    expect(by['missing-logo'].fit).toBe('ok');
    expect(by['no-supplier'].fit).toBe('ok');
    for (const id of ['one-long-word', 'very-long-name']) {
      expect(by[id].fit).toBe('small');
      expect(by[id].nameSpill, id).toBe(false);
    }
    // the QR code is never covered: the name starts after it
    const qr = await page.locator('#qr-print [data-trial="very-long-name"] [role=img]').boundingBox();
    const name = await page.locator('#qr-print [data-trial="very-long-name"] [data-name]').boundingBox();
    expect(name!.x).toBeGreaterThanOrEqual(qr!.x + qr!.width);
  });
});
