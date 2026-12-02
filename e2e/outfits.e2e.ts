import { test, expect, seedMathRandom } from './fixtures';
import { collectOutfits, editor, gridItem, openApp, tab } from './app';
import { STANDARD, item, namesIn, seedCloset, type SeedCloset } from './seed';

const SHUFFLES = 8;
const categoryOf = new Map(STANDARD.items.map((i) => [i.name, i.category]));
const formalityOf = new Map(STANDARD.items.map((i) => [i.name, i.formality]));
const outerwear = namesIn(STANDARD, 'outerwear');

const chip = (page: import('@playwright/test').Page, name: string) => page.getByRole('button', { name, exact: true });
const count = (outfit: string[], category: string) => outfit.filter((n) => categoryOf.get(n) === category).length;

async function openOutfits(page: import('@playwright/test').Page, closet: SeedCloset = STANDARD) {
  await seedMathRandom(page, 7);
  await seedCloset(page, closet);
  await openApp(page);
  await tab(page, 'Outfits').click();
  await expect(page.getByRole('article').first()).toBeVisible();
}

test('outfits: generator never pairs two tops, and a dress never comes with a top or bottom', async ({ page }) => {
  await openOutfits(page);
  const outfits = await collectOutfits(page, SHUFFLES);
  expect(outfits.length, 'no outfits were generated at all').toBeGreaterThan(0);

  for (const o of outfits) {
    const where = `in outfit [${o.join(', ')}]`;
    expect(count(o, 'top'), `more than one top ${where}`).toBeLessThanOrEqual(1);
    expect(count(o, 'bottom'), `more than one bottom ${where}`).toBeLessThanOrEqual(1);
    expect(count(o, 'dress'), `more than one dress ${where}`).toBeLessThanOrEqual(1);
    expect(count(o, 'shoes'), `more than one pair of shoes ${where}`).toBeLessThanOrEqual(1);
    expect(count(o, 'outerwear'), `more than one jacket ${where}`).toBeLessThanOrEqual(1);
    if (count(o, 'dress') === 1) {
      expect(count(o, 'top') + count(o, 'bottom'), `dress combined with a top or bottom ${where}`).toBe(0);
    } else {
      expect(count(o, 'top'), `no top ${where}`).toBe(1);
      expect(count(o, 'bottom'), `no bottom ${where}`).toBe(1);
    }
    expect(o, `the untagged item was used ${where}`).not.toContain('New item');
    // A tie needs a top (not a dress).
    if (o.includes('Black Silk Tie')) expect(count(o, 'top'), `tie without a top ${where}`).toBe(1);
  }
  await expect(page.getByText('1 item is untagged and skipped.')).toBeVisible();
});

test('outfits: casual and formal pieces are never mixed, and the Occasion filter is exact', async ({ page }) => {
  await openOutfits(page);

  // Occasion "any": the hard rule is no casual + formal in one outfit; a tie never goes with casual.
  for (const o of await collectOutfits(page, SHUFFLES)) {
    const f = o.map((n) => formalityOf.get(n));
    expect(f.includes('casual') && f.includes('formal'), `casual and formal mixed in [${o.join(', ')}]`).toBe(false);
    if (o.includes('Black Silk Tie')) expect(f.includes('casual'), `tie with a casual piece in [${o.join(', ')}]`).toBe(false);
  }

  // Occasion "formal": only formal (or formality-less) pieces; the formal shirt and trousers must be there.
  await chip(page, 'formal').click();
  const formal = await collectOutfits(page, SHUFFLES);
  expect(formal.length, 'no formal outfits were generated').toBeGreaterThan(0);
  for (const o of formal) {
    for (const n of o) expect(['formal', null], `"${n}" is not formal but is in [${o.join(', ')}]`).toContain(formalityOf.get(n));
    expect(o, 'formal outfit without the only formal top').toContain('Black Dress Shirt');
    expect(o, 'formal outfit without the only formal bottom').toContain('Black Trousers');
  }

  // Occasion "casual": no formal or smart pieces at all.
  await chip(page, 'casual').click();
  const casual = await collectOutfits(page, SHUFFLES);
  expect(casual.length, 'no casual outfits were generated').toBeGreaterThan(0);
  for (const o of casual)
    for (const n of o) expect(['casual', null], `"${n}" is not casual but is in [${o.join(', ')}]`).toContain(formalityOf.get(n));
});

test('outfits: season filter drops out-of-season pieces; winter always adds a jacket, summer never does', async ({ page }) => {
  await openOutfits(page);

  await chip(page, 'winter').click();
  const winter = await collectOutfits(page, SHUFFLES);
  expect(winter.length, 'no winter outfits were generated').toBeGreaterThan(0);
  for (const o of winter) {
    expect(o, `summer-only dress in a winter outfit [${o.join(', ')}]`).not.toContain('Summer Dress');
    expect(o.some((n) => outerwear.includes(n)), `winter outfit without a jacket [${o.join(', ')}]`).toBe(true);
  }

  await chip(page, 'summer').click();
  const summer = await collectOutfits(page, SHUFFLES);
  expect(summer.length, 'no summer outfits were generated').toBeGreaterThan(0);
  for (const o of summer) {
    expect(o, `fall/winter sweater in a summer outfit [${o.join(', ')}]`).not.toContain('Gray Sweater');
    expect(o.some((n) => outerwear.includes(n)), `jacket in a summer outfit [${o.join(', ')}]`).toBe(false);
  }
});

test('outfits: clashing colours are never paired (red top is never worn with green pants)', async ({ page }) => {
  const clash: SeedCloset = {
    items: [
      item('Red Top', 'top', { colors: ['red'] }),
      item('Green Pants', 'bottom', { colors: ['green'] }),
      item('Black Pants', 'bottom', { colors: ['black'] }),
    ],
  };
  await openOutfits(page, clash);

  const outfits = await collectOutfits(page, SHUFFLES);
  expect(outfits.length, 'no outfits were generated').toBeGreaterThan(0);
  for (const o of outfits) {
    expect(o, `clashing red + green in [${o.join(', ')}]`).not.toContain('Green Pants');
    expect(o).toEqual(expect.arrayContaining(['Red Top', 'Black Pants']));
  }
});

test('outfits: build-around keeps the chosen item in every outfit and only offers tagged items', async ({ page }) => {
  await openOutfits(page);

  await page.getByRole('button', { name: /Build around an item/ }).click();
  const picker = editor(page); // the picker reuses the same bottom-sheet container
  // 13 of the 14 seeded items have a category; the untagged one is not offered.
  await expect(picker.getByRole('listitem')).toHaveCount(STANDARD.items.length - 1);
  await expect(picker.getByText('New item')).toHaveCount(0);
  await picker.getByRole('listitem').filter({ has: page.getByText('Blue Jeans', { exact: true }) }).click();

  await expect(chip(page, 'Around: Blue Jeans ×')).toBeVisible();
  const outfits = await collectOutfits(page, SHUFFLES);
  expect(outfits.length, 'no outfits were generated around Blue Jeans').toBeGreaterThan(0);
  for (const o of outfits) {
    expect(o, `anchor missing from [${o.join(', ')}]`).toContain('Blue Jeans');
    expect(count(o, 'bottom'), `a second bottom next to the anchor in [${o.join(', ')}]`).toBe(1);
  }

  // Clicking the chip releases the anchor.
  await chip(page, 'Around: Blue Jeans ×').click();
  await expect(page.getByRole('button', { name: /Build around an item/ })).toBeVisible();
});

// --- A two-item closet has exactly one possible outfit, which makes save / wear flows deterministic ---

const PAIR: SeedCloset = {
  items: [
    item('White Tee', 'top', { colors: ['white'], formality: 'casual' }),
    item('Blue Jeans', 'bottom', { colors: ['blue'], formality: 'casual' }),
  ],
};

test('outfits: a saved outfit can be found under Saved, survives a reload and can be unsaved', async ({ page }) => {
  await openOutfits(page, PAIR);
  await expect(page.getByRole('article')).toHaveCount(1);
  await expect(chip(page, 'Saved (0)')).toBeVisible();

  await chip(page, '♡ Save').click();
  await expect(chip(page, '♥ Saved')).toBeVisible();
  await expect(chip(page, 'Saved (1)')).toBeVisible();

  await chip(page, 'Saved (1)').click();
  const saved = page.getByRole('article');
  await expect(saved).toHaveCount(1);
  await expect(saved.getByRole('listitem')).toHaveText(['White Tee', 'Blue Jeans']);

  // Persisted in IndexedDB, not just in React state.
  await page.reload();
  await tab(page, 'Outfits').click();
  await expect(chip(page, 'Saved (1)')).toBeVisible();
  await chip(page, 'Saved (1)').click();
  await expect(page.getByRole('article').getByRole('listitem')).toHaveText(['White Tee', 'Blue Jeans']);

  // Unsave from the Saved view.
  await chip(page, '♥ Saved').click();
  await expect(page.getByText('No saved outfits yet.')).toBeVisible();
  await expect(chip(page, 'Saved (0)')).toBeVisible();
});

test('outfits: "I wore this" logs the outfit and the item editor then shows when each piece was last worn', async ({ page }) => {
  const worn: SeedCloset = { ...PAIR, worn: [{ itemIds: ['item-blue-jeans'], daysAgo: 5 }] };
  await openOutfits(page, worn);

  // Before: seeded history shows on the jeans only.
  await tab(page, 'Closet').click();
  await gridItem(page, 'Blue Jeans').click();
  await expect(editor(page).getByText('Last worn 5 days ago')).toBeVisible();
  await editor(page).getByRole('button', { name: 'Save', exact: true }).click();
  await gridItem(page, 'White Tee').click();
  await expect(editor(page).getByText('Not worn yet')).toBeVisible();
  await editor(page).getByRole('button', { name: 'Save', exact: true }).click();
  await expect(editor(page)).toBeHidden();

  // Wear the one possible outfit.
  await tab(page, 'Outfits').click();
  await page.getByRole('button', { name: 'I wore this', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Logged ✓', exact: true })).toBeDisabled();

  // After: both pieces were worn today (the newer entry wins for the jeans).
  await tab(page, 'Closet').click();
  for (const name of ['White Tee', 'Blue Jeans']) {
    await gridItem(page, name).click();
    await expect(editor(page).getByText('Last worn today')).toBeVisible();
    await editor(page).getByRole('button', { name: 'Save', exact: true }).click();
    await expect(editor(page)).toBeHidden();
  }
});
