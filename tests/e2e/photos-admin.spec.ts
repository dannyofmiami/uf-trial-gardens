import { test, expect as baseExpect, type Page } from './fixtures';
import type { BrowserContext } from '@playwright/test';
import sharp from 'sharp';
import { isEmptyEdit, validateCultivarEdit } from '../../lib/cultivar-validate.mjs';

// Adding photos to a round in the admin, on a desktop and on a phone. Uploads go to the test
// server for real (out/plants/u/), so the public page loads the stored files; saved edits are
// kept in memory, as in trials-admin.spec.ts, so other tests don't see them.

const PASSWORD = 'test-admin-password-123'; // matches playwright.config.ts
// resizing camera-sized photos in the browser is slow on a busy test machine
const expect = baseExpect.configure({ timeout: 45_000 });
const ID = 'osteospermum-akila-sunshine-yellow';
const NAME = 'Akila Sunshine Yellow';
const ROUND = 'May 6, 2026';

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

// a JPEG bigger than the site's 1400px and carrying EXIF text, to check the upload is resized
// and loses it (kept small otherwise: resizing is slow work for a busy test machine)
const MARKER = 'exif-should-not-survive';
const photo = async (name: string, hue: number) => ({
  name,
  mimeType: 'image/jpeg',
  buffer: await sharp({ create: { width: 1800, height: 1200, channels: 3, background: { r: hue, g: 120, b: 255 - hue } } })
    .jpeg().withExif({ IFD0: { Copyright: MARKER, Artist: MARKER } }).toBuffer(),
});

const signInAndOpen = async (page: Page) => {
  await page.goto('/admin/');
  await page.getByLabel('Password').fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await page.getByLabel('Find a cultivar').fill('Akila');
  await page.getByRole('navigation', { name: 'Cultivars' }).getByRole('button', { name: new RegExp(NAME) }).click();
  await expect(page.getByLabel('Cultivar name')).toHaveValue(NAME);
};

test.describe('round photos in the admin', () => {
  test('take and choose photos, up to 5 a round, then see them on the public page', async ({ page, context, request }) => {
    test.slow();
    const edits = await memoryEdits(context);
    await signInAndOpen(page);
    const round = page.getByRole('article', { name: new RegExp(ROUND) });
    const tiles = round.getByRole('list', { name: `Photos for ${ROUND}` }).getByRole('listitem');
    await expect(round.getByRole('img', { name: `Spreadsheet photo, ${ROUND}` })).toBeVisible();
    await expect(round.getByText('1 of 5')).toBeVisible();

    // two saved photos at once, then one from the camera
    await round.getByLabel('Choose photos').setInputFiles([await photo('a.jpg', 40), await photo('b.jpg', 120)]);
    await expect(round.getByRole('status').filter({ hasText: '2 photos added. Save changes to publish.' })).toBeVisible();
    await round.getByLabel('Take photo').setInputFiles([await photo('c.jpg', 200)]);
    await expect(round.getByRole('img', { name: `Photo 3, ${ROUND}` })).toBeVisible();
    await expect(round.getByText('4 of 5')).toBeVisible();

    // picking more than fit keeps only what fits
    await round.getByLabel('Choose photos').setInputFiles([await photo('d.jpg', 10), await photo('e.jpg', 90), await photo('f.jpg', 160)]);
    await expect(round.getByRole('alert')).toContainText('Only 1 of the 3 you picked fit');
    await expect(tiles).toHaveCount(5);
    await expect(round.getByText('5 of 5')).toBeVisible();
    await expect(round.getByText('This round has 5 photos. Remove one to add another.')).toBeVisible();
    await expect(round.getByLabel('Take photo')).toBeDisabled();
    await expect(round.getByLabel('Choose photos')).toBeDisabled();

    // removing the spreadsheet photo frees a slot, and it can be put back
    await round.getByRole('button', { name: `Remove the spreadsheet photo, ${ROUND}` }).click();
    await expect(round.getByText('Spreadsheet photo removed.')).toBeVisible();
    await expect(round.getByLabel('Choose photos')).toBeEnabled();
    await round.getByRole('button', { name: `Remove photo 4, ${ROUND}` }).click();
    await expect(round.getByText('3 of 5')).toBeVisible();

    await page.getByRole('button', { name: 'Save changes' }).click();
    await expect(page.getByRole('status').filter({ hasText: 'Saved' })).toBeVisible();
    const saved = edits.cultivars[ID].rounds['2026-05-06'];
    expect(saved.hidePhoto).toBe(true);
    expect(saved.photos).toHaveLength(3);

    // the stored photo is resized and carries none of the camera's data
    const res = await request.get(`/plants/u/${ID}/${saved.photos[0]}`);
    expect(res.ok()).toBe(true);
    const bytes = await res.body();
    expect(bytes.includes(MARKER)).toBe(false);
    const meta = await sharp(bytes).metadata();
    expect(Math.max(meta.width!, meta.height!)).toBeLessThanOrEqual(1400);
    expect(meta.exif).toBeUndefined();

    // the public page: the round's photos in the hero, the history and the full-screen viewer
    const pub = await context.newPage();
    await pub.goto(`/trial-gardens/${ID}/`);
    await expect(pub.getByRole('group', { name: 'Photos from this round' }).getByRole('button')).toHaveCount(3);
    const row = pub.getByRole('button', { name: `View the 3 photos from the ${ROUND} round full screen` });
    await expect(row).toBeVisible();
    await row.click();
    const viewer = pub.getByRole('dialog');
    await expect(viewer.getByText(`${NAME} · ${ROUND} · 1 of 3`)).toBeVisible();
    await viewer.getByRole('button', { name: 'Next photo →' }).click();
    await expect(viewer.getByText(`${NAME} · ${ROUND} · 2 of 3`)).toBeVisible();
    await expect.poll(() => viewer.locator('img').evaluate((img: HTMLImageElement) => img.naturalWidth)).toBeGreaterThan(0);
    await pub.keyboard.press('ArrowLeft');
    await expect(viewer.getByText(`${NAME} · ${ROUND} · 1 of 3`)).toBeVisible();
  });

  test('a file that isn\'t a photo shows an error and uploads nothing', async ({ page, context }) => {
    test.slow();
    await memoryEdits(context);
    let uploads = 0;
    page.on('request', (r) => { if (r.url().includes('/api/admin/photos/')) uploads++; });
    await signInAndOpen(page);
    const round = page.getByRole('article', { name: new RegExp(ROUND) });
    await round.getByLabel('Choose photos').setInputFiles([{ name: 'notes.jpg', mimeType: 'image/jpeg', buffer: Buffer.from('not an image') }]);
    await expect(round.getByRole('alert')).toContainText('notes.jpg: Couldn’t read this photo. Try a JPEG, or take it again.');
    await round.getByRole('button', { name: 'Dismiss' }).click();
    await expect(round.getByText('1 of 5')).toBeVisible();
    expect(uploads).toBe(0);
  });
});
