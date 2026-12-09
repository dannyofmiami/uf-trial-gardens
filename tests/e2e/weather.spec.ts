import { readFileSync } from 'node:fs';
import { test, expect } from './fixtures';

const weather = JSON.parse(readFileSync('data/weather.json', 'utf8'));

test('the photo viewer shows that day\'s FAWN weather', async ({ page }) => {
  await page.goto('/trial-gardens/ageratum-monarch-magic/');
  const open = page.getByRole('button', { name: /View larger photo/ });
  const label = await open.getAttribute('aria-label');
  await open.click();

  // the hero shows the latest photo; find its date in the button's label, e.g. "May 6, 2026"
  const shown = new Date(label!.split(', ').slice(1).join(', ') + ' 12:00');
  const date = shown.toISOString().slice(0, 10);
  const day = weather.days[date];
  expect(day, `weather.json has ${date}`).toBeTruthy();

  const dialog = page.locator('dialog[open]');
  await expect(dialog).toContainText('Weather that day');
  await expect(dialog).toContainText(`${Math.round(day.highF)}°F`);
  await expect(dialog).toContainText(`${day.rainIn.toFixed(2)} in`);
  await expect(dialog).toContainText('Scores this round');
});

// A photo listed on a round's tab can come from another day's shoot (scripts/photo-dates.mjs):
// with no shoot on the round's day it stands in for the round, dated the day it was taken;
// otherwise it's its own photo-only day. Either way the weather is the day it was taken.
test('photos from another day\'s shoot show that day\'s weather', async ({ page }) => {
  const fmt = (iso: string) => new Date(iso + 'T12:00:00').toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  await page.goto('/trial-gardens/evolvulus-beach-bum-blue/');
  const dialog = page.locator('dialog[open]');

  // a photo-only day: listed in the history without scores
  const may19 = page.getByRole('button', { name: `View the photo from ${fmt('2026-05-19')} full screen (photo only, not scored)` });
  await expect(may19).toContainText('Photo only, not scored');
  await expect(page.getByRole('button', { name: `Select the ${fmt('2026-05-06')} round (no photo on file)` })).toBeVisible();
  await may19.click();
  await expect(dialog).toContainText(`${Math.round(weather.days['2026-05-19'].highF)}°F`);
  await expect(dialog).toContainText('Photo only: the plants weren’t scored on this day');
  await page.keyboard.press('Escape');
  await expect(dialog).toHaveCount(0);

  // the Feb 18 round's photo was taken Feb 23
  await page.getByRole('button', { name: `View the photo from the ${fmt('2026-02-18')} round full screen` }).click();
  await expect(dialog).toContainText(`${fmt('2026-02-23')} · for the ${fmt('2026-02-18')} round`);
  await expect(dialog).toContainText(`${Math.round(weather.days['2026-02-23'].highF)}°F`);
  await expect(dialog).toContainText(`Scores, ${fmt('2026-02-18')} round`);
});
