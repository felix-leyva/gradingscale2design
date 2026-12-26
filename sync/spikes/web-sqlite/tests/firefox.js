const puppeteer = require('puppeteer-core');
const fs = require('fs');
const { seed } = require('./seed');
const PROFILES = require('path').join(require('os').tmpdir(), 'web-sqlite-spike');
const EXE = process.argv[2];
const URL_ = 'http://localhost:8095/';
const sleep = ms => new Promise(r => setTimeout(r, ms));
async function browser(name, prefs = {}) {
  const dir = `${PROFILES}/ff-${name}`;
  fs.rmSync(dir, { recursive: true, force: true }); fs.mkdirSync(dir, { recursive: true });
  return puppeteer.launch({ browser: 'firefox', executablePath: EXE, userDataDir: dir, headless: true, extraPrefsFirefox: prefs, protocolTimeout: 600000 });
}
async function tab(b, mode, logs) {
  const p = await b.newPage();
  p.on('console', m => { if (logs) logs.push(m.text()); });
  await p.goto(URL_);
  await p.waitForFunction(() => typeof globalThis.spike === 'function');
  if (mode) await call(p, 'open', `${mode},Delete`);
  return p;
}
const call = (p, name, arg = '', timeout = 60000) => p.evaluate((n, a, t) => Promise.race([
  globalThis.spike(n, a).then(String, e => 'ERROR ' + e), new Promise(r => setTimeout(() => r(`TIMEOUT after ${t} ms`), t))]), name, arg, timeout);
const timed = async (p, n, a, t) => { const s = Date.now(); const o = await call(p, n, a, t); return `${o}  (${Date.now() - s} ms)`; };
const start = (p, name, arg) => p.evaluate((n, a) => { globalThis.pending = globalThis.spike(n, a).then(String, e => 'ERROR ' + e); }, name, arg);
const setVisible = (p, v) => p.evaluate(v => {
  Object.defineProperty(document, 'visibilityState', { get: () => (v ? 'visible' : 'hidden'), configurable: true });
  document.hasFocus = () => v; document.dispatchEvent(new Event('visibilitychange')); window.dispatchEvent(new Event(v ? 'focus' : 'blur'));
}, v);
const waitLog = async (logs, re) => { for (let i = 0; i < 30000; i++) { if (logs.some(l => re.test(l))) return; await sleep(2); } throw new Error('no log ' + re); };

(async () => {
  let b = await browser('basic');
  console.log(await b.version());
  const logs = [];
  let p = await tab(b, 'PauseOnHidden', logs);
  console.log('sqlite', await timed(p, 'query', 'SELECT sqlite_version()'));
  console.log('journal', await call(p, 'query', 'PRAGMA journal_mode'), 'fk', await call(p, 'query', 'PRAGMA foreign_keys'), 'user_version', await call(p, 'query', 'PRAGMA user_version'));
  console.log('dao', await timed(p, 'dao', 'a'));
  console.log('savepoint', await call(p, 'savepoint'));
  for (const sql of ['CREATE TABLE log (x TEXT)',
    "CREATE TRIGGER t AFTER DELETE ON criterion BEGIN INSERT INTO log VALUES (old.id); END",
    "INSERT INTO rubric VALUES ('r','r',NULL,'s','OnePerGrade',0)", "INSERT INTO criterion VALUES ('c','r',NULL,'c',1.0,0)",
    "INSERT INTO criterion VALUES ('c1','r','c','c1',1.0,0)", "DELETE FROM rubric WHERE id='r'"]) await call(p, 'exec', sql);
  console.log('cascade delete trigger rows', await call(p, 'query', 'SELECT group_concat(x) FROM log'));
  await p.reload(); await p.waitForFunction(() => typeof globalThis.spike === 'function'); await call(p, 'open', 'PauseOnHidden,Delete');
  console.log('after reload', await timed(p, 'scales'));
  console.log('20 MB write', await timed(p, 'bulk', '20000', 600000));
  console.log('bytes', await call(p, 'stats'), '| all rows', await timed(p, 'readRows', '', 600000));
  await p.close();
  let t = Date.now(); p = await tab(b, 'PauseOnHidden'); await call(p, 'query', 'SELECT COUNT(*) FROM rubric');
  console.log('cold page + open on 20 MB', Date.now() - t, 'ms; persisted', await p.evaluate(() => navigator.storage.persisted()));
  await b.close();

  // tab closed in the middle of a write
  b = await browser('kill');
  for (const [cmd, marker] of [['slowTx', /slowTx 1000/], ['autocommit', /autocommit 300$/]]) {
    const l = [];
    const a = await tab(b, 'PauseOnHidden', l);
    await call(a, 'exec', 'DELETE FROM weighted_grade');
    await start(a, cmd, '20000'); await waitLog(l, marker); await a.close();
    const c = await tab(b, 'PauseOnHidden');
    console.log(`tab closed during ${cmd}: rows=${await call(c, 'query', 'SELECT COUNT(*) FROM weighted_grade')} integrity=${await call(c, 'query', 'PRAGMA integrity_check')} (acknowledged ${l.filter(x => /^autocommit/.test(x)).length})`);
    await c.close();
  }
  await b.close();

  // two tabs
  for (const mode of ['PauseOnHidden', 'Shared']) {
    b = await browser('two' + mode);
    const la = [], lb = [];
    const a = await tab(b, mode, la);
    await call(a, 'upsert', 'from-a');
    const c = await tab(b, null, lb);
    if (mode === 'PauseOnHidden') await setVisible(a, false);
    await call(c, 'open', `${mode},Delete`);
    console.log(`\n${mode}: 2nd tab reads`, await timed(c, 'scales', '', 8000), '| writes', await call(c, 'upsert', 'from-b', 8000));
    if (mode === 'PauseOnHidden') { await setVisible(c, false); await setVisible(a, true); }
    console.log(`${mode}: 1st tab reads`, await timed(a, 'scales', '', 8000));
    if (mode === 'PauseOnHidden') {
      await start(a, 'slowTx', '4000'); await sleep(500);
      await setVisible(a, false); await setVisible(c, true);
      console.log('switch mid-transaction: other tab sees', await timed(c, 'query', 'SELECT COUNT(*) FROM weighted_grade', 60000), '| holder', await a.evaluate(() => globalThis.pending));
    } else {
      await start(c, 'slowTx', '6000'); await sleep(1000); await a.close();
      console.log('owner closed mid-transaction: follower gets', (await c.evaluate(() => globalThis.pending)).slice(0, 90), '| rows', await call(c, 'query', 'SELECT COUNT(*) FROM weighted_grade'), 'of 6000');
    }
    await b.close();
  }

  // migration from localStorage
  b = await browser('migrate');
  let m = await b.newPage(); await m.goto(URL_);
  await m.evaluate(d => { for (const [k, v] of Object.entries(d)) localStorage.setItem(k, v); }, seed);
  await m.close();
  m = await tab(b, 'PauseOnHidden');
  console.log('\nmigration', await timed(m, 'migrate'), '| again', await call(m, 'migrate'));
  await b.close();

  // private window: no OPFS in Firefox
  b = await browser('private', { 'browser.privatebrowsing.autostart': true });
  const l = [];
  m = await tab(b, 'PauseOnHidden', l);
  console.log('\nprivate mode: getDirectory ->', await m.evaluate(() => navigator.storage.getDirectory().then(() => 'ok', e => e.name)));
  console.log('private mode: first query ->', (await timed(m, 'query', 'SELECT 1', 20000)).slice(0, 250));
  console.log('private mode console:', [...new Set(l)].map(s => s.slice(0, 160)).slice(0, 6));
  await b.close();
})().catch(e => { console.log('FAILED', e.message); process.exit(1); });
