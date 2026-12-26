const { PROFILES } = require('./lib');
const { context, tab, call, timed, URL_ } = require('./lib');
const { execSync } = require('child_process');
const { chromium } = require('playwright');
const waitLog = (logs, re) => new Promise((res, rej) => { const t0 = Date.now(); const i = setInterval(() => {
  if (logs.some(l => re.test(l))) { clearInterval(i); res(); } else if (Date.now() - t0 > 30000) { clearInterval(i); rej(new Error('no log ' + re)); } }, 2); });
const state = async p => `weighted rows=${await call(p, 'query', 'SELECT COUNT(*) FROM weighted_grade', 15000)} integrity=${await call(p, 'query', 'PRAGMA integrity_check', 15000)}`;
const start = (p, name, arg) => p.evaluate(([n, a]) => { globalThis.pending = globalThis.spike(n, a).then(String, e => 'ERROR ' + e); }, [name, arg]);
(async () => {
  for (const mode of ['Shared', 'PauseOnHidden']) {
    console.log(`\n=== ${mode}`);
    for (const [cmd, marker] of [['slowTx', /slowTx 1000/], ['autocommit', /autocommit 300$/]]) {
      const ctx = await context('t3' + mode + cmd);
      const logs = [];
      const a = await tab(ctx, mode, 'Delete', logs);
      await call(a, 'query', 'SELECT 1');
      await start(a, cmd, '20000');
      await waitLog(logs, marker);
      await a.close();
      const acked = logs.filter(l => /^autocommit/.test(l)).length;
      const t0 = Date.now();
      const b = await tab(ctx, mode);
      console.log(`tab closed during ${cmd}: ${await state(b)}${cmd === 'autocommit' ? ` (acknowledged before close: ${acked})` : ''} first answer after ${Date.now() - t0} ms`);
      await ctx.close();
    }
    // the whole browser is killed in the middle of a transaction
    {
      const dir = PROFILES + '/kill' + mode;
      let ctx = await context('kill' + mode);
      const logs = [];
      const a = await tab(ctx, mode, 'Delete', logs);
      await call(a, 'upsert', 'kept');
      await start(a, 'slowTx', '20000');
      await waitLog(logs, /slowTx 3000/);
      execSync(`pkill -9 -f -- '--user-data-dir=${dir.slice(0, -1)}[${dir.slice(-1)}]' || true`);
      await new Promise(r => setTimeout(r, 1500));
      ctx = await chromium.launchPersistentContext(dir, {});
      const b = await tab(ctx, mode);
      console.log('browser killed during slowTx:', await state(b), 'scales', await call(b, 'scales', ''));
      await ctx.close();
    }
  }
  console.log('\n=== Shared, two tabs');
  // A owns the database (opened first). Close the tab that runs the transaction, or the owner under it.
  for (const victim of ['writer (follower)', 'owner while follower writes', 'owner while writing']) {
    const ctx = await context('t3two' + victim.replace(/\W/g, ''));
    const logsA = [], logsB = [];
    const a = await tab(ctx, 'Shared', 'Delete', logsA);
    await call(a, 'upsert', 'seed');
    const b = await tab(ctx, 'Shared', 'Delete', logsB);
    await call(b, 'scales', '');
    const writerIsA = victim === 'owner while writing';
    const writer = writerIsA ? a : b;
    await start(writer, 'slowTx', '6000');
    await waitLog(writerIsA ? logsA : logsB, /slowTx 1000/);
    if (victim === 'writer (follower)') {
      await b.close();
      console.log(victim, '-> owner sees', await state(a));
    } else {
      await a.close();
      if (!writerIsA) console.log(victim, '-> follower transaction ends with', await b.evaluate(() => Promise.race([globalThis.pending, new Promise(r => setTimeout(() => r('still pending after 40 s'), 40000))])));
      console.log(victim, '-> survivor sees', await state(b));
    }
    await ctx.close();
  }
})().catch(e => { console.log(e.message); process.exit(1); });
