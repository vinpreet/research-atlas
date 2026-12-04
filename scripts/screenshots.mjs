// Captures the README screenshots against the live OpenAlex API.
// Usage: npm run build && npm run preview   (in one terminal), then:
//   npm i --no-save playwright && npx playwright install chromium && node scripts/screenshots.mjs
// Optional: BASE_URL=..., CHROMIUM_PATH=/path/to/chrome,
//   CACHE_DIR=/path/to/profile (keep the browser profile, and so the app's IndexedDB response
//   cache, between runs). Every shot reuses one on-disk profile, so repeated views hit the
//   app's cache instead of spending the daily OpenAlex budget again.
import { chromium } from 'playwright';
import { mkdirSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const DOCS = join(ROOT, 'docs');
const BASE = process.env.BASE_URL ?? 'http://localhost:4173/research-atlas/';
const PROFILE = process.env.CACHE_DIR ?? mkdtempSync(join(tmpdir(), 'ra-shots-'));
mkdirSync(DOCS, { recursive: true });
mkdirSync(PROFILE, { recursive: true });

const errors = [];

async function open(path, opts = {}) {
  const ctx = await chromium.launchPersistentContext(PROFILE, {
    ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : {}),
    viewport: opts.viewport ?? { width: 1360, height: 900 },
    deviceScaleFactor: opts.dpr ?? 1.5,
    colorScheme: opts.scheme ?? 'light',
  });
  const page = ctx.pages()[0] ?? (await ctx.newPage());
  page.on('console', (m) => m.type() === 'error' && errors.push(m.text()));
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(BASE + path);
  await page.waitForSelector(path ? '.heatmap' : '.preset', { timeout: 90_000 });
  await page.waitForTimeout(800);
  return { ctx, page };
}
const done = (ctx) => ctx.close();
const section = (page, id) => page.locator(`section[aria-labelledby=${id}]`);

let { ctx, page } = await open('');
await page.screenshot({ path: join(DOCS, 'landing.png') });
await done(ctx);

({ ctx, page } = await open('', { viewport: { width: 1200, height: 630 }, dpr: 1 }));
await page.screenshot({ path: join(ROOT, 'public', 'og.png') });
await done(ctx);

({ ctx, page } = await open('?inst=I63966007&kw=robotics&kw=soft+materials'));
await page.screenshot({ path: join(DOCS, 'results-mit.png') });
await section(page, 'heatmap-title').screenshot({ path: join(DOCS, 'heatmap-mit.png') });
await done(ctx);

({ ctx, page } = await open('?inst=I98358874&kw=biomimicry&kw=water+reuse&kw=machine+learning'));
await page.getByRole('button', { name: 'Relative' }).click();
await page.waitForTimeout(400);
await section(page, 'trend-title').screenshot({ path: join(DOCS, 'trends-delft.png') });
await section(page, 'breakdown-title').screenshot({ path: join(DOCS, 'breakdown-delft.png') });
await done(ctx);

({ ctx, page } = await open('?inst=I185261750&kw=climate&kw=hydrology', { scheme: 'dark' }));
await page.screenshot({ path: join(DOCS, 'results-toronto-dark.png') });
await page.locator('.cell-btn').nth(1).click();
await page.waitForTimeout(2500);
await section(page, 'pubs-title').screenshot({ path: join(DOCS, 'publications-toronto-dark.png') });
await done(ctx);

({ ctx, page } = await open('?inst=I63966007&kw=robotics&kw=soft+materials', {
  viewport: { width: 360, height: 760 },
  dpr: 2,
}));
await page.evaluate(() => {
  const el = document.querySelector('section[aria-labelledby=heatmap-title]');
  window.scrollTo(0, el.getBoundingClientRect().top + window.scrollY - 64);
});
await page.waitForTimeout(400);
await page.screenshot({ path: join(DOCS, 'mobile-heatmap.png') });
await done(ctx);

if (errors.length) {
  console.error('Console errors:\n' + errors.join('\n'));
  process.exit(1);
}
console.log('Screenshots written to docs/ with no console errors.');
