import type { Page } from '@playwright/test';

/**
 * Seed data for the suite. Mirrors the IndexedDB schema in src/db.ts (DB "closet" v2:
 * stores items / outfits / worn). Photos are a 1x1 PNG so no real images are needed.
 */

export const PNG_1X1_BASE64 =
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';

export type Category = 'top' | 'bottom' | 'dress' | 'outerwear' | 'shoes' | 'accessory';
export type Season = 'spring' | 'summer' | 'fall' | 'winter';
export type Formality = 'casual' | 'smart' | 'formal';

export interface SeedItem {
  id: string;
  name: string;
  category: Category | null;
  accessoryType: 'hat' | 'belt' | 'bag' | 'scarf' | 'sunglasses' | 'watch' | 'jewelry' | 'tie' | null;
  colors: string[];
  seasons: Season[];
  formality: Formality | null;
}
export interface SeedOutfit { itemIds: string[] }
export interface SeedWorn { itemIds: string[]; daysAgo: number }

export interface SeedCloset {
  /** Oldest first. createdAt is assigned from the position, so the grid (newest first) is deterministic. */
  items: SeedItem[];
  outfits?: SeedOutfit[];
  worn?: SeedWorn[];
}

const BASE_CREATED_AT = 1_700_000_000_000;

export function item(
  name: string,
  category: Category | null,
  extra: Partial<Omit<SeedItem, 'name' | 'category' | 'id'>> = {},
): SeedItem {
  return {
    id: `item-${name.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`,
    name,
    category,
    accessoryType: null,
    colors: [],
    seasons: [],
    formality: null,
    ...extra,
  };
}

/** Same key the app uses for saved outfits (sorted item ids joined with "|"). */
export const outfitKey = (ids: string[]) => [...ids].sort().join('|');

/** Names of the seeded items belonging to a category, for rule assertions on outfit cards. */
export const namesIn = (closet: SeedCloset, category: Category) =>
  closet.items.filter((i) => i.category === category).map((i) => i.name);

// --- A rich closet for the outfit-rule and grid tests -------------------------------------------

export const STANDARD: SeedCloset = {
  items: [
    item('White Tee', 'top', { colors: ['white'], formality: 'casual' }),
    item('Gray Sweater', 'top', { colors: ['gray'], formality: 'casual', seasons: ['fall', 'winter'] }),
    item('Black Dress Shirt', 'top', { colors: ['black'], formality: 'formal' }),
    item('Blue Jeans', 'bottom', { colors: ['blue'], formality: 'casual' }),
    item('Khaki Chinos', 'bottom', { colors: ['beige'], formality: 'smart' }),
    item('Black Trousers', 'bottom', { colors: ['black'], formality: 'formal' }),
    item('Summer Dress', 'dress', { colors: ['yellow'], formality: 'casual', seasons: ['summer'] }),
    item('White Sneakers', 'shoes', { colors: ['white'], formality: 'casual' }),
    item('Black Oxfords', 'shoes', { colors: ['black'], formality: 'formal' }),
    item('Gray Wool Coat', 'outerwear', { colors: ['gray'], formality: 'smart', seasons: ['fall', 'winter'] }),
    // No seasons, so the season filter keeps it in every season; only the generator's own
    // "no jacket in summer" rule can keep it out of a summer outfit.
    item('Rain Shell', 'outerwear', { colors: ['gray'], formality: 'casual' }),
    item('Black Silk Tie', 'accessory', { accessoryType: 'tie', colors: ['black'], formality: 'formal' }),
    item('Silver Watch', 'accessory', { accessoryType: 'watch', colors: ['gray'] }),
    // Untagged, as the app stores a freshly added photo it could not classify.
    item('New item', null),
  ],
};

// --- Writing the seed into IndexedDB -------------------------------------------------------------

/**
 * Writes the closet straight into the app's IndexedDB, then leaves the page on a static same-origin
 * file. Call it BEFORE the first page.goto('./') so the app boots with the data already present
 * (the app reads IndexedDB once on mount, so seeding after boot would race with it).
 *
 * Every test gets a fresh browser context, so there is never anything to clean up.
 */
export async function seedCloset(page: Page, closet: SeedCloset): Promise<void> {
  const now = Date.now();
  const payload = {
    png: PNG_1X1_BASE64,
    items: closet.items.map((i, n) => ({
      ...i,
      createdAt: BASE_CREATED_AT + n * 1000,
      backgroundRemoved: false,
      autoNamed: i.name === 'New item',
      photoRev: 0,
    })),
    outfits: (closet.outfits ?? []).map((o, n) => ({
      id: outfitKey(o.itemIds),
      itemIds: o.itemIds,
      createdAt: BASE_CREATED_AT + n * 1000,
    })),
    worn: (closet.worn ?? []).map((w, n) => ({
      id: `worn-${n}`,
      // Half a day past the boundary so "N days ago" cannot tick over during a run.
      at: now - (w.daysAgo + 0.5) * 86_400_000,
      itemIds: w.itemIds,
    })),
  };

  // A static file from the same origin: the app's JS does not run, so nothing opens the DB yet.
  await page.goto('icon.svg');
  await page.evaluate(async (p) => {
    const bin = atob(p.png);
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open('closet', 2);
      req.onupgradeneeded = () => {
        const d = req.result;
        d.createObjectStore('items', { keyPath: 'id' }).createIndex('by-created', 'createdAt');
        d.createObjectStore('outfits', { keyPath: 'id' });
        d.createObjectStore('worn', { keyPath: 'id' });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
    const tx = db.transaction(['items', 'outfits', 'worn'], 'readwrite');
    for (const i of p.items) tx.objectStore('items').put({ ...i, photo: new Blob([bytes], { type: 'image/png' }) });
    for (const o of p.outfits) tx.objectStore('outfits').put(o);
    for (const w of p.worn) tx.objectStore('worn').put(w);
    await new Promise<void>((resolve, reject) => {
      tx.oncomplete = () => resolve();
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
    db.close();
  }, payload);
}

// --- A backup file, in the exact format src/backup.ts writes and reads ----------------------------

export function buildBackupFile(closet: SeedCloset): Buffer {
  const now = Date.now();
  const file = {
    format: 'closet-backup',
    version: 1,
    exportedAt: new Date(now).toISOString(),
    items: closet.items.map((i, n) => ({
      ...i,
      createdAt: BASE_CREATED_AT + n * 1000,
      backgroundRemoved: false,
      autoNamed: i.name === 'New item',
      photoRev: 0,
      photo: { type: 'image/png', data: PNG_1X1_BASE64 },
    })),
    outfits: (closet.outfits ?? []).map((o, n) => ({
      id: outfitKey(o.itemIds),
      itemIds: o.itemIds,
      createdAt: BASE_CREATED_AT + n * 1000,
    })),
    worn: (closet.worn ?? []).map((w, n) => ({
      id: `worn-${n}`,
      at: now - (w.daysAgo + 0.5) * 86_400_000,
      itemIds: w.itemIds,
    })),
  };
  return Buffer.from(JSON.stringify(file));
}
