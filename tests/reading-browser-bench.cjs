// Usage: node tests/reading-browser-bench.cjs <chrome.exe> <baseline checkout> <candidate checkout>
// Optional dev dependency: playwright-core. Only checked-out static files are served;
// extension storage and tab metadata are synthetic. No personal profile is opened.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const path = require('node:path');
const { chromium } = require('playwright-core');
const [executablePath, before, after] = process.argv.slice(2);
if (!after) throw Error('Expected Chrome path and two checkouts');
const origin = 'http://lateron.test', n = 5000;
function fixture({ origin, n }) {
  const rows = Array.from({ length: n }, (_, i) => ({ id: `i${i}`, projectId: 'p', url: `https://example.test/${i}`,
    title: `Paper ${i}`, description: '', source: 'example.test', status: 'unread', savedAt: n - i }));
  const data = { laterOnItems: rows, laterOnProjects: [{ id: 'p', name: 'Papers' }], laterOnOrder: { p: rows.map(r => r.id).reverse() },
    laterOnFilter: 'all', laterOnFilterChosen: true, laterOnOnboardingSeen: true, laterOnSettings: { defaultSort: 'custom', language: 'en' } };
  const local = { async get(keys) { return Object.fromEntries((Array.isArray(keys) ? keys : [keys]).filter(k => k in data).map(k => [k, data[k]])); },
    async set(patch) { Object.assign(data, patch); } };
  const event = { addListener() {}, removeListener() {} };
  Object.assign(window.chrome ||= {}, { storage: { local, onChanged: event }, runtime: { id: 'fixture', getURL: p => `${origin}/${p}`, onMessage: event, sendMessage: async () => ({ ok: false }) },
    tabs: { query: async () => [], getCurrent: async () => ({ id: 1, windowId: 1 }) }, windows: { getCurrent: async () => ({ id: 1 }) } });
  // Observe the input timestamp and the next animation frame after the first
  // batch was attached. This is not a compositor or disk-startup measurement.
  document.addEventListener('click', event => {
    if (!event.target.closest('.board-card[data-project="p"]')) return;
    const start = performance.now(), grid = document.querySelector('#cardGrid');
    const observer = new MutationObserver(() => {
      if (grid.querySelectorAll('.card').length < 48) return;
      observer.disconnect(); requestAnimationFrame(() => {
        window.benchResult = { ms: performance.now() - start, ids: [...grid.querySelectorAll('.card')].slice(0, 48).map(el => el.dataset.id) };
      });
    });
    observer.observe(grid, { childList: true });
  }, true);
}
async function sample(browser, root) {
  const context = await browser.newContext({ viewport: { width: 1100, height: 800 }, serviceWorkers: 'block' });
  try {
    await context.addInitScript(fixture, { origin, n });
    await context.route('**/*', async route => {
      const url = new URL(route.request().url());
      if (url.origin !== origin || !/^\/[a-z0-9_-]+\.(?:js|html|css|png)$/.test(url.pathname)) return route.abort();
      const file = path.join(root, url.pathname.slice(1));
      await fs.access(file); await route.fulfill({ path: file });
    });
    const page = await context.newPage(), errors = [];
    page.on('pageerror', error => errors.push(String(error)));
    await page.goto(`${origin}/library.html`);
    const card = page.locator('.board-card[data-project="p"]');
    try { await card.click({ timeout: 10000 }); await page.waitForFunction(() => window.benchResult, undefined, { timeout: 10000 }); }
    catch (err) { throw Error(`${err.message}; page errors: ${errors.join('; ')}`); }
    const result = await page.evaluate(() => window.benchResult);
    assert.deepEqual(result.ids, Array.from({ length: 48 }, (_, i) => `i${n - 1 - i}`));
    assert.deepEqual(errors, []);
    return +result.ms.toFixed(2);
  } finally { await context.close(); }
}
(async () => {
  const browser = await chromium.launch({ executablePath, headless: true, chromiumSandbox: true });
  try {
    const out = { chrome: browser.version(), rows: n, before: [], after: [] };
    for (let i = 0; i < 6; i++) for (const name of i % 2 ? ['after','before'] : ['before','after']) {
      const ms = await sample(browser, name === 'before' ? before : after);
      if (i) out[name].push(ms); // one warm-up per checkout
    }
    console.log(JSON.stringify(out));
  } finally { await browser.close(); }
})().catch(error => { console.error(error); process.exitCode = 1; });
