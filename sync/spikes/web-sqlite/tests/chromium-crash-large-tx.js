// A transaction that is large enough to write into the database file before COMMIT, interrupted by closing the tab or
// killing the browser. Small transactions never leave the page cache (16 MB), so they cannot show a broken rollback.
const { context, tab, call, PROFILES } = require('./lib');
const { chromium } = require('playwright');
const { execSync } = require('child_process');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const sizes = page => page.evaluate(async () => {
  const out = [];
  async function walk(dir) { for await (const [, h] of dir.entries()) { if (h.kind === 'directory') await walk(h); else { const f = await h.getFile(); if (f.size > 4096) out.push(f.size - 4096); } } }
  await walk(await navigator.storage.getDirectory());
  return out.sort((a, b) => b - a).join('+');
});
const state = async p => `uncommitted rows=${await call(p, 'query', 'SELECT (SELECT COUNT(*) FROM rubric NOT INDEXED) + (SELECT COUNT(*) FROM descriptor NOT INDEXED)')} ` +
  `scales=${await call(p, 'scales', '')} integrity=${(await call(p, 'query', 'PRAGMA integrity_check')).split('\n')[0]}`;
async function begin(ctx) {
  const page = await tab(ctx, 'Single');
  await call(page, 'upsert', 'userdata');
  await page.evaluate(() => { globalThis.pending = globalThis.spike('bulk', '20000').then(String, e => 'ERR ' + e); });
  return page;
}
(async () => {
  for (const ms of [2000, 3000, 3500, 4000, 4500, 5000]) {
    const ctx = await context('crash' + ms);
    const a = await begin(ctx);
    await sleep(ms);
    await a.close();
    const probe = await ctx.newPage(); await probe.goto('http://localhost:8095/probe.html-none'); await sleep(500);
    const files = await sizes(probe); await probe.close();
    const b = await tab(ctx, 'Single');
    console.log(`tab closed after ${ms} ms, files before reopen ${files}: ${await state(b)}`);
    await ctx.close();
  }
  for (const ms of [3500, 4500]) {
    const dir = `${PROFILES}/bigkill${ms}`;
    let ctx = await context('bigkill' + ms);
    await begin(ctx);
    await sleep(ms);
    execSync(`pkill -9 -f -- '--user-data-dir=${dir.slice(0, -1)}[${dir.slice(-1)}]' || true`);
    await sleep(1500);
    ctx = await chromium.launchPersistentContext(dir, {});
    console.log(`browser killed after ${ms} ms: ${await state(await tab(ctx, 'Single'))}`);
    await ctx.close();
  }
})().catch(e => { console.log(e.message); process.exit(1); });
