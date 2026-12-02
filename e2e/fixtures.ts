import { test as base, expect, type Page } from '@playwright/test';

/**
 * Shared test fixture. Two guards run automatically around every test:
 *  1. Network lockdown: any request that is not to the local preview server is aborted, so model
 *     downloads or CDN calls can never happen or slow a test. A blocked request also FAILS the
 *     test afterwards, with the URL, because it means the app tried to leave localhost.
 *  2. Uncaught page errors fail the test (a React crash would otherwise show up as a confusing
 *     locator timeout).
 */
export const test = base.extend<{ guards: void }>({
  guards: [
    async ({ page, baseURL }, use) => {
      const localOrigin = new URL(baseURL!).origin;
      const blocked: string[] = [];
      const pageErrors: string[] = [];

      await page.context().route('**/*', (route) => {
        const url = route.request().url();
        if (new URL(url).origin === localOrigin) return route.continue();
        blocked.push(`${route.request().method()} ${url}`);
        return route.abort('blockedbyclient');
      });
      page.on('pageerror', (err) => pageErrors.push(err.message));

      await use();

      expect(blocked, 'the app tried to reach a non-localhost URL').toEqual([]);
      expect(pageErrors, 'uncaught error in the page').toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

/**
 * Deterministic Math.random (mulberry32). The outfit generator uses Math.random, so seeding it makes
 * a given test draw the same outfits on every run. The assertions are rule invariants that must hold
 * for ANY draw; the fixed seed only makes a failure reproducible.
 */
export async function seedMathRandom(page: Page, seed = 1): Promise<void> {
  await page.addInitScript((s) => {
    let a = s;
    Math.random = () => {
      a = (a + 0x6d2b79f5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }, seed);
}
