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

const enter = async p => { const lock = await call(p, 'lock', '', 20000); await call(p, 'open', 'Single,Delete'); return lock; };
const probeState = async p => `uncommitted rows=${await call(p, 'query', 'SELECT (SELECT COUNT(*) FROM rubric NOT INDEXED) + (SELECT COUNT(*) FROM descriptor NOT INDEXED)')} integrity=${(await call(p, 'query', 'PRAGMA integrity_check')).split('\n')[0]}`;
const opfsBytes = p => p.evaluate(async () => { let total = 0; async function walk(d) { for await (const [, h] of d.entries()) { if (h.kind === 'directory') await walk(h); else total += Math.max(0, (await h.getFile()).size - 4096); } } await walk(await navigator.storage.getDirectory()); return total; });

(async () => {
  let b = await browser('basic');
  console.log(await b.version());
  let p = await tab(b, 'Single');
  console.log('sqlite', await timed(p, 'query', 'SELECT sqlite_version()'));
  console.log('journal', await call(p, 'query', 'PRAGMA journal_mode'), 'fk', await call(p, 'query', 'PRAGMA foreign_keys'), 'user_version', await call(p, 'query', 'PRAGMA user_version'));
  console.log('dao', await timed(p, 'dao', 'a'));
  console.log('savepoint', await call(p, 'savepoint'));
  for (const sql of ['CREATE TABLE log (x TEXT)',
    "CREATE TRIGGER t AFTER DELETE ON criterion BEGIN INSERT INTO log VALUES (old.id); END",
    "INSERT INTO rubric VALUES ('r','r',NULL,'s','OnePerGrade',0)", "INSERT INTO criterion VALUES ('c','r',NULL,'c',1.0,0)",
    "INSERT INTO criterion VALUES ('c1','r','c','c1',1.0,0)", "DELETE FROM rubric WHERE id='r'"]) await call(p, 'exec', sql);
  console.log('cascade delete trigger rows', await call(p, 'query', 'SELECT group_concat(x) FROM log'));
  await setVisible(p, false); await sleep(500); await setVisible(p, true); await sleep(500);
  console.log('after hide/show: foreign_keys =', await call(p, 'query', 'PRAGMA foreign_keys'));
  await p.reload(); await p.waitForFunction(() => typeof globalThis.spike === 'function'); await call(p, 'open', 'Single,Delete');
  console.log('after reload', await timed(p, 'scales'));
  console.log('20 MB write', await timed(p, 'bulk', '20000', 600000));
  console.log('bytes', await call(p, 'stats'), '| all rows', await timed(p, 'readRows', '', 600000));
  await p.close();
  let t = Date.now(); p = await tab(b, 'Single'); await call(p, 'query', 'SELECT COUNT(*) FROM rubric');
  console.log('new page, open on 20 MB', Date.now() - t, 'ms; persisted', await p.evaluate(() => navigator.storage.persisted()));
  await b.close();

  // tab closed in the middle of a small write
  b = await browser('kill');
  for (const [cmd, marker] of [['slowTx', /slowTx 1000/], ['autocommit', /autocommit 300$/]]) {
    const l = [];
    const a = await tab(b, 'Single', l);
    await call(a, 'exec', 'DELETE FROM weighted_grade');
    await start(a, cmd, '20000'); await waitLog(l, marker); await a.close();
    const c = await tab(b, 'Single');
    console.log(`tab closed during ${cmd}: rows=${await call(c, 'query', 'SELECT COUNT(*) FROM weighted_grade')} integrity=${await call(c, 'query', 'PRAGMA integrity_check')} (acknowledged ${l.filter(x => /^autocommit/.test(x)).length})`);
    await c.close();
  }
  await b.close();

  // tab closed in the middle of a transaction that already wrote into the database file
  for (const ms of [5000, 6500]) {
    b = await browser('big' + ms);
    const a = await tab(b, 'Single');
    await call(a, 'upsert', 'userdata');
    await start(a, 'bulk', '20000'); await sleep(ms); await a.close();
    const look = await b.newPage(); await look.goto(URL_ + 'probe.html-none'); await sleep(500);
    const bytes = await opfsBytes(look); await look.close();
    const c = await tab(b, 'Single');
    console.log(`large transaction, tab closed after ${ms} ms, ${bytes} bytes on disk before reopen: ${await probeState(c)}`);
    await b.close();
  }

  // one tab holds the database, the next one waits for it
  b = await browser('onetab');
  let a = await tab(b, null); await enter(a);
  const failures = [];
  for (let i = 0; i < 8; i++) {
    const c = await tab(b, null);
    await start(c, 'lock', ''); await sleep(300);
    if (i % 2) { await start(a, 'slowTx', '4000'); await sleep(600); } else await call(a, 'upsert', 'round' + i);
    await a.close();
    const lock = await c.evaluate(() => globalThis.pending);
    await call(c, 'open', 'Single,Delete');
    const read = await call(c, 'query', 'SELECT COUNT(*) FROM weighted_grade', 15000);
    const write = await call(c, 'upsert', 'after' + i, 15000);
    if (lock !== 'acquired, waited=true' || read !== '0' || write !== 'true') failures.push({ i, lock, read, write });
    a = c;
  }
  console.log('8 hand-overs, failures:', JSON.stringify(failures));
  await b.close();

  // migration from localStorage
  b = await browser('migrate');
  let m = await b.newPage(); await m.goto(URL_);
  await m.evaluate(d => { for (const [k, v] of Object.entries(d)) localStorage.setItem(k, v); }, seed);
  await m.close();
  m = await tab(b, 'Single');
  console.log('migration', await timed(m, 'migrate'), '| again', await call(m, 'migrate'));
  await b.close();

  // private window: no OPFS in Firefox
  b = await browser('private', { 'browser.privatebrowsing.autostart': true });
  const l = [];
  m = await tab(b, 'Single', l);
  console.log('private mode: getDirectory ->', await m.evaluate(() => navigator.storage.getDirectory().then(() => 'ok', e => e.name)));
  console.log('private mode: first query ->', (await timed(m, 'query', 'SELECT 1', 20000)).slice(0, 250));
  await b.close();
})().catch(e => { console.log('FAILED', e.message); process.exit(1); });
