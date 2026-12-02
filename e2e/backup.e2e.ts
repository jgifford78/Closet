import { readFile } from 'node:fs/promises';
import { test, expect } from './fixtures';
import { expectGrid, gridItem, editor, openApp, tab } from './app';
import { PNG_1X1_BASE64, STANDARD, buildBackupFile, item, outfitKey, seedCloset, type SeedCloset } from './seed';

test('backup: exporting downloads a JSON file with the whole closet and clears the backup nudge', async ({ page }) => {
  // Headless Chromium may or may not expose the Web Share API depending on the OS. Turn it off so the
  // app always takes its plain file-download path (the share sheet cannot be driven from a test).
  await page.addInitScript(() => Object.defineProperty(navigator, 'canShare', { value: undefined, configurable: true }));
  const closet: SeedCloset = {
    ...STANDARD,
    outfits: [{ itemIds: ['item-white-tee', 'item-blue-jeans'] }],
    worn: [{ itemIds: ['item-white-tee'], daysAgo: 2 }],
  };
  await seedCloset(page, closet);
  await openApp(page);
  await expect(page.getByText('Time for a backup.')).toBeVisible();

  await tab(page, 'Backup').click();
  await expect(page.getByText('No backup yet on this phone.')).toBeVisible();
  const [download] = await Promise.all([
    page.waitForEvent('download'),
    page.getByRole('button', { name: 'Export backup', exact: true }).click(),
  ]);
  expect(download.suggestedFilename()).toMatch(/^closet-backup-\d{4}-\d{2}-\d{2}\.json$/);
  await expect(page.getByText('Backup created. Save it to Files or iCloud Drive.')).toBeVisible();
  await expect(page.getByText(/^Last backup:/)).toBeVisible();

  const json = JSON.parse(await readFile((await download.path())!, 'utf8'));
  expect(json.format).toBe('closet-backup');
  expect(json.version).toBe(1);
  expect(json.items.map((i: { name: string }) => i.name).sort()).toEqual(closet.items.map((i) => i.name).sort());
  const tee = json.items.find((i: { name: string }) => i.name === 'White Tee');
  expect(tee).toMatchObject({ category: 'top', colors: ['white'], formality: 'casual', photo: { type: 'image/png', data: PNG_1X1_BASE64 } });
  expect(json.outfits).toMatchObject([{ id: outfitKey(['item-white-tee', 'item-blue-jeans']), itemIds: ['item-white-tee', 'item-blue-jeans'] }]);
  expect(json.worn).toMatchObject([{ itemIds: ['item-white-tee'] }]);

  // A backup was just made, so the closet tab no longer nags.
  await tab(page, 'Closet').click();
  await expect(gridItem(page, 'White Tee')).toBeVisible();
  await expect(page.getByText('Time for a backup.')).toHaveCount(0);
});

test('backup: importing restores items, saved outfits and worn history into an empty closet, and re-importing adds nothing', async ({ page }) => {
  const backup: SeedCloset = {
    items: [
      item('White Tee', 'top', { colors: ['white'], formality: 'casual' }),
      item('Blue Jeans', 'bottom', { colors: ['blue'], formality: 'casual' }),
      item('White Sneakers', 'shoes', { colors: ['white'], formality: 'casual' }),
    ],
    outfits: [{ itemIds: ['item-white-tee', 'item-blue-jeans'] }],
    worn: [{ itemIds: ['item-white-tee'], daysAgo: 5 }],
  };
  const file = { name: 'closet-backup-test.json', mimeType: 'application/json', buffer: buildBackupFile(backup) };
  const importFile = async (f: { name: string; mimeType: string; buffer: Buffer }) => {
    const [chooser] = await Promise.all([
      page.waitForEvent('filechooser'),
      page.getByRole('button', { name: /Import backup/ }).click(),
    ]);
    await chooser.setFiles(f);
  };

  await openApp(page); // no seed: fresh, empty closet
  await expect(page.getByText('Nothing here yet.')).toBeVisible();

  await tab(page, 'Backup').click();
  await importFile(file);
  await expect(page.getByText('Restored 3 items, 1 saved outfit. Anything already here was kept.')).toBeVisible();

  await tab(page, 'Closet').click();
  await expectGrid(page, backup, ['White Sneakers', 'Blue Jeans', 'White Tee']);
  await gridItem(page, 'White Tee').click();
  await expect(editor(page).getByText('Last worn 5 days ago')).toBeVisible();
  await editor(page).getByRole('button', { name: 'Save', exact: true }).click();
  await tab(page, 'Outfits').click();
  await expect(page.getByRole('button', { name: 'Saved (1)', exact: true })).toBeVisible();

  // Same file again: everything already exists, so nothing is added.
  await tab(page, 'Backup').click();
  await importFile(file);
  await expect(page.getByText('Restored 0 items, 0 saved outfits. Anything already here was kept.')).toBeVisible();

  // A file that is not a Closet backup is rejected with a readable message and changes nothing.
  await importFile({ name: 'notes.json', mimeType: 'application/json', buffer: Buffer.from('{"hello":"world"}') });
  await expect(page.getByText('That file is not a Closet backup.')).toBeVisible();
  await tab(page, 'Closet').click();
  await expect(page.getByRole('listitem')).toHaveCount(3);
});
