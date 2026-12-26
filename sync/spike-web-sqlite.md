# Spike: SQLite in the browser (gradingscale2#95)

> **Status:** results, 2026-12-26. Input for [gradingscale2#96](https://github.com/felix-leyva/gradingscale2/issues/96). Not tested on Safari (§7).
> Prototype and test scripts: [`spikes/web-sqlite/`](spikes/web-sqlite/README.md), built on gradingscale2 `1b28937` (before #99). No production code was changed.

## 1. Recommendation

**Use `com.eygraber:sqldelight-androidx-driver-opfs` 0.5.0-alpha.11, with three fixes around it.** The fallback of options §12 (KStore on IndexedDB) is not needed.

1. **Force `@sqlite.org/sqlite-wasm` 3.54.1-build1.** The driver pins 3.53.0, which can corrupt the database (§3).
2. **One open tab at a time:** driver in `Single` mode, and the app holds a Web Lock before it creates the driver (§5). The other two modes lose data or integrity.
3. **Check for OPFS before opening the database** (§6). Without it the driver cannot work, and in its default mode it never answers.

The web app can then use the same database code as the other platforms. In the prototype the whole app started on it: same `.sq` files, same SQL DAOs. The changes are in `wasmJsMain`, the two Gradle files and the web entry point. `generateAsync` is already on.

## 2. Why this driver

| Option | Verdict |
|---|---|
| `sqldelight-androidx-driver-opfs` 0.5.0-alpha.11 (MIT, 2026-09-16) | **Chosen.** Worker included, no COOP/COEP headers (so static hosting works) |
| `androidx.sqlite:sqlite-web` 2.7.1 (stable) | Only the protocol: ships no worker. We would write the OPFS worker and the tab handling. The chosen driver builds on it, so it is the way out if that one is abandoned |
| SQLDelight `web-worker-driver` | Needs our own worker too |
| PowerSync / wa-sqlite VFS | Same: our own worker and bindings |
| KStore on IndexedDB (options §12 fallback) | No triggers, so no change capture: sync needs SQLite (architecture §5.2) |

**Risk:** it is an alpha with one maintainer, and this spike found two faults in it and one in the SQLite it ships. It sits behind our `DriverFactory` (one file), and the database is a normal SQLite file.

## 3. Three faults found, and what avoids them

The first test round used small data and switched no tabs, and missed the first two. An independent review found them.

| Fault | Effect | Avoided by |
|---|---|---|
| SQLite 3.53.0, `opfs-sahpool` storage: a half-written journal is never rolled back | **Corrupt database** (`integrity_check` reports rows missing from indexes) after a tab is closed or the browser killed during a `COMMIT`, or during a transaction larger than the 16 MB page cache. Per the upstream report it can also be a half-applied transaction that `integrity_check` calls ok | sqlite-wasm 3.54.1 |
| Driver, `PauseOnHidden` mode (its default): the database is reopened after a tab switch without its settings | **Foreign keys silently off**, so cascading deletes stop | `Single` mode |
| Driver, `Shared` mode: the tab that owns the database closes while another tab is in a transaction | **The rest of the transaction is committed statement by statement** (4,953 to 5,999 of 6,000 rows stayed, `COMMIT` failed) | `Single` mode |

- The SQLite bug is confirmed upstream and fixed in 3.54 ([report](https://sqlite.org/forum/info/ccf76ca4225ab38f), [second report](https://sqlite.org/bugs/forumpost/2c2ef6af816539f283204877a71b0c42621237a517426c9bedf0ca94bb696758)). With WAL it does not happen, but this storage has no WAL.
- **Do not take 3.55.0:** its JavaScript imports further files that webpack does not copy next to the driver's worker.
- Keep the override until the driver itself ships 3.54 or later.
- The tests here reproduced it with a large transaction. The [first report](https://sqlite.org/forum/info/ccf76ca4225ab38f) names `COMMIT` too, so small writes are exposed as well: the override is required, not only for big imports.
- `chromium-why-not-multi-tab.js` shows the two driver faults, to check whether a newer version fixed them.

## 4. What was checked

Chromium 159 and Firefox 162 (headless, Linux x86_64), with sqlite-wasm 3.54.1 and `Single` mode.

| Check | Chromium | Firefox |
|---|---|---|
| Schema created (`user_version` 5), foreign keys on | ✔ | ✔ |
| `GradeScaleDao`: insert, update, delete, read | ✔ | ✔ |
| A query `Flow` emits again after a write | ✔ | not run |
| Data still there after a reload | ✔ | ✔ |
| Delete triggers fire on **cascaded** deletes | ✔ | ✔ |
| Insert triggers with `INSERT OR REPLACE` and `WHERE NOT EXISTS` (§5.2) | ✔ | not run |
| `SAVEPOINT` / `ROLLBACK TO` inside a transaction | ✔ | ✔ |
| Foreign-key error raised **at the statement** | ✔ | ✔ |
| Foreign keys still on after a (simulated) tab switch | ✔ | ✔ |
| Tab closed during a small transaction: nothing of it is stored | ✔ | ✔ |
| Tab closed during a **large** transaction: rolled back, `integrity_check` ok | ✔ (6 tab closes, 2 of them after the database file had grown; 2 browser kills) | ✔ (2 tab closes, 1 after the file had grown) |
| Tab closed during single writes: no acknowledged write is lost | ✔ | ✔ |
| Whole browser killed during a transaction: rolled back, database ok | ✔ | not run |
| Closed tab hands the database to a waiting tab | ✔ (12 times) | ✔ (8 times) |
| Migration from `localStorage` (§8) | ✔ | ✔ |
| Full app: migrated data shown after `localStorage` was cleared | ✔ | not run |

The journal mode is `delete`: asking for `WAL` is silently ignored. Ask for `Delete`.

### Size and speed with 20 MB

20,000 descriptor rows of about 1 KB (20.4 M characters, database file 24.7 MB). `localStorage` holds about 5 MB, so this is also a gain.

| | Chromium | Firefox |
|---|---|---|
| Write all rows, one transaction | 6.6 s | 9.0 s |
| Read all rows into Kotlin | 0.19 s | 0.33 s |
| Open the database and run a first query (page load not counted) | 0.12 s | 0.27 s |
| Small write afterwards | 29 ms | not measured |

Download size grows by `sqlite3.wasm` (879 KB, 406 KB gzip) and its loader (216 KB, 63 KB gzip).

## 5. One tab at a time

The first tab holds the lock and the database. A second tab or window, even a visible one, shows "Grading Scale is open in another tab. Close it to continue here." and continues by itself when the first one is closed or crashes.

- Nothing goes stale between tabs, and the lock is the same "one tab syncs" lock of architecture §6.5.
- It changes a line of [`sync-options.md`](sync-options.md) §9 ("the others update from it"): there are no other working tabs. It also differs from today, where two tabs open side by side.
- Needs Web Locks, which every browser that can run the app has (§6).
- Not tested: a phone browser that freezes the background tab. The new tab would keep waiting until the old one is closed.
- Several working tabs later would need the driver's `Shared` mode fixed, or our own proxy between tabs.

## 6. Browsers without OPFS

| Case | Seen |
|---|---|
| Firefox private window | `Single` mode: the first query fails after about 4 s with `Security error when calling GetDirectory`. Default mode: never answers |
| WebKitGTK 2.52 (no sync access handles) | the driver cannot work (queries hang in its default mode) |
| Chromium incognito | works (in memory, gone with the window) |
| Safari private window | documented as without OPFS; not tested |

So the app needs its own check before it builds the driver (open a sync access handle in a small worker, with a timeout). Today a private window works for the session through `localStorage`. With SQLite it needs a decision (**question for Felix**):

- **(Recommended)** show "This browser cannot store your data here (private window?)" and stop. One storage path, nothing typed gets lost by surprise.
- or keep the old `localStorage` DAOs as a second path, which keeps the duplicated code and cannot sync.

Old browsers are not a case of their own: the web app is Kotlin/Wasm and already needs [WasmGC](https://kotlinlang.org/docs/wasm-faq.html) (Safari 18.2+, Chrome 119+, Firefox 120+), which is newer than what OPFS and Web Locks need.

**Safari removes data after 7 days of browser use without a visit** ([MDN](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)). This covers script-written storage, so today's `localStorage` has the same exposure: OPFS does not make it worse. Call `navigator.storage.persist()`; WebKit grants it by its own [heuristics](https://webkit.org/blog/14403/updates-to-storage-policy/), for example for a Home Screen web app (`persisted()` was `false` in our runs). The real remedy is an account with sync.

## 7. Not tested

- **Safari, macOS and iOS.** No Mac here. WebKitGTK has no working sync access handles, so it says nothing about Safari. Documented support for this kind of OPFS use is Safari 16.4+. Run the self-test page on a Mac and an iPhone before #96 is released. The page does **not** cover what failed elsewhere: check by hand the hand-over between two tabs, foreign keys after a tab switch, and closing the tab during a large write.
- Android and iOS browsers, older browser versions, a full quota.
- Real tab switching (headless browsers keep every page visible, so it was simulated with visibility and focus events).
- A schema upgrade: only the creation of the current schema ran.

## 8. Moving `localStorage` into SQLite

The prototype (`LocalStorageToSqlMigration`) reads the three KStore stores, applies `RubricStoreMigration` (pre-classes data) and writes everything in **one transaction** with a marker table created inside it. It keeps the list order and runs once. It does not delete the old keys.

Requirements for #96:

1. **Do not use the driver's `onCreate`** for it: from its source, that runs after the schema is committed, so a tab closed in between would skip the migration for good. Use an own transaction with its own marker, before the first query.
2. **One orphan row aborts everything.** A single grade for a missing criterion rolled back the whole migration, on every start. Skip and count such rows.
3. **Carry the damaged data over.** Since #99 (merged during the spike, after the prototype's base) the web store keeps rubrics and scales it cannot read as raw JSON (`damagedRubrics`, `damagedGradeScales`). There is no SQL row for them: the migration must keep them somewhere, never drop them.
4. **A store that does not decode as a whole must stop the migration** (a bad class, student, evaluation or grade value does that). The KStore codec moves it to `<key>_corrupt` and returns nothing; the prototype then marked the migration as done with empty rubrics. Read without that fallback and leave the marker unset.
5. **Never show a blank page.** Show a loading state before the lock and the migration, and a message if opening or migrating fails. The prototype only has the "other tab" message.
6. Keep the `localStorage` keys for one release as a backup, then delete them (they hold pupil names), and only if the migration marker is set. A tab still running the old app can write there after the migration and those edits never reach SQLite; the prototype does not handle it. #96 has to choose: accept it, or notice that the keys changed and warn.
7. So the KStore DAOs can go, but the store data classes, `RubricStoreMigration` and the codec stay as long as the migration does.

## 9. Notes for the implementation (#96)

- `wasmJsMain`: a `DriverFactory` with `androidxSqliteOpfsDriver(OpfsMultiTabMode.Single)`, `isForeignKeyConstraintsEnabled = true` (**off by default**), `journalMode = Delete`; `getDbPlatformModule()` includes `sqlDaoModule`.
- Bind it with `single { create(::provideDriverFactory) }`; with the lambda form the Koin compiler plugin reported all DAOs as missing.
- The driver creates the schema itself; `DatabaseSchemaInitializer` is not needed on web.
- The sqlite-wasm override goes in the root build file (`WasmYarnRootExtension.resolution`). Delete `build/wasm/package.json`, run `kotlinWasmUpgradeYarnLock` and commit `kotlin-js-store/wasm/yarn.lock`, or the web build fails. CI does not compile wasmJs, so build it by hand.
- Nothing else guards the override: check that `SELECT sqlite_version()` is 3.54 or later (in a web test or at startup). Without the `resolution` the build should first fail on the lock file; upgrading and committing the lock then brings 3.53.0 back, and nothing says so.
- Keep as tests: a large transaction cut off by closing the tab, and `PRAGMA foreign_keys` after a tab switch.
- The architecture's S0 row "triggers, `SAVEPOINT`, immediate FK errors" is answered for the web driver (Android and iOS stay open).
