const report = (...m) => fetch('/report', { method: 'POST', body: m.join(' ') });
const sleep = ms => new Promise(r => setTimeout(r, ms));
const call = (n, a = '', t = 60000) => Promise.race([globalThis.spike(n, a).then(String, e => 'ERROR ' + e), sleep(t).then(() => `TIMEOUT after ${t} ms`)]);
const timed = async (n, a, t) => { const s = Date.now(); const o = await call(n, a, t); return `${o}  (${Date.now() - s} ms)`; };
(async () => {
  while (typeof globalThis.spike !== 'function') await sleep(100);
  const step = Number(sessionStorage.getItem('step') || 0);
  if (step === 0) {
    await report('UA', navigator.userAgent);
    await report('getDirectory', await (navigator.storage?.getDirectory ? navigator.storage.getDirectory().then(() => 'ok', e => e.name) : Promise.resolve('no navigator.storage')));
  }
  await call('open', 'PauseOnHidden,Delete');
  if (step === 0) {
    await report('sqlite', await timed('query', 'SELECT sqlite_version()', 20000));
    await report('journal', await call('query', 'PRAGMA journal_mode'), 'fk', await call('query', 'PRAGMA foreign_keys'), 'user_version', await call('query', 'PRAGMA user_version'));
    await report('dao', await timed('dao', 'w'));
    await report('savepoint', await call('savepoint'));
    for (const sql of ['CREATE TABLE log (x TEXT)', 'CREATE TRIGGER t AFTER DELETE ON criterion BEGIN INSERT INTO log VALUES (old.id); END',
      "INSERT INTO rubric VALUES ('r','r',NULL,'s','OnePerGrade',0)", "INSERT INTO criterion VALUES ('c','r',NULL,'c',1.0,0)",
      "INSERT INTO criterion VALUES ('c1','r','c','c1',1.0,0)", "DELETE FROM rubric WHERE id='r'"]) await call('exec', sql);
    await report('cascade delete trigger rows', await call('query', 'SELECT group_concat(x) FROM log'));
    sessionStorage.setItem('step', 1); location.reload();
  } else if (step === 1) {
    await report('after reload', await timed('scales'));
    await report('20 MB write', await timed('bulk', '20000', 600000));
    await report('bytes', await call('stats'), '| all rows', await timed('readRows', '', 600000));
    sessionStorage.setItem('step', 2); sessionStorage.setItem('t', Date.now()); location.reload();
  } else if (step === 2) {
    await call('query', 'SELECT COUNT(*) FROM rubric');
    await report('reload + open on 20 MB', Date.now() - Number(sessionStorage.getItem('t')), 'ms');
    await call('exec', 'DELETE FROM weighted_grade');
    sessionStorage.setItem('step', 3);
    call('slowTx', '200000', 600000);
    await sleep(1500);
    location.reload();
  } else if (step === 3) {
    await report('reload during transaction: rows', await call('query', 'SELECT COUNT(*) FROM weighted_grade'), 'integrity', await call('query', 'PRAGMA integrity_check'));
    for (const [k, v] of Object.entries(await (await fetch('/seed.json')).json())) localStorage.setItem(k, v);
    for (const tbl of ['weighted_grade', 'evaluation', 'school_class', 'student', 'rubric', 'grade_scale']) await call('exec', `DELETE FROM ${tbl}`);
    await report('migration', await timed('migrate'), '| again', await call('migrate'));
    await report('persisted', await (navigator.storage.persisted ? navigator.storage.persisted() : 'n/a'));
    await report('DONE');
  }
})().catch(e => report('FAILED', e.message));
