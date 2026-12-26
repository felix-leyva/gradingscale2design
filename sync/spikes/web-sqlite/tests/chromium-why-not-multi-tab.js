// Why the driver's two multi-tab modes are not used. Run it to see whether a newer version fixed them.
const { context, tab, call, setVisible } = require('./lib');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const start = (p, name, arg) => p.evaluate(([n, a]) => { globalThis.pending = globalThis.spike(n, a).then(String, e => 'ERROR ' + e); }, [name, arg]);
(async () => {
  // PauseOnHidden: the database is reopened after a tab switch without its connection settings
  let ctx = await context('pause');
  const a = await tab(ctx, 'PauseOnHidden');
  console.log('PauseOnHidden, before: foreign_keys =', await call(a, 'query', 'PRAGMA foreign_keys'));
  await setVisible(a, false); await sleep(800); await setVisible(a, true); await sleep(800);
  console.log('PauseOnHidden, after hide/show: foreign_keys =', await call(a, 'query', 'PRAGMA foreign_keys'));
  await ctx.close();
  // Shared: the tab that owns the database closes while another tab is in a transaction
  for (let i = 0; i < 3; i++) {
    ctx = await context('shared' + i);
    const logs = [];
    const owner = await tab(ctx, 'Shared');
    await call(owner, 'query', 'SELECT 1');
    const other = await tab(ctx, 'Shared', 'Delete', logs);
    await call(other, 'query', 'SELECT 1');
    await start(other, 'slowTx', '6000');
    await sleep(800 + i * 700);
    await owner.close();
    const result = await other.evaluate(() => globalThis.pending);
    console.log(`Shared: "${result.slice(0, 90)}", rows stored: ${await call(other, 'query', 'SELECT COUNT(*) FROM weighted_grade')} of 6000`);
    await ctx.close();
  }
})().catch(e => { console.log(e.message); process.exit(1); });
