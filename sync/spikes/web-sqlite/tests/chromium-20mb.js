const { context, tab, call, timed } = require('./lib');
(async () => {
  // 20 MB
  let ctx;
  for (const rows of [20000]) {
    ctx = await context('t6big');
    const p = await tab(ctx, 'Single');
    await call(p, 'query', 'SELECT 1');
    console.log(`write ${rows} rows of ~1 KB in one transaction:`, await timed(p, 'bulk', String(rows), 600000));
    console.log('database bytes', await call(p, 'stats', ''));
    console.log('aggregate', await timed(p, 'readAll', ''));
    console.log('all rows into Kotlin', await timed(p, 'readRows', '', 600000));
    console.log('storage estimate', JSON.stringify(await p.evaluate(() => navigator.storage.estimate())), 'persisted', await p.evaluate(() => navigator.storage.persisted()));
    await p.close();
    const q = await tab(ctx, null);
    let t = Date.now();
    await call(q, 'open', 'Single,Delete');
    await call(q, 'query', 'SELECT COUNT(*) FROM rubric');
    console.log('reload, open and first query on the 20 MB file', Date.now() - t, 'ms');
    console.log('one point read', await timed(q, 'query', "SELECT length(text) FROM descriptor WHERE rubric_id='bulk' AND criterion_id='bulk-c' AND level_key='level-500'"));
    console.log('one small write', await timed(q, 'upsert', 'after-big'));
    await ctx.close();
  }
})().catch(e => { console.log(e.message); process.exit(1); });
