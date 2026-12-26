# Spike: SQLite in the browser (gradingscale2#95)

> **Status:** results, 2026-12-26. Input for [gradingscale2#96](https://github.com/felix-leyva/gradingscale2/issues/96). Not tested on Safari (§6).
> Prototype and test scripts: [`spikes/web-sqlite/`](spikes/web-sqlite/README.md). No production code was changed.

## 1. Recommendation

**Use `com.eygraber:sqldelight-androidx-driver-opfs` 0.5.0-alpha.11, in its default multi-tab mode `PauseOnHidden`.** The fallback of options §12 (KStore on IndexedDB) is not needed.

The web app can use the same database code as the other platforms. In the prototype the whole app ran on it: same `.sq` files, same SQL DAOs, no change outside `wasmJsMain`, the module's build file and the web entry point. `generateAsync` is already on.

Three conditions:

1. **Never use the `Shared` multi-tab mode.** It breaks transactions (§4).
2. **Check for OPFS before opening the database.** Without it the driver does not fail: every query waits forever (§5).
3. **Refresh the query Flows when a tab gets the database back** (§4). The prototype does it in five lines.

## 2. Why this driver

| Option | Verdict |
|---|---|
| `sqldelight-androidx-driver-opfs` 0.5.0-alpha.11 (MIT, 2026-09-16) | **Chosen.** Worker included, three multi-tab modes, no COOP/COEP headers (so static hosting works) |
| `androidx.sqlite:sqlite-web` 2.7.1 (stable) | Only the protocol: ships no worker. We would write the OPFS worker and the tab handling. It is what the chosen driver builds on, so it is the way out if that one is abandoned |
| SQLDelight `web-worker-driver` | Needs our own worker too |
| PowerSync / wa-sqlite VFS | Same: our own worker and bindings |
| KStore on IndexedDB (options §12 fallback) | No triggers, so no change capture: sync needs SQLite (architecture §5.2) |

**Risk:** it is an alpha with one maintainer. It sits behind our `DriverFactory` (one file), and the database is a normal SQLite file.

## 3. What was checked

Chromium 159, Firefox 162 (headless, Linux x86_64). SQLite in the browser is 3.53.0.

| Check | Chromium | Firefox |
|---|---|---|
| Schema created (`user_version` 5), foreign keys on | ✔ | ✔ |
| `GradeScaleDao`: insert, update, delete, Flow | ✔ | ✔ |
| Data still there after a reload | ✔ | ✔ |
| Delete triggers fire on **cascaded** deletes | ✔ | ✔ |
| Insert triggers with `INSERT OR REPLACE` and `WHERE NOT EXISTS` (§5.2) | ✔ | not run |
| `SAVEPOINT` / `ROLLBACK TO` inside a transaction | ✔ | ✔ |
| Foreign-key error raised **at the statement** | ✔ | ✔ |
| Tab closed during a transaction: nothing of it is stored, `integrity_check` ok | ✔ | ✔ |
| Tab closed during single writes: no acknowledged write is lost | ✔ | ✔ |
| Whole browser killed during a transaction: rolled back, database ok | ✔ | not run |
| Migration from `localStorage` (§7) | ✔ | ✔ |
| Full app: migrated data shown after `localStorage` was cleared | ✔ | not run |

The journal mode is `delete`: asking for `WAL` is silently ignored. Ask for `Delete`.

### Size and speed with 20 MB

20,000 descriptor rows of about 1 KB (20.4 M characters, database file 24.7 MB). Today's `localStorage` holds about 5 MB, so this is also a gain.

| | Chromium | Firefox |
|---|---|---|
| Write all rows, one transaction | 5.1 s | 7.4 s |
| Read all rows into Kotlin | 0.18 s | 0.39 s |
| Reload and open | 0.09 s | 0.28 s |
| Small write afterwards | 19 ms | not measured |

Download size grows by `sqlite3.wasm` (865 KB, 400 KB gzip) and its loader (213 KB, 62 KB gzip).

## 4. Two tabs

| | `PauseOnHidden` | `Shared` | `Single` |
|---|---|---|---|
| Second tab | works when it is in front | works | **error** |
| Tab in the background | its queries wait until it is in front | works | - |
| Switch tabs during a transaction | the transaction finishes first, then the other tab gets the database ✔ | - | - |
| Holding tab closed during its transaction | rolled back ✔ | rolled back ✔ | not run |
| **Owner tab closed while another tab is in a transaction** | cannot happen | **the rest of the transaction is committed statement by statement** ✘ | cannot happen |

The `Shared` failure is reproducible: with a transaction of 6,000 inserts, 4,953 to 5,780 rows stayed in the database, and `COMMIT` failed with `no transaction is active`. Seen in every attempt (7 in Chromium, 1 in Firefox). A half-saved rubric or grade is worse than any waiting tab, and the sync engine depends on atomic writes.

What `PauseOnHidden` means for the app:

- **Flows go stale.** A tab does not see what another tab wrote until it queries again. Call `driver.notifyListeners(<all tables>)` when the lock state returns to `Live` (tested).
- **A hidden tab does no database work**, so on the web the sync engine runs in the front tab only. That matches "polling in the foreground".
- **Save while the teacher types, not when the page is hidden:** a write started after the tab lost the database waits, and is lost if the tab is then closed. This follows from the design and was not tested.
- Firefox slows timers in background tabs, so a long transaction that uses `delay` takes much longer there. Keep transactions free of delays and network calls.

Tab switching was **simulated** (visibility and focus events), because headless browsers keep every page visible. Check it once by hand in #96.

## 5. Browsers without OPFS

| Case | Seen |
|---|---|
| Firefox private window | `getDirectory()` throws `SecurityError`; the driver logs it, retries and **never answers** |
| WebKitGTK 2.52 (no sync access handles) | same: hangs |
| Chromium incognito | works (in memory, gone with the window) |
| Safari private window | documented as without OPFS; not tested |

So the app needs its own check before it builds the driver (open a sync access handle in a small worker, with a timeout). Today a private window works for the session through `localStorage`. With SQLite it needs a decision (**question for Felix**):

- **(Recommended)** show "This browser cannot store your data here (private window?)" and stop. One storage path, nothing typed gets lost by surprise.
- or keep the old `localStorage` DAOs as a second path, which keeps the duplicated code and cannot sync.

**Safari removes data after 7 days of browser use without a visit** ([MDN](https://developer.mozilla.org/docs/Web/API/Storage_API/Storage_quotas_and_eviction_criteria)). This covers script-written storage, so today's `localStorage` has the same exposure: OPFS does not make it worse. Call `navigator.storage.persist()`; WebKit grants it by its own [heuristics](https://webkit.org/?p=14403), for example for a Home Screen web app (`persisted()` was `false` in our runs). The real remedy is an account with sync.

## 6. Not tested

- **Safari, macOS and iOS.** No Mac here. WebKitGTK has no working sync access handles, so it says nothing about Safari. Documented support for this kind of OPFS use is Safari 16.4+. Run the demo on a Mac and an iPhone before #96 is released.
- Android and iOS browsers, older browser versions, quota-full behaviour.
- Real tab switching and two windows side by side (simulated, §4).

## 7. Moving `localStorage` into SQLite

The prototype (`LocalStorageToSqlMigration`) reads the three KStore stores, applies `RubricStoreMigration` (pre-classes data) and writes everything in **one transaction** with a marker table created inside it. It keeps the list order and runs once. `localStorage` is only read.

Requirements for #96, found by testing:

1. **Do not use the driver's `onCreate`** for it: that runs after the schema is committed, so a tab closed in between would skip the migration for good. Use an own transaction with its own marker, before the first query.
2. **One orphan row aborts everything.** A single grade for a missing criterion rolled back the whole migration, on every start. Skip and count such rows.
3. **A store that does not decode must stop the migration.** The KStore codec moves it to `<key>_corrupt` and returns nothing; the prototype then marked the migration as done with empty rubrics. Read without that fallback and leave the marker unset. One rubric with invalid weights already makes the whole store fail to decode (see #99).
4. Keep the `localStorage` keys for one release as a backup, then delete them (they hold pupil names). A tab still running the old app would write there after the migration.
5. So the KStore DAOs can go, but the store data classes, `RubricStoreMigration` and the codec stay as long as the migration does.

## 8. Notes for the implementation (#96)

- `wasmJsMain`: a `DriverFactory` with `AndroidxSqliteOpfsDriver`, `isForeignKeyConstraintsEnabled = true` (**off by default**), `journalMode = Delete`; `getDbPlatformModule()` includes `sqlDaoModule`.
- Bind it with `single { create(::provideDriverFactory) }`; with the lambda form the Koin compiler plugin reported all DAOs as missing.
- The driver creates and migrates the schema itself; `DatabaseSchemaInitializer` is not needed on web.
- The new npm package changes `kotlin-js-store/wasm/yarn.lock`: run `kotlinWasmUpgradeYarnLock` and commit it, or the web build fails. CI does not compile wasmJs.
- The architecture's S0 row "triggers, `SAVEPOINT`, immediate FK errors" is answered for the web driver (Android API 26 and iOS stay open).
