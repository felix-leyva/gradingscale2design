const { PROFILES } = require('./lib');
const { chromium } = require('playwright');
const { seed } = require('./seed');
const fs = require('fs');
(async () => {
  const dir = PROFILES + '/app'; fs.rmSync(dir, { recursive: true, force: true });
  const ctx = await chromium.launchPersistentContext(dir, { viewport: { width: 1280, height: 800 }, args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const page = await ctx.newPage();
  const logs = [];
  page.on('console', m => logs.push(m.text().slice(0, 200)));
  page.on('pageerror', e => logs.push('PAGEERROR ' + e.message.slice(0, 300)));
  // seed localStorage on the app's origin before the app runs
  await page.route('**/blank', r => r.fulfill({ body: '<html></html>', contentType: 'text/html' }));
  await page.goto('http://localhost:8096/blank');
  await page.evaluate(d => { for (const [k, v] of Object.entries(d)) localStorage.setItem(k, v); }, seed);
  await page.goto('http://localhost:8096/');
  await page.waitForTimeout(12000);
  await page.screenshot({ path: PROFILES + '/app1.png'});
  // from here on only SQLite can be the source
  await page.evaluate(() => localStorage.clear());
  await page.reload(); await page.waitForTimeout(12000);
  await page.mouse.click(160, 64); await page.waitForTimeout(2000);
  await page.screenshot({ path: PROFILES + '/app2.png' });
  await page.mouse.click(40, 250); await page.waitForTimeout(3000);
  await page.screenshot({ path: PROFILES + '/app3.png' });
  console.log(logs.filter(l => /error|exception|migration|PAGEERROR/i.test(l) && !/WebGL|FocusRe/.test(l)).join('\n'));
  const second = await ctx.newPage();
  await second.goto('http://localhost:8096/'); await second.waitForTimeout(3000);
  console.log('second tab shows:', await second.evaluate(() => document.body.textContent));
  await page.close(); await second.waitForTimeout(10000);
  await second.screenshot({ path: PROFILES + '/app4.png' });
  await ctx.close();
})();
