const { context, tab, call, timed } = require('./lib');
(async () => {
  const ctx = await context('t1');
  const page = await tab(ctx, 'Single');
  console.log('first query', await timed(page, 'query', 'SELECT sqlite_version()'));
  for (const p of ['journal_mode', 'foreign_keys', 'user_version', 'synchronous', 'recursive_triggers', 'page_size'])
    console.log(p, await call(page, 'query', `PRAGMA ${p}`));
  console.log('tables', await call(page, 'query', "SELECT group_concat(name) FROM sqlite_master WHERE type='table'"));
  console.log('dao', await timed(page, 'dao', 'a'));
  console.log('savepoint', await call(page, 'savepoint', ''));
  // the app reads through Flows: one must emit again after a write in the same tab
  await call(page, 'watch');
  await page.waitForTimeout(500);
  console.log('flow before write', await call(page, 'watched'));
  await call(page, 'upsert', 'watched');
  await page.waitForTimeout(500);
  console.log('flow after write', await call(page, 'watched'));
  console.log('fk autocommit', await call(page, 'exec', "INSERT INTO grade VALUES ('z','x',0.5,'none')"));
  // change capture by triggers on cascaded deletes (architecture 5.2)
  for (const sql of [
    'CREATE TABLE sync_state (capture INTEGER NOT NULL)', 'INSERT INTO sync_state VALUES (1)',
    'CREATE TABLE syncable (collection TEXT, k1 TEXT, k2 TEXT, k3 TEXT, status TEXT, created_at INTEGER)',
    ...['criterion_grade', 'evaluation_student', 'evaluation', 'criterion', 'descriptor', 'custom_level'].map(t =>
      `CREATE TRIGGER sync_${t}_delete AFTER DELETE ON ${t} WHEN (SELECT capture FROM sync_state) = 1 BEGIN ` +
      `INSERT INTO syncable (collection, k1, status, created_at) SELECT '${t}', old.rowid, 'PENDING', CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER); END`),
    `CREATE TRIGGER sync_criterion_grade_insert AFTER INSERT ON criterion_grade WHEN (SELECT capture FROM sync_state) = 1 BEGIN
       UPDATE syncable SET status = 'PENDING' WHERE collection = 'criterionGrades' AND k1 = new.evaluation_id AND k2 = new.student_id AND k3 = new.criterion_id AND status = 'FAILED';
       INSERT INTO syncable (collection, k1, k2, k3, status, created_at) SELECT 'criterionGrades', new.evaluation_id, new.student_id, new.criterion_id, 'PENDING',
         CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
       WHERE NOT EXISTS (SELECT 1 FROM syncable WHERE collection = 'criterionGrades' AND k1 = new.evaluation_id AND k2 = new.student_id AND k3 = new.criterion_id AND status = 'PENDING'); END`,
    "INSERT INTO rubric VALUES ('r','r',NULL,'s','OnePerGrade',0)",
    "INSERT INTO criterion VALUES ('c','r',NULL,'c',1.0,0)",
    "INSERT INTO criterion VALUES ('c1','r','c','c1',1.0,0)",
    "INSERT INTO custom_level VALUES ('r','l','l',0.5,0)",
    "INSERT INTO descriptor VALUES ('r','c1','l','d')",
    "INSERT INTO school_class VALUES ('k','k',0)", "INSERT INTO student VALUES ('st','st')",
    "INSERT INTO evaluation VALUES ('e','r','e','k')", "INSERT INTO evaluation_student VALUES ('e','st',0,0)",
    "INSERT OR REPLACE INTO criterion_grade VALUES ('e','st','c1','l',0.5)",
    "INSERT OR REPLACE INTO criterion_grade VALUES ('e','st','c1','l',0.7)",
  ]) { const r = await call(page, 'exec', sql); if (r.startsWith('ERROR')) console.log(sql.slice(0, 60), r); }
  console.log('after insert+replace', await call(page, 'query', "SELECT collection || ' ' || COUNT(*) FROM syncable GROUP BY collection"));
  console.log('delete rubric only', await call(page, 'exec', "DELETE FROM rubric WHERE id='r'"));
  console.log('after cascade', await call(page, 'query', "SELECT collection || ' ' || COUNT(*) FROM syncable GROUP BY collection"));
  console.log('rows left', await call(page, 'query', 'SELECT (SELECT COUNT(*) FROM criterion_grade)+(SELECT COUNT(*) FROM criterion)+(SELECT COUNT(*) FROM descriptor)'));
  await page.reload();
  await page.waitForFunction(() => typeof globalThis.spike === 'function');
  await call(page, 'open', 'Single,Delete');
  console.log('after reload', await timed(page, 'scales', ''));
  await call(page, 'close', '');
  await page.close();
  const wal = await tab(ctx, 'Single', 'WAL');
  console.log('asked WAL, got', await call(wal, 'query', 'PRAGMA journal_mode'), await call(wal, 'scales', ''));
  await ctx.close();
})();
