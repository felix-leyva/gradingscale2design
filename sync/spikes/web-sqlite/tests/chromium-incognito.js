const { tab, call, timed } = require('./lib');
const { chromium } = require('playwright');
(async () => {
  const browser = await chromium.launch();
  const ctx = await browser.newContext(); // off the record, like an incognito window
  const p = await tab(ctx, 'PauseOnHidden');
  console.log('Chromium incognito:', await timed(p, 'dao', 'i', 20000), JSON.stringify(await p.evaluate(() => navigator.storage.estimate().then(e => e.quota))));
  await browser.close();
})();
