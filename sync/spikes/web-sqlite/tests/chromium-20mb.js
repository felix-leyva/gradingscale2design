const { context, tab, call, timed, setVisible, URL_ } = require('./lib');
(async () => {
  // Flows refresh after the tab gets the database back
  let ctx = await context('t6flow');
  const a = await tab(ctx, 'PauseOnHidden');
  await call(a, 'upsert', 'from-a'); await call(a, 'watch', '');
  const b = await tab(ctx, null);
  await setVisible(a, false);
  await call(b, 'open', 'PauseOnHidden,Delete'); await call(b, 'upsert', 'from-b');
  await setVisible(b, false); await setVisible(a, true);
  await new Promise(r => setTimeout(r, 800));
  console.log('flow in A after returning:', await call(a, 'watched', ''));
  await ctx.close();

  // 20 MB
  for (const rows of [20000]) {
    ctx = await context('t6big');
    const p = await tab(ctx, 'PauseOnHidden');
    await call(p, 'query', 'SELECT 1');
    console.log(`write ${rows} rows of ~1 KB in one transaction:`, await timed(p, 'bulk', String(rows), 600000));
    console.log('database bytes', await call(p, 'stats', ''));
    console.log('aggregate', await timed(p, 'readAll', ''));
    console.log('all rows into Kotlin', await timed(p, 'readRows', '', 600000));
    console.log('storage estimate', JSON.stringify(await p.evaluate(() => navigator.storage.estimate())), 'persisted', await p.evaluate(() => navigator.storage.persisted()));
    await p.close();
    const q = await tab(ctx, null);
    let t = Date.now();
    await call(q, 'open', 'PauseOnHidden,Delete');
    await call(q, 'query', 'SELECT COUNT(*) FROM rubric');
    console.log('cold open + first query on the 20 MB file', Date.now() - t, 'ms');
    console.log('one point read', await timed(q, 'query', "SELECT length(text) FROM descriptor WHERE rubric_id='bulk' AND criterion_id='bulk-c' AND level_key='level-500'"));
    console.log('one small write', await timed(q, 'upsert', 'after-big'));
    await ctx.close();
  }
})().catch(e => { console.log(e.message); process.exit(1); });
