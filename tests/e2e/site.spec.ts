import { readFileSync } from 'node:fs';
import { test, expect, type Page } from './fixtures';
import type { TrialData } from '../../lib/data';

// The suite runs against `npm run build:mock`, so expectations come from the sample data.
const data = JSON.parse(readFileSync('data/trials.mock.json', 'utf8')) as TrialData;

const PLANT = 'ageratum-monarch-magic';
const plant = data.cultivars.find((c) => c.id === PLANT)!;
const rounds = data.evaluations.filter((e) => e.cultivarId === PLANT);
const hasPhoto = (id: string, date: string) =>
  !!data.cultivars.find((c) => c.id === id)?.images.some((i) => i.date === date && i.mirrored);
const noPhotoRound = data.evaluations.find((e) => !hasPhoto(e.cultivarId, e.date))!;
const fmt = (iso: string) =>
  new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });

// Records Content-Security-Policy violations, so headers that block the site fail the test.
function watchCsp(page: Page) {
  const violations: string[] = [];
  page.on('console', (m) => {
    if (/Content Security Policy|Refused to/i.test(m.text())) violations.push(m.text());
  });
  return violations;
}
const dialogOpen = (page: Page) => page.evaluate(() => !!document.querySelector('dialog')?.open);
const waitClosed = (page: Page) => page.waitForFunction(() => !document.querySelector('dialog')?.open);

test.describe('security headers', () => {
  for (const path of ['/', '/trial-gardens/', `/trial-gardens/${PLANT}/`, '/partners/', '/visit/', '/about/']) {
    test(`${path} loads with no blocked scripts`, async ({ page }) => {
      const violations = watchCsp(page);
      const res = await page.goto(path);
      expect(res?.status()).toBe(200);
      expect(res?.headers()['content-security-policy']).toBeTruthy();
      await page.waitForLoadState('load');
      expect(violations).toEqual([]);
    });
  }

  test('unknown pages return the 404 page', async ({ page }) => {
    const res = await page.goto('/no-such-page/');
    expect(res?.status()).toBe(404);
    await expect(page.locator('main')).toBeVisible();
  });
});

// What iMessage, Slack, Teams, Facebook and LinkedIn read to show a preview card for a link.
// Request-only (they don't run scripts), and the picture must exist on the site.
test.describe('link previews', () => {
  const meta = (html: string, attr: string, name: string) =>
    html.match(new RegExp(`<meta ${attr}="${name}" content="([^"]*)"`))?.[1];
  for (const path of ['/', '/about/', '/trial-gardens/', `/trial-gardens/${PLANT}/`, '/partners/', '/visit/']) {
    test(`${path} has a title, text and picture for shared links`, async ({ request }, info) => {
      test.skip(info.project.name !== 'desktop', 'no browser involved; run once');
      const html = await (await request.get(path)).text();
      for (const name of ['og:title', 'og:description', 'og:image', 'og:image:alt', 'og:url']) {
        expect(meta(html, 'property', name), name).toBeTruthy();
      }
      expect(meta(html, 'name', 'twitter:card')).toBe('summary_large_image');
      expect(new URL(meta(html, 'property', 'og:url')!).pathname).toBe(path);
      const image = new URL(meta(html, 'property', 'og:image')!);
      expect(image.protocol).toBe('https:');
      const res = await request.get(image.pathname);
      expect(res.ok(), image.pathname).toBe(true);
      expect(res.headers()['content-type']).toMatch(/^image\//);
    });
  }

  test('a cultivar link shows that plant\'s latest photo', async ({ request }, info) => {
    test.skip(info.project.name !== 'desktop', 'no browser involved; run once');
    const html = await (await request.get(`/trial-gardens/${PLANT}/`)).text();
    expect(meta(html, 'property', 'og:title')).toContain(plant.name);
    expect(new URL(meta(html, 'property', 'og:image')!).pathname).toMatch(new RegExp(`^/plants/${PLANT}--`));
  });
});

test.describe('Florida First Flush branding', () => {
  const loaded = (page: Page, sel: string) =>
    page.locator(sel).evaluateAll((els) => els.map((e) => (e as HTMLImageElement).naturalWidth > 0));

  test('home page names the program in text, with the art beside it', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Florida\s*First Flush/);
    await page.waitForLoadState('networkidle');
    expect(await loaded(page, 'img[src*="/brand/first-flush-art"]')).toContain(true);
  });

  test('Participants: Plant Source and Industry Partners logos, nothing else on the cards', async ({ page }) => {
    await page.goto('/partners/');
    await page.waitForLoadState('networkidle');
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Participants');
    const sources = page.getByRole('region', { name: 'Plant Source' });
    const logos = await loaded(page, '[aria-labelledby="group-plant-source"] img[alt$=" logo"]');
    expect(logos.length).toBe(await sources.getByRole('listitem').count());
    expect(logos.length).toBeGreaterThan(0);
    await expect(sources.getByRole('listitem').first()).toHaveText('');
    // Industry Partners: same boxes, their own logos
    const partners = page.getByRole('region', { name: 'Industry Partners' });
    const partnerLogos = await loaded(page, '[aria-labelledby="group-industry-partners"] img[alt$=" logo"]');
    expect(partnerLogos).toEqual([true, true]);
    await expect(partners.getByRole('img', { name: "Harrell's logo" })).toBeVisible();
    await expect(partners.getByRole('img', { name: 'Amerigrow-McGill logo' })).toBeVisible();
    expect(logos.every(Boolean)).toBe(true);
    // UF policy 12-023: recognition must say it is not an endorsement
    await expect(page.getByText('does not imply endorsement')).toBeVisible();
  });

  test('a round without a photo shows the program icon', async ({ page }) => {
    await page.goto(`/trial-gardens/${noPhotoRound.cultivarId}/`);
    await page.getByRole('button', { name: `Select the ${fmt(noPhotoRound.date)} round (no photo on file)` }).click();
    await expect(page.getByRole('img', { name: /No trial photo on file/ }).first().locator('img[src*="/brand/"]')).toHaveCount(1);
  });
});

test.describe('alt text (UF/IFAS branding: every image needs a description)', () => {
  for (const path of ['/', '/trial-gardens/', `/trial-gardens/${PLANT}/`, '/partners/', '/visit/', '/about/']) {
    test(`${path} has meaningful alt text on every image`, async ({ page }) => {
      await page.goto(path);
      await page.waitForLoadState('networkidle');
      // images marked decorative (role=presentation / aria-hidden) may have empty alt
      const imgs = await page.locator('img').evaluateAll((els) => els.map((e) => ({
        src: e.getAttribute('src') ?? '',
        alt: e.getAttribute('alt'),
        decorative: e.getAttribute('role') === 'presentation' || e.closest('[aria-hidden="true"]') !== null,
      })));
      const bad = imgs.filter((i) => !i.decorative && (!i.alt || !i.alt.trim() || /\.(webp|png|jpe?g|svg)$/i.test(i.alt)));
      expect(bad, JSON.stringify(bad.slice(0, 5))).toEqual([]);
      expect(imgs.length).toBeGreaterThan(0);
    });
  }

  test('cultivar photos name the plant and the date', async ({ page }) => {
    await page.goto(`/trial-gardens/${PLANT}/`);
    const alts = await page.locator('main img').evaluateAll((els) => els.map((e) => e.getAttribute('alt') ?? ''));
    expect(alts.length).toBeGreaterThan(0);
    for (const alt of alts) {
      expect(alt).toContain(plant.name);
      expect(alt).toContain(plant.genus);
      expect(alt).toMatch(/photographed \w{3} \d{1,2}, \d{4}/);
    }
  });
});

test.describe('trial gardens database', () => {
  test('lists every cultivar and search filters them', async ({ page }) => {
    await page.goto('/trial-gardens/');
    const cards = page.locator(`main a[href*="/trial-gardens/"]`);
    await expect(cards).toHaveCount(data.cultivars.length);
    await page.getByPlaceholder('Cultivar, genus, supplier, or color').fill('lantana');
    const lantanas = data.cultivars.filter((c) =>
      [c.name, c.genus, c.supplier].some((v) => v?.toLowerCase().includes('lantana'))).length;
    await expect(cards).toHaveCount(lantanas);
    expect(lantanas).toBeGreaterThan(0);
  });

  test('year, flower color, light exposure and planting type filters', async ({ page }) => {
    test.slow(); // many steps, each re-rendering the full list
    await page.goto('/trial-gardens/');
    const cards = page.locator(`main a[href*="/trial-gardens/"]`);
    const pick = (label: string, option: string) => page.getByLabel(label).selectOption({ label: option });

    // one option per trial year, newest first
    const years = [...new Set(data.cultivars.map((c) => c.year).filter((y) => y != null))].sort((a, b) => b! - a!);
    await expect(page.getByLabel('Year').locator('option')).toHaveText(['All years', ...years.map(String)]);
    await pick('Year', String(years[0]));
    await expect(cards).toHaveCount(data.cultivars.filter((c) => c.year === years[0]).length);
    await pick('Year', 'All years');

    await pick('Flower color', 'Pink');
    await expect(cards).toHaveCount(data.cultivars.filter((c) => c.flowerColor === 'Pink').length);
    await pick('Flower color', 'Unknown');
    await expect(cards).toHaveCount(data.cultivars.filter((c) => c.flowerColor === 'Unknown').length);
    await pick('Flower color', 'All colors');

    // every cultivar is in the ground today; none in baskets
    await pick('Planting type', 'In-ground');
    await expect(cards).toHaveCount(data.cultivars.length);
    await pick('Planting type', 'In-basket');
    await expect(cards).toHaveCount(0);
    await expect(page.getByText('No cultivars in this trial are planted in baskets.')).toBeVisible();
    await pick('Planting type', 'All planting types');

    // light exposure isn't recorded yet
    await pick('Light exposure', 'Full sun');
    await expect(cards).toHaveCount(0);
    await expect(page.getByText("Light exposure hasn't been recorded for these cultivars yet.")).toBeVisible();
    await page.getByRole('button', { name: 'Clear filters' }).click();
    await expect(cards).toHaveCount(data.cultivars.length);
  });

  test('every cultivar has a flower color, inferred from its name or "Unknown"', () => {
    for (const c of data.cultivars) expect(c.flowerColor, c.name).toBeTruthy();
  });
});

test.describe('cultivar page', () => {
  test.beforeEach(async ({ page }) => {
    await page.goto(`/trial-gardens/${PLANT}/`);
  });

  test('main photo opens full screen and closes with the X', async ({ page }) => {
    const hero = page.getByRole('button', { name: /View larger photo/ });
    await hero.click();
    await expect.poll(() => dialogOpen(page)).toBe(true);
    const src = await page.locator('dialog img').getAttribute('src');
    expect(src).not.toContain('-thumb');
    await page.getByRole('button', { name: 'Close photo' }).click();
    await waitClosed(page);
    await expect(hero).toBeFocused();
  });

  test('Escape and clicking outside the photo close the viewer', async ({ page }) => {
    const hero = page.getByRole('button', { name: /View larger photo/ });
    await hero.click();
    await expect.poll(() => dialogOpen(page)).toBe(true);
    await page.keyboard.press('Escape');
    await waitClosed(page);

    await hero.click();
    await expect.poll(() => dialogOpen(page)).toBe(true);
    const vp = page.viewportSize()!;
    await page.mouse.click(4, vp.height - 4);
    await waitClosed(page);
  });

  for (const e of rounds) {
    test(`history row ${e.date} opens that round's photo and scores`, async ({ page }) => {
      const row = page.getByRole('button', { name: `View the photo from the ${fmt(e.date)} round full screen` });
      await row.click();
      await expect.poll(() => dialogOpen(page)).toBe(true);
      const dialog = page.locator('dialog');
      expect(await dialog.locator('img').getAttribute('src')).toContain(`--${e.date}.`);
      await expect(dialog).toContainText(fmt(e.date));
      if (e.avg === null) {
        await expect(dialog).toContainText('Not yet scored this round');
      } else {
        const score = (label: string) =>
          dialog.locator('dl > div').filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).locator('dd');
        await expect(score('Average')).toHaveText(e.avg.toFixed(1));
        await expect(score('Heat Resistance')).toHaveText(e.heatResistance!.toFixed(1));
        await expect(score('Uniformity')).toHaveText(e.uniformity!.toFixed(1));
        await expect(score('Flower Power')).toHaveText(e.flowerPower!.toFixed(1));
        await expect(score('Foliage')).toHaveText(e.foliage!.toFixed(1));
      }
      await page.keyboard.press('Escape');
      await waitClosed(page);
      await expect(row).toBeFocused();
      await expect(row).toHaveAttribute('aria-pressed', 'true');
    });
  }

  test('Enter on a history row opens it', async ({ page }) => {
    const row = page.getByRole('button', { name: `View the photo from the ${fmt(rounds[1].date)} round full screen` });
    await row.focus();
    await page.keyboard.press('Enter');
    await expect.poll(() => dialogOpen(page)).toBe(true);
  });

  test('sponsor credit links out safely', async ({ page }) => {
    for (const s of data.meta.sponsors) {
      const link = page.getByRole('link', { name: s.name });
      await expect(link).toHaveAttribute('target', '_blank');
      await expect(link).toHaveAttribute('rel', /noopener/);
    }
  });

  test('page shows the plant from the data', async ({ page }) => {
    await expect(page.getByRole('heading', { level: 1 })).toHaveText(plant.name);
    await expect(page.getByRole('heading', { name: 'History' })).toBeVisible();
  });
});

test('a round without a photo is selected but opens no viewer', async ({ page }) => {
  await page.goto(`/trial-gardens/${noPhotoRound.cultivarId}/`);
  const row = page.getByRole('button', { name: `Select the ${fmt(noPhotoRound.date)} round (no photo on file)` });
  await row.click();
  await expect(row).toHaveAttribute('aria-pressed', 'true');
  expect(await dialogOpen(page)).toBe(false);
});

test.describe('visit page', () => {
  test('contact form is disabled and cannot put details in the URL', async ({ page }) => {
    await page.goto('/visit/');
    await expect(page.getByText("Online messages aren't available yet")).toBeVisible();
    const fields = page.locator('main form').locator('input, textarea, button');
    for (const f of await fields.all()) await expect(f).toBeDisabled();
    await page.locator('main form button[type=submit]').click({ force: true });
    expect(new URL(page.url()).search).toBe('');
  });

  test('map is embedded from Google Maps', async ({ page }) => {
    await page.goto('/visit/');
    await expect(page.locator('iframe[src^="https://www.google.com/maps"]')).toHaveCount(1);
  });
});
