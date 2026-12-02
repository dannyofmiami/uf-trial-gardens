import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures';
import type { TrialData } from '../../lib/data';

// December 2026 meeting notes: the ifas.ufl.edu header, the program's new name, the
// announcement under the Florida First Flush strip, and the trial summary on the database page.
const data = JSON.parse(readFileSync('data/trials.mock.json', 'utf8')) as TrialData;
const repoBanner = JSON.parse(readFileSync('public/content/banner.json', 'utf8'));
const newest = Math.max(...data.cultivars.map((c) => c.year ?? 0));

test('the header matches ifas.ufl.edu: orange-line logo, program name, menu', async ({ page }, info) => {
  await page.goto('/about/');
  const header = page.locator('header');
  await expect(header.getByRole('img', { name: 'UF Institute of Food and Agricultural Sciences' }))
    .toHaveAttribute('src', /IFAS-White-orange-line\.svg$/);
  await expect(header.getByRole('link', { name: 'Florida First Flush - Trial Garden' })).toHaveAttribute('href', '/');
  await expect(page).toHaveTitle(/Florida First Flush - Trial Garden/);
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Florida First Flush');

  const menu = page.getByRole('navigation', { name: 'Primary' });
  if (info.project.name === 'mobile') {
    // folds behind MENU, like ifas.ufl.edu on a phone or a zoomed-in browser
    await expect(menu).toBeHidden();
    await page.getByRole('button', { name: 'Menu' }).click();
  }
  await expect(menu.getByRole('link', { name: 'Participants' })).toBeVisible();
  await expect(menu.getByRole('link', { name: 'About the Program' })).toHaveAttribute('aria-current', 'page');
  await menu.getByRole('link', { name: 'Participants' }).click();
  await expect(page).toHaveURL(/\/partners\/$/);
  if (info.project.name === 'mobile') await expect(menu).toBeHidden();
});

test('home: the announcement comes after the Florida First Flush strip', async ({ page }) => {
  await page.route('**/content/banner.json', (r) => r.fulfill({ json: { ...repoBanner, enabled: true, showFrom: '', showUntil: '' } }));
  await page.goto('/');
  const announcement = page.getByRole('region', { name: 'Announcement' });
  await expect(announcement).toBeVisible();
  const after = await page.evaluate(() => {
    const h1 = document.querySelector('h1')!;
    const a = document.querySelector('[aria-label="Announcement"]')!;
    return !!(h1.compareDocumentPosition(a) & Node.DOCUMENT_POSITION_FOLLOWING);
  });
  expect(after).toBe(true);
  await expect(page.getByRole('link', { name: 'Explore Trial Garden' })).toHaveAttribute('href', '/trial-gardens/');
});

test('database: the summary opens on the newest year and follows the year filter', async ({ page }) => {
  await page.goto('/trial-gardens/');
  await expect(page.getByLabel('Year')).toHaveValue(String(newest));
  const summary = page.getByRole('region', { name: `Trial summary, ${newest}` });
  const inYear = data.cultivars.filter((c) => c.year === newest);
  await expect(summary).toContainText(`${newest} trial`);
  await expect(summary.locator('dt').first()).toHaveText(String(inYear.length));
  await expect(summary.locator('dt').nth(1)).toHaveText(String(new Set(inYear.map((c) => c.genus)).size));

  await page.getByLabel('Year').selectOption('');
  const all = page.getByRole('region', { name: 'Trial summary, all years' });
  await expect(all.locator('dt').first()).toHaveText(String(data.cultivars.length));
  // "clear filters" goes back to the newest year
  await page.getByRole('button', { name: 'Clear filters' }).click();
  await expect(page.getByLabel('Year')).toHaveValue(String(newest));
});
