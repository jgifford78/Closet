import { test, expect } from './fixtures';
import { editor, expectGrid, gridItem, openApp } from './app';
import { STANDARD, seedCloset } from './seed';

test('closet: grid shows every seeded item newest first and flags the untagged one', async ({ page }) => {
  await seedCloset(page, STANDARD);
  await openApp(page);

  await expectGrid(page, STANDARD, [
    'New item', 'Silver Watch', 'Black Silk Tie', 'Rain Shell', 'Gray Wool Coat', 'Black Oxfords', 'White Sneakers',
    'Summer Dress', 'Black Trousers', 'Khaki Chinos', 'Blue Jeans', 'Black Dress Shirt', 'Gray Sweater', 'White Tee',
  ]);
  await expect(page.getByText('Untagged', { exact: true })).toHaveCount(1);
  await expect(gridItem(page, 'New item').getByText('Untagged', { exact: true })).toBeVisible();

  // The seeded PNG really decoded and rendered.
  await expect(gridItem(page, 'White Tee').getByRole('img', { name: 'White Tee' })).toHaveJSProperty('naturalWidth', 1);

  // 14 items and no backup ever made: the app nudges the user to back up.
  await expect(page.getByText('Time for a backup.')).toBeVisible();
});

test('closet: editing an untagged item sets category and colours, renames it, and persists', async ({ page }) => {
  await seedCloset(page, STANDARD);
  await openApp(page);

  await gridItem(page, 'New item').click();
  const sheet = editor(page);
  const name = sheet.getByLabel('Name');
  await expect(name).toHaveValue('New item');

  // While the name is generated it follows category and colour edits.
  await sheet.getByRole('button', { name: 'top', exact: true }).click();
  await expect(name).toHaveValue('Top');
  await sheet.getByRole('button', { name: 'red', exact: true }).click();
  await expect(name).toHaveValue('Red Top');
  await sheet.getByRole('button', { name: 'summer', exact: true }).click();
  await sheet.getByRole('button', { name: 'casual', exact: true }).click();
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();

  await expect(sheet).toBeHidden();
  await expect(gridItem(page, 'Red Top')).toBeVisible();
  await expect(gridItem(page, 'New item')).toHaveCount(0);
  await expect(page.getByText('Untagged', { exact: true })).toHaveCount(0);
  await expect(gridItem(page, 'Red Top').getByTitle('red')).toBeVisible();

  // It is now filterable as a top.
  await page.getByRole('button', { name: 'top', exact: true }).click();
  await expect(gridItem(page, 'Red Top')).toBeVisible();
  await expect(gridItem(page, 'Blue Jeans')).toHaveCount(0);

  // Survives a reload (IndexedDB), and a typed name stops following colour edits.
  await page.reload();
  await expect(gridItem(page, 'Red Top')).toBeVisible();
  await gridItem(page, 'Red Top').click();
  await expect(sheet.getByLabel('Name')).toHaveValue('Red Top');
  await sheet.getByLabel('Name').fill('Favourite Tee');
  await sheet.getByRole('button', { name: 'blue', exact: true }).click();
  await expect(sheet.getByLabel('Name')).toHaveValue('Favourite Tee');
  await sheet.getByRole('button', { name: 'Save', exact: true }).click();

  await expect(gridItem(page, 'Favourite Tee').getByTitle('red')).toBeVisible();
  await expect(gridItem(page, 'Favourite Tee').getByTitle('blue')).toBeVisible();
});

test('closet: search, category and colour filters narrow the grid together', async ({ page }) => {
  await seedCloset(page, STANDARD);
  await openApp(page);
  const search = page.getByPlaceholder('Search by name');
  const chip = (name: string) => page.getByRole('button', { name, exact: true });

  // Search is case-insensitive and matches anywhere in the name.
  await search.fill('JEANS');
  await expectGrid(page, STANDARD, ['Blue Jeans']);

  await search.fill('black');
  await expectGrid(page, STANDARD, ['Black Silk Tie', 'Black Oxfords', 'Black Trousers', 'Black Dress Shirt']);

  // Category narrows the search further.
  await chip('bottom').click();
  await expectGrid(page, STANDARD, ['Black Trousers']);

  // Clear the search: all bottoms; then the untagged bucket.
  await search.fill('');
  await expectGrid(page, STANDARD, ['Black Trousers', 'Khaki Chinos', 'Blue Jeans']);
  await chip('untagged').click();
  await expectGrid(page, STANDARD, ['New item']);

  // Colour filter across all categories, then combined with a category, then toggled off.
  await chip('all').click();
  await chip('gray').click();
  await expectGrid(page, STANDARD, ['Silver Watch', 'Rain Shell', 'Gray Wool Coat', 'Gray Sweater']);
  await chip('top').click();
  await expectGrid(page, STANDARD, ['Gray Sweater']);
  await chip('gray').click();
  await expectGrid(page, STANDARD, ['Black Dress Shirt', 'Gray Sweater', 'White Tee']);

  // Nothing matches: the empty state replaces the grid.
  await search.fill('zzz');
  await expect(page.getByRole('listitem')).toHaveCount(0);
  await expect(page.getByText('Nothing here yet.')).toBeVisible();
});
