const { context, tab, call, timed, setVisible } = require('./lib');
const start = (p, name, arg) => p.evaluate(([n, a]) => { globalThis.pending = globalThis.spike(n, a).then(String, e => 'ERROR ' + e); }, [name, arg]);
const sleep = ms => new Promise(r => setTimeout(r, ms));
const front = async (to, from) => { await setVisible(from, false); await setVisible(to, true); };
(async () => {
  const ctx = await context('t5');
  const logsA = [], logsB = [];
  const a = await tab(ctx, 'PauseOnHidden', 'Delete', logsA);
  await call(a, 'upsert', 'from-a');
  await call(a, 'watch', '');
  const b = await tab(ctx, null, 'Delete', logsB);
  await setVisible(a, false);
  await call(b, 'open', 'PauseOnHidden,Delete');
  console.log('B (front) reads', await timed(b, 'scales', '', 8000));
  console.log('B writes', await call(b, 'upsert', 'from-b', 8000));
  console.log('A (hidden) query', await timed(a, 'scales', '', 2000));
  await front(a, b);
  console.log('A back to front, reads', await timed(a, 'scales', '', 8000), '| A flow:', await call(a, 'watched', ''));

  // switch tabs while a transaction runs
  await call(a, 'exec', 'DELETE FROM weighted_grade');
  await start(a, 'slowTx', '6000');
  await sleep(1000);
  console.log('progress when switching:', logsA.filter(l => l.startsWith('slowTx')).pop());
  await front(b, a);
  console.log('B reads during A transaction', await timed(b, 'query', 'SELECT COUNT(*) FROM weighted_grade', 40000));
  console.log('A transaction result', await a.evaluate(() => globalThis.pending));
  console.log('integrity', await call(b, 'query', 'PRAGMA integrity_check'));

  // the tab that holds the database closes mid-transaction while the other one waits
  await front(a, b);
  await call(a, 'exec', 'DELETE FROM weighted_grade');
  await start(a, 'slowTx', '6000');
  await sleep(1000);
  await front(b, a);
  await start(b, 'query', 'SELECT COUNT(*) FROM weighted_grade');
  await a.close();
  console.log('waiting tab after holder closed mid-transaction: rows =',
    await b.evaluate(() => Promise.race([globalThis.pending, new Promise(r => setTimeout(() => r('TIMEOUT'), 20000))])));
  console.log('A lock log', logsA.filter(l => l.startsWith('opfs lock')).join(' > '));
  await ctx.close();

  // Shared mode, the dangerous case again, three times
  for (let i = 0; i < 3; i++) {
    const c = await context('t5shared' + i);
    const la = [], lb = [];
    const x = await tab(c, 'Shared', 'Delete', la);
    await call(x, 'query', 'SELECT 1');
    const y = await tab(c, 'Shared', 'Delete', lb);
    await call(y, 'query', 'SELECT 1');
    await start(y, 'slowTx', '6000');
    await sleep(800 + i * 700);
    const at = lb.filter(l => l.startsWith('slowTx')).pop();
    await x.close();
    const res = await y.evaluate(() => Promise.race([globalThis.pending, new Promise(r => setTimeout(() => r('pending after 40 s'), 40000))]));
    console.log(`Shared: owner closed at "${at}" -> follower gets "${res.slice(0, 90)}", committed rows = ${await call(y, 'query', 'SELECT COUNT(*) FROM weighted_grade')} of 6000`);
    await c.close();
  }
})().catch(e => { console.log(e.message); process.exit(1); });
