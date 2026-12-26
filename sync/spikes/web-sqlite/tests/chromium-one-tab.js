// The recommended setup: the driver in Single mode, the app holding a Web Lock so that only one tab opens the database.
const { context, tab, call, setVisible } = require('./lib');
const sleep = ms => new Promise(r => setTimeout(r, ms));
const start = (p, name, arg) => p.evaluate(([n, a]) => { globalThis.pending = globalThis.spike(n, a).then(String, e => 'ERROR ' + e); }, [name, arg]);
const enter = async (page) => { const lock = await call(page, 'lock', '', 20000); await call(page, 'open', 'Single,Delete'); return lock; };
(async () => {
  let ctx = await context('onetab');
  let a = await tab(ctx, null);
  console.log('first tab:', await enter(a));
  await setVisible(a, false); await sleep(800); await setVisible(a, true); await sleep(800);
  console.log('after hide/show: foreign_keys =', await call(a, 'query', 'PRAGMA foreign_keys'),
    '| orphan insert:', (await call(a, 'exec', "INSERT INTO grade VALUES ('orph','x',0.5,'none')")).slice(0, 80));
  const failures = [];
  for (let i = 0; i < 12; i++) {
    const b = await tab(ctx, null);
    await start(b, 'lock', '');
    await sleep(300);
    const waiting = await b.evaluate(() => Promise.race([globalThis.pending, new Promise(r => setTimeout(() => r('waiting'), 50))]));
    // every other round the holder goes away in the middle of a transaction
    if (i % 2) { await start(a, 'slowTx', '4000'); await sleep(400); } else await call(a, 'upsert', 'round' + i);
    await a.close();
    const lock = await b.evaluate(() => globalThis.pending);
    await call(b, 'open', 'Single,Delete');
    const read = await call(b, 'query', 'SELECT COUNT(*) FROM weighted_grade', 15000);
    const write = await call(b, 'upsert', 'after' + i, 15000);
    if (waiting !== 'waiting' || read !== '0' || write !== 'true') failures.push({ i, waiting, lock, read, write });
    a = b;
  }
  console.log('12 hand-overs from a closed tab to a waiting one, failures:', JSON.stringify(failures));
  console.log('integrity', await call(a, 'query', 'PRAGMA integrity_check'));
  await ctx.close();
})().catch(e => { console.log(e.message); process.exit(1); });
