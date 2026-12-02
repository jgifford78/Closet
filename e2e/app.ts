import { expect, type Locator, type Page } from '@playwright/test';
import type { SeedCloset } from './seed';

/** Open the app (relative URL so the /Closet/ base path from baseURL is honoured) and wait for it to mount. */
export async function openApp(page: Page): Promise<void> {
  await page.goto('./');
  await expect(page.getByRole('heading', { name: 'Closet', level: 1 })).toBeVisible();
}

/** Top-level tab button: Closet | Outfits | Backup. */
export const tab = (page: Page, name: 'Closet' | 'Outfits' | 'Backup'): Locator =>
  page.getByRole('button', { name, exact: true });

/** The bottom sheet (item editor). The app gives it no role or test id, so this is a class selector. */
export const editor = (page: Page): Locator => page.locator('.sheet');

/** A tile in the closet grid, found by its exact visible name. */
export const gridItem = (page: Page, name: string): Locator =>
  page.getByRole('listitem').filter({ has: page.getByText(name, { exact: true }) });

/**
 * Assert the closet grid shows exactly these items, in this order (the app lists newest first).
 * Untagged items render an extra "Untagged" badge before their name.
 */
export async function expectGrid(page: Page, closet: SeedCloset, names: string[]): Promise<void> {
  const texts = names.map((n) => {
    const seeded = closet.items.find((i) => i.name === n);
    return seeded && seeded.category === null ? `Untagged${n}` : n;
  });
  await expect(page.getByRole('listitem')).toHaveText(texts);
}

/** Each outfit card currently on screen, as the list of its item names. Read in one DOM snapshot. */
export const readOutfits = (page: Page): Promise<string[][]> =>
  page.getByRole('article').evaluateAll((cards) => cards.map((c) => [...c.querySelectorAll('li')].map((li) => li.textContent ?? '')));

/** Read the outfits as drawn now, then after each of `shuffles` presses of Shuffle. */
export async function collectOutfits(page: Page, shuffles: number): Promise<string[][]> {
  const seen: string[][] = [...(await readOutfits(page))];
  for (let n = 0; n < shuffles; n++) {
    await page.getByRole('button', { name: 'Shuffle', exact: true }).click();
    seen.push(...(await readOutfits(page)));
  }
  return seen;
}
