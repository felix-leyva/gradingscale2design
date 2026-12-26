const { chromium } = require('playwright');
const fs = require('fs');
const PROFILES = require('path').join(require('os').tmpdir(), 'web-sqlite-spike');
const URL_ = 'http://localhost:8095/';
async function context(name) {
  const dir = `${PROFILES}/${name}`;
  fs.rmSync(dir, { recursive: true, force: true });
  return chromium.launchPersistentContext(dir, {});
}
async function tab(ctx, mode, journal = 'Delete', logs) {
  const page = await ctx.newPage();
  page.on('console', m => { if (logs) logs.push(m.text()); else if (m.type() === 'error') console.log('  [console]', m.text().slice(0, 300)); });
  page.on('pageerror', e => console.log('  [pageerror]', e.message.slice(0, 300)));
  await page.goto(URL_);
  await page.waitForFunction(() => typeof globalThis.spike === 'function');
  if (mode) await call(page, 'open', `${mode},${journal}`);
  return page;
}
/** Runs a spike command, with a timeout so that a query waiting for another tab shows as such. */
async function call(page, name, arg, timeout = 60000) {
  return page.evaluate(([n, a, t]) => Promise.race([
    globalThis.spike(n, a).then(String, e => 'ERROR ' + e),
    new Promise(r => setTimeout(() => r(`TIMEOUT after ${t} ms`), t)),
  ]), [name, arg, timeout]);
}
async function timed(page, name, arg, timeout) {
  const start = Date.now();
  const out = await call(page, name, arg, timeout);
  return `${out}  (${Date.now() - start} ms)`;
}
module.exports = { context, tab, call, timed, URL_, PROFILES };
// Headless Chromium keeps every page visible and focused, so tab switching is simulated at the DOM level.
async function setVisible(page, visible) {
  await page.evaluate(v => {
    Object.defineProperty(document, 'visibilityState', { get: () => (v ? 'visible' : 'hidden'), configurable: true });
    document.hasFocus = () => v;
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event(v ? 'focus' : 'blur'));
  }, visible);
}
module.exports.setVisible = setVisible;
