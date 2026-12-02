# Closet end-to-end tests (Playwright)

Real-browser tests for the non-ML flows: grid, editing, search/filters, outfit rules, saved outfits,
worn log, export and import.

## Run

```
npm install
npx playwright install chromium     # once
npm run test:e2e
```

`npm run test:e2e` builds the app, serves the production bundle with `vite preview` on port 4173
(`--strictPort`, so a busy port fails loudly) and runs the tests against
`http://localhost:4173/Closet/`. If you build with a different `BASE_PATH`, export the same value
when running the tests.

Failures keep a trace and screenshot under `test-results/` (`npx playwright show-trace <trace.zip>`).

## How it works

- One worker, a fresh browser context per test, so every test starts with an empty IndexedDB.
- `e2e/seed.ts` writes seed data straight into IndexedDB (same schema as `src/db.ts`) before the app
  boots. Photos are a 1x1 PNG. The import test builds a real backup file instead.
- `e2e/fixtures.ts` aborts every request that is not to the local server and fails the test if one
  was attempted. It also fails on uncaught page errors.
- Outfit tests seed `Math.random` so a draw is reproducible; the assertions are rules that must hold
  for any draw (one top, no casual + formal, jackets by season, no clashing colours).
- Test files are named `*.e2e.ts` so `npm test` (vitest) never picks them up.

## Deliberately not covered

- Camera / photo picker, cropping, "Add item" pipeline: needs a camera or real image decoding.
- Background removal (`@imgly/background-removal`) and the CLIP classifier (`@huggingface/transformers`):
  they download models at runtime; the suite blocks all non-local network on purpose.
- Auto-name (uses the classifier), item deletion, the iOS share-sheet export path (export is tested
  through the plain file-download path), PWA install / service worker, and dark mode (it follows the
  OS via CSS `prefers-color-scheme`; there is no toggle to test).
