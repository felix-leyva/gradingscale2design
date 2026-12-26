# Sync engine — architecture (draft v0.1)

> Status: draft v0.3, 2026-12-25. Visual version with all diagrams: artifact "GradingScale sync architecture" (https://claude.ai/artifact/Y4rnyiZwmEQpnw16CKWxwt). Earlier: v0.2 — variant B (merge on write) chosen by Felix; §14 migrations and §15 backups added. Builds on [`sync-options.md`](sync-options.md) (decision: Firebase Realtime Database via REST + own engine, everything in the EU).
> Goal of this document: agree on the **mechanism** — syncables, their lifecycle, the worker, the merged data source, deletes, and local-only mode — before any ticket is written.

## 1. Felix's model (the requirements, in his words)

1. Every change creates a **syncable** holding that change; syncables are stored locally.
2. A **worker** sends them automatically (push), and after some time syncs back (pull).
3. On pull we **verify that the syncable really arrived**; only then the syncable is deleted from persistence.
4. Each syncable has a **status**: stored, being sent, sent, sync error.
5. The engine is **generic**: it accepts any entity type.
6. A **central data source** = data in our database (what the server confirmed) **merged** with the pending syncables.
7. **Deleting must never glitch the UI** (no row that disappears and reappears).
8. **Not signed in** → data lives only in the local database; the engine must tell these modes apart cleanly.

Everything below keeps these eight points. The one real design choice is **where the merge of point 6 happens** (§3).

## 2. Vocabulary

| Term | Meaning |
|---|---|
| **Entity** | A domain row type that syncs: `GradeScale`, `Grade`, `Rubric`, `Criterion`, `CustomLevel`, `Descriptor`, `SchoolClass`, `Student`, `ClassMember`, `Evaluation`, `RosterRow`, `CriterionGrade`. |
| **Collection** | The sync descriptor of one entity type: name, serializer, key function, parent collections. |
| **Key** | Stable string id of a row inside its collection (`id`, or `evalId~studentId~criterionId` for composite keys). |
| **Syncable** | One pending change of one row: `UPSERT(value)` or `DELETE`, plus status and bookkeeping. |
| **Batch** | The syncables produced by one user action (e.g. "delete student" = student + memberships + roster rows + grades). A batch is sent atomically. |
| **Server row** | The row in RTDB: entity fields + `rev`, `updatedAt` (server time), `deletedAt` (tombstone), `by` (device id). |
| **Confirmed** | The server is known to hold our change (or a later one). |

## 3. The design choice: merge on read vs. merge on write

Both variants have the same syncables, statuses, worker and verification. They differ only in what the local entity tables contain.

### Variant A — Overlay (merge on read) — the pattern from Felix's work

- Entity tables hold **only server-confirmed data**.
- Syncables hold pending changes.
- A `MergedDataSource<T>` combines both on every read: `confirmed rows` ⊕ `pending syncables` → what the UI sees.
- On confirmation, the confirmed row is written and the syncable deleted.

### Variant B — Write-through (merge on write) — recommended

- One local write does two things **in the same transaction**: it changes the entity table **and** inserts the syncable.
- The entity tables therefore already *are* the merged view ("confirmed ⊕ pending" materialized); the UI reads them directly.
- Syncables are the queue + the status + the memory of "this row has a local change the server does not know yet".
- On pull, a server row is applied to the table **only if no live syncable exists for that key**; otherwise the merge rule decides (§7). This is the merge of requirement 6, done once per incoming row instead of on every read.

### Why B for this app

| Concern | A · Overlay | B · Write-through |
|---|---|---|
| Existing SQL (joins, counts, `leafCriterionExistsInRubric`, `countEvaluationsForClass`, roster-sync `INSERT … SELECT`) | Every query must also see pending syncables → rewrite each query in Kotlin over merged lists, or duplicate it | Unchanged: the tables already contain the user's changes |
| Business rules inside DAO transactions (roster sync, delete-student snapshot, Undo) | Must be re-implemented on merged data, producing syncables instead of rows | Unchanged; the DAO additionally records syncables for the rows it touched |
| Delete without UI glitch (req. 7) | Needs care: "write confirmed delete" and "drop syncable" must be one transaction, and every list must filter pending deletes | Natural: the row is gone from the table at once; a pull cannot bring it back while the DELETE syncable lives (§7) |
| Local-only mode (req. 8) | Where do local writes go? Into the "confirmed" tables (then they are not confirmed) or into syncables forever (merged on every read) | Same writes as always; simply **no syncable is created** (§9) |
| Roll back a change the server rejects permanently | Trivial: drop the syncable | Re-fetch that server row and apply it, then drop the syncable (we are online at that moment anyway) |
| Reactive UI (SQLDelight `Flow`s) | `combine(tableFlow, syncableFlow)` per screen | Existing table flows; one write → one emission |
| Generic engine (req. 5) | Generic merge for flat lists; non-generic for joins | Fully generic: the engine never touches queries |

**What B keeps from A:** syncables with statuses, a generic engine, a worker, verification on pull, deletion only after confirmation, and a central data source. The difference is that this source is the entity tables themselves, kept merged at write time.

If Felix still prefers A, it works best when **all reads go through Kotlin repositories over full collections** (feasible: one teacher's data is thousands of rows, not millions) and DAO SQL is reduced to plain CRUD. That is a large refactor of the existing DAOs and their tests — the main reason for recommending B.

## 4. The syncable

```kotlin
enum class SyncOp { UPSERT, DELETE }

enum class SyncableStatus {
    PENDING,      // stored, waiting for the worker          ("stored")
    SENDING,      // request in flight                        ("being sent")
    SENT,         // server answered 2xx, waiting for verification on pull ("sent")
    RETRY,        // transient error (network, 5xx, 401 before refresh); nextAttemptAt set ("sync error", automatic)
    FAILED,       // permanent error (rules/validation rejected after rebase, payload invalid) ("sync error", needs attention)
    CONFIRMED,    // seen on the server by a pull; kept until purge (e.g. 24 h) for diagnostics, then deleted
    DISCARDED,    // lost against a delete from another device; kept until the user saw the notice, then deleted
}

data class Syncable(
    val id: Long,                 // local autoincrement, defines order
    val batchId: String,          // one user action
    val collection: String,
    val key: String,
    val op: SyncOp,
    val payload: String?,         // JSON of the full row (state-based, not a diff); null for DELETE
    val baseRev: Long?,           // server rev this change was made on (null = row new to the server)
    val sentRev: Long?,           // rev we wrote (baseRev + 1) once sent
    val status: SyncableStatus,
    val attempts: Int,
    val nextAttemptAt: Instant?,
    val lastError: String?,
    val createdAt: Instant,
    val updatedAt: Instant,
)
```

State-based payloads (the whole row) make every send idempotent and let the server reject nothing but stale revs. Rows are small (a grade cell is ~100 bytes).

### 4.1 Lifecycle

```
          local write
              │
              ▼
          PENDING ──(worker picks batch)──▶ SENDING ──2xx──▶ SENT ──pull sees rev ≥ sentRev──▶ CONFIRMED ──purge──▶ (deleted)
              ▲                               │                │
              │                               │ timeout /      │ pull: server row has other content and
              │                               │ network        │ rev < sentRev (write lost) → PENDING
              │                               ▼                │
              └──────────(backoff elapsed)── RETRY             │
                                              │ rules reject → pull row → rebase (§7) → PENDING
                                              │ rejected again after rebase, or invalid → FAILED
                                              ▼
                                           FAILED ──user "Retry" / "Discard"──▶ PENDING / (row re-fetched, deleted)

  pull: server tombstone for a key with a live UPSERT → apply delete, syncable → DISCARDED
```

### 4.2 Verification on pull (requirement 3)

Every server row carries `rev` and `by` (device id). A syncable in `SENT` (or in `SENDING` whose response was lost, e.g. a timeout after the server committed) is **confirmed** when a pull returns its key with:

- `rev == sentRev && by == thisDevice` → our write is there; or
- `rev > sentRev` → our write was there and someone (maybe us) changed it later.

If the pull shows `rev < sentRev`, the write did not land → back to `PENDING`. This also solves the classic "did my request commit?" problem after a timeout: we never guess, the pull tells us. Re-sending the same `sentRev` after it already landed is rejected by the rules (rev must be old + 1) and resolved by the next pull as "confirmed".

### 4.3 Coalescing

- New change for a key whose latest syncable is still `PENDING` or `RETRY` → **replace** its payload/op (one network write instead of ten for rapid taps).
- Latest syncable is `SENDING` or `SENT` → insert a **new** syncable with `baseRev = sentRev` (a chain). The worker sends a key's chain strictly in order.

## 5. Generic engine (requirement 5)

```kotlin
/** Registered once per entity type; the engine itself knows no entity. */
interface SyncCollection<T : Any> {
    val name: String                       // "criterionGrades"
    val serializer: KSerializer<T>
    val parents: Set<String>               // for apply order: ["evaluations", "rosterRows", "criteria"]
    fun keyOf(value: T): String
    /** Applies a server row to the local tables WITHOUT recording a syncable (called inside the applier's transaction). */
    fun applyUpsert(tx: SyncTransaction, value: T)
    fun applyDelete(tx: SyncTransaction, key: String)
    /** Reads the current local row, used for the initial upload and for rebase. */
    suspend fun readAll(): Flow<T>
}

/** Called by DAOs inside their own transaction (variant B). No-op in local-only mode. */
interface SyncRecorder {
    fun <T : Any> upsert(collection: SyncCollection<T>, value: T, batch: BatchId)
    fun delete(collection: SyncCollection<*>, key: String, batch: BatchId)
}

interface SyncableStore {          // SQLDelight table `syncable` (+ the web backend)
    fun observeSummary(): Flow<SyncSummary>             // counts per status → UI
    fun observeKeys(collection: String): Flow<Map<String, SyncableStatus>> // optional per-row badges
    suspend fun nextBatch(limit: Int): List<Syncable>
    suspend fun mark(ids: List<Long>, status: SyncableStatus, …)
    suspend fun liveFor(collection: String, key: String): Syncable?
}

interface SyncTransport {          // RtdbRestTransport today; Supabase / own server later
    suspend fun push(batch: List<OutgoingRow>): PushResult        // atomic multi-path PATCH
    suspend fun pull(collection: String, since: Long): List<ServerRow>
    fun doorbell(): Flow<Unit>                                    // SSE on /users/{uid}/meta/lastWrite
}

class SyncEngine(
    registry: List<SyncCollection<*>>,
    store: SyncableStore,
    transport: SyncTransport,
    mode: StateFlow<SyncMode>,
    clock: Clock,
    connectivity: Flow<Boolean>,
) {
    val status: StateFlow<SyncStatus>   // what the bars and settings show
    fun requestSync()                    // "Sync now"
}
```

Storage is type-erased (collection name + JSON payload), typing happens at the edges through `SyncCollection<T>`. A new entity type = one `SyncCollection` implementation + recorder calls in its DAO; no engine change.

## 6. The worker

One `SyncWorker` coroutine per signed-in account (scoped to the app process; on Android/iOS it runs while the app is in the foreground, plus one final push when going to the background).

```
loop:
  wait for: new syncable (debounced 1.5 s) | doorbell | timer (10 min) | connectivity back | requestSync()
  if offline → status = Offline(pending) ; continue
  PUSH: while batches with PENDING (or RETRY whose time has come):
          mark SENDING → transport.push(batch) → SENT | RETRY(backoff) | rules-rejected → rebase
  PULL: for each collection in parent-first order: rows changed since cursor (− 10 s overlap)
          applier transaction: apply / rebase / confirm / discard (§7), advance cursor
  PURGE: delete CONFIRMED older than 24 h and DISCARDED already shown
```

Push always runs before pull, so a pull rarely finds a key with an unsent change.

## 7. Merge rules when a server row arrives (the applier)

For each incoming server row (`rev`, `deletedAt`, `by`), in one transaction per pull round, parent collections first:

| Live syncable for this key? | Server row | Action |
|---|---|---|
| none | upsert | apply to table (UPDATE, else INSERT — never `INSERT OR REPLACE`, it would cascade) |
| none | tombstone | delete locally (local cascades remove children) |
| `SENT`/`SENDING` | `rev ≥ sentRev` (and same content/`by` when equal) | **confirm** the syncable; if `rev > sentRev`, apply the server row (someone changed it after us) |
| `SENT`/`SENDING` | `rev < sentRev` | write did not land → syncable back to `PENDING` |
| `PENDING`/`RETRY` UPSERT | upsert | keep local value; set `baseRev = rev` (rebase); the next push wins → "last change to reach the server wins" |
| `PENDING`/`RETRY` UPSERT | tombstone | **delete wins**: apply delete locally, syncable → `DISCARDED`, user notice |
| `PENDING`/`RETRY` DELETE | upsert | keep it deleted locally; `baseRev = rev`; the delete is pushed |
| `PENDING`/`RETRY` DELETE | tombstone | confirm (already deleted) |

A row whose parent does not exist locally is parked until the end of the round and dropped if the parent is tombstoned. Foreign keys are deferred during the applier transaction.

**Example — the same criterion grade changed on two devices:** the phone (offline) sets *Lena · Grammar = 3* (syncable PENDING, baseRev 3). The laptop sets *= 2* and syncs (server rev 4). The phone comes online: its push with rev 4 is rejected (server already has 4), it pulls rev 4, the rule "PENDING UPSERT vs upsert" keeps 3 and rebases to baseRev 4, the push writes rev 5 = 3, the laptop gets 3 through the doorbell. Both show **3** within seconds, no dialog.

## 8. Deletes without UI glitches (requirement 7)

- The local delete removes the row (and its cascade) **in the same transaction** that inserts the DELETE syncables (the DAOs already read the cascade snapshot for Undo, so they know which children to record).
- A pull cannot resurrect the row: any server upsert for that key meets a live DELETE syncable → stays deleted (table §7).
- Confirmation only changes the syncable; the table is untouched → no emission, no flicker.
- Undo = a new UPSERT batch with the snapshot; it chains after the DELETE if that was already sent.
- A delete from **another** device arrives as a tombstone → one transaction deletes row + cascade → one emission.

(In variant A the same guarantee needs: lists filter pending deletes, and "write confirmed delete + drop syncable" in one transaction — otherwise the row flashes back for one frame between the two writes. That is the glitch Felix described.)

## 9. Modes: local-only vs. signed in (requirement 8)

```kotlin
sealed interface SyncMode {
    data object LocalOnly : SyncMode                          // never signed in, or signed out keeping data
    data class Account(val uid: String, val deviceId: String) : SyncMode
}
```

- Stored in a `sync_account` table **in the same database** as the data, so "whose data is this?" can never get out of step with the data.
- `SyncRecorder` reads the mode inside the transaction: `LocalOnly` → records nothing; `Account` → records syncables. DAOs and use cases are identical in both modes.
- **Sign-in (LocalOnly → Account):** adopt local data: one transaction writes `sync_account` and creates UPSERT syncables (`baseRev = null`) for every local row, batched per collection (§4.7 of sync-options.md for the "both sides have data" decision). Pull then brings the account's rows.
- **Sign-out:** push what is pending if online, then either *remove data* (wipe tables, syncables, cursors, `sync_account`) or *keep a copy* (delete syncables, cursors and `sync_row` metadata; mode → `LocalOnly`). Unsynced syncables at that point are counted and shown before confirming.
- **Different account on the same device:** `sync_account.uid` differs → treated as "both sides have data".
- Anonymous Firebase users remain only for reading the public catalogue; they are **not** a sync identity. That removes anonymous-account linking and its `credential-already-in-use` edge case: the device data is adopted by whatever account signs in.

## 10. Local tables (variant B)

```sql
CREATE TABLE syncable (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  batch_id TEXT NOT NULL,
  collection TEXT NOT NULL,
  row_key TEXT NOT NULL,
  op TEXT NOT NULL,                 -- UPSERT | DELETE
  payload TEXT,
  base_rev INTEGER,
  sent_rev INTEGER,
  status TEXT NOT NULL,             -- PENDING | SENDING | SENT | RETRY | FAILED | CONFIRMED | DISCARDED
  attempts INTEGER NOT NULL DEFAULT 0,
  next_attempt_at INTEGER,
  last_error TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_syncable_key ON syncable(collection, row_key);
CREATE INDEX idx_syncable_status ON syncable(status, next_attempt_at);

CREATE TABLE sync_row (             -- server rev per row, for baseRev of the next local change
  collection TEXT NOT NULL, row_key TEXT NOT NULL, rev INTEGER NOT NULL, server_updated_at INTEGER NOT NULL,
  PRIMARY KEY (collection, row_key)
);
CREATE TABLE sync_cursor (collection TEXT PRIMARY KEY NOT NULL, cursor INTEGER NOT NULL, last_full_sync INTEGER);
CREATE TABLE sync_account (uid TEXT PRIMARY KEY NOT NULL, device_id TEXT NOT NULL, adopted_at INTEGER NOT NULL);
```

Entity tables stay as they are. On web these live in the same SQLite database once the web target moves to SQLite (§12).

## 11. Testing (all in `commonTest`)

- `FakeTransport` = an in-memory RTDB with the same rules (rev check, atomic batches, server clock) shared by two or three `SyncEngine` instances, each on its own in-memory SQLDelight database → "multi-device" tests without network.
- Fault injection: drop responses after commit, reorder doorbells, reject batches, expire tokens.
- Property test: random interleavings of edits/deletes/offline periods on N devices must converge to the same tables and leave no live syncables.
- `RtdbRestTransport` against Ktor `MockEngine` (request shapes, SSE parsing) and, in CI, the Firebase emulator (rules).

## 12. Decisions taken so far (2026-12-25)

- Firebase Realtime Database via REST + own engine; Firebase Authentication.
- **EU from the start:** new RTDB instance in `europe-west1` in the existing project (Blaze plan) for user data **and** the public catalogue; the legacy US instance (`*.firebaseio.com`) is retired after the catalogue is copied.
- Providers: Google, Apple, email.
- EU region + Google's data-processing terms now; client-side encryption later, possibly as a paid tier.
- Web storage moves from `localStorage` to persistent SQLite in the browser (OPFS, IndexedDB as fallback) so web uses the same SQLDelight code as the other targets (spike, see sync-options.md §12).

## 14. Schema evolution and migrations

Three schemas evolve independently and must never be confused:

| Layer | Where | Versioned by | Migrated by |
|---|---|---|---|
| Local schema | SQLite tables (SQLDelight `.sqm`, already 4 migrations) | SQLDelight schema version | the app at start-up, per device |
| Wire schema `S` | JSON of each collection in RTDB | integer `S`, written into every row as `s` and into `/users/{uid}/meta/schema` | expand/contract releases + (rarely) a migration script (below) |
| Syncable payloads | `syncable.payload` | column `payload_schema` | **upcasters** in the codec registry, at send time |

Codecs translate local rows ↔ the wire DTO of the current `S`. A local refactoring (new index, split table) that keeps the wire format needs **no** server change.

### 14.1 Rules that make most changes safe by default

1. **Never overwrite a whole node on update.** Push writes field paths (`…/criterionGrades/{key}/levelKey`, `…/rev`, `…/updatedAt`, `…/s`) in the multi-path PATCH, so fields an older app does not know survive its writes. (Tombstones are the exception: a delete replaces the node with `{rev, deletedAt, updatedAt, by, s}`.)
2. **Every new field has a default**; decoding uses `ignoreUnknownKeys` and defaults, so old rows read fine in new apps and new rows in old apps.
3. **Unknown collections are ignored** by old apps (they only pull registered collections); new apps cascade children of a parent tombstone locally.
4. **Ids created by a migration are deterministic** (e.g. UUIDv5 of the source ids). Example: ticket 18 created classes from evaluation group names during a local migration; with sync, two devices running the same migration would otherwise create the "same" class twice with different random ids. Deterministic ids make both devices produce identical rows → idempotent on the server.
5. **A local migration that changes an entity's shape ships an upcaster** for pending syncable payloads of the old shape (a device may update the app with unsent changes).

### 14.2 Classes of change

| Change | Example | Procedure |
|---|---|---|
| Additive | new optional field `Student.note`, new collection `attendance` | Release; nothing else. Covered by rules 1–3. |
| Tightening | `weight` must now be ≤ 1 (validation) | Release clients first, then tighten security rules. |
| Breaking | rename/type change, split/merge entities, change of meaning (weight 0..1 → 0..100) | **Expand → gate → migrate → contract** (below). Never in place. |

**Expand → gate → migrate → contract**

1. **Expand (release N+1):** the app reads both shapes and writes both (old field + new field, or old + new collection).
2. **Gate:** once N+1 is widespread, raise `minWriteSchema` in the public node `/config/sync`. Security rules reject rows whose `s` is lower (`newData.child('s').val() >= root.child('config/sync/minWriteSchema').val()`). An outdated app keeps working **locally**, keeps its syncables, and shows "Update the app to keep syncing" (new UX state, §9 of sync-options); after updating, upcasters convert its pending payloads.
3. **Migrate server data:** a small admin script (Admin SDK, run by Felix from his machine) — after a **manual backup** — transforms every user's rows to the new shape, sets `rev + 1`, `updatedAt = now`, `s = S+1`, and `meta/schema`. Deterministic and resumable (keys unchanged, idempotent transform). Devices simply pull the rewritten rows. (Alternative without script: the first new client of each user migrates that user's data under a lock on `meta/schema` taken with an ETag compare-and-swap. More code on every client; only if a script is not acceptable.)
4. **Contract (release N+2):** drop reading/writing of the old shape; a later rules release forbids the old fields.

### 14.3 Testing migrations

- Golden JSON fixtures per wire schema version and per payload version (decode → encode round-trips; upcaster chains `1→2→3`).
- Two-device tests with **one old codec and one new codec** sharing the fake RTDB: no data loss in either direction (rule 1).
- Emulator tests for the gate (old `s` rejected after the bump) and for the migration script on a copied backup.
- SQLDelight migration tests (existing practice) extended with "pending syncables survive the migration".

## 15. Backups and data safety

**What Firebase offers:** on the Blaze plan, Realtime Database has **automated daily backups** into a Cloud Storage bucket of the project: gzip-compressed JSON of the whole database plus a file with the security rules; no extra fee beyond Storage costs; an optional 30-day lifecycle deletes old files. Manual backups can be started from the console at any time. There is **no point-in-time recovery**, and the documented restore is a **full import** (console "Import JSON" or a `PUT` on the root), which replaces the database.

**Proposed layers:**

1. **Daily automated backups** (Blaze), kept 30 days via the lifecycle policy; plus a **manual backup before every rules change, migration script or engine release**.
2. **Every signed-in device holds a full copy** of the user's data; a device can re-upload everything (the "adopt local data" path) if the server copy were lost.
3. **Per-user restore runbook/script** instead of whole-database restores: take `users/{uid}` from a backup file, rewrite every row with `rev + 1`, `updatedAt = now` (otherwise devices whose cursors are newer would never pull the restored rows), write it with the Admin SDK. Devices with pending syncables rebase on top as usual.
4. **Tombstones are kept 90 days**, which is also a server-side undelete window for support cases.
5. **In-app export** (JSON for re-import, CSV for people) — the teacher's own backup and GDPR data portability.
6. **Prevention** (most data loss comes from client bugs, not from Google): field-level validation in rules, rev check, schema gate, atomic batches, never overwriting whole nodes, and the multi-device property tests (§11). Also a kill switch in `/config/sync` (`pushEnabled: false`) to stop all writes within seconds if a release misbehaves.

## 16. Open questions on this draft

- ~~Q-A~~ → **europe-west1 now**, same project, catalogue moves too (Felix, 2026-12-25).
- ~~Q-B Variant B vs. A~~ → **B** (Felix, 2026-12-25). Note: the overlay variant fits his work project because its persistence is one large JSON file without queries or transactions; with SQLite, write-through is simpler.
- **Q-C** Keep `CONFIRMED` syncables 24 h (diagnostics, "recently synced" list) or delete at once?
- **Q-D** Per-row badges ("not synced yet" dot on a student or grade) wanted, or only the global status?
- **Q-E** Should "delete wins over edit" stay, or should the later action win in both directions?

## Appendix: diagrams (Mermaid)

The same diagrams as in the artifact; GitHub and the Android Studio Markdown preview render them. The component diagram is hand-drawn in the artifact (see §5 for the parts).

### Syncable lifecycle

```mermaid
stateDiagram-v2
  [*] --> PENDING: local write
  PENDING --> PENDING: coalesce same key
  PENDING --> SENDING: worker picks batch
  SENDING --> SENT: 2xx
  SENDING --> RETRY: offline, 5xx, timeout
  RETRY --> SENDING: backoff elapsed
  SENDING --> PENDING: rev rejected, pull + rebase
  SENDING --> FAILED: rejected again or invalid
  FAILED --> PENDING: user taps Retry
  SENT --> CONFIRMED: pull sees rev ≥ sentRev
  SENT --> PENDING: pull shows write missing
  PENDING --> DISCARDED: tombstone from other device
  CONFIRMED --> [*]: purged after 24 h
  DISCARDED --> [*]: after notice shown
```

### Edit, push, confirm

```mermaid
sequenceDiagram
  autonumber
  actor T as Teacher
  participant UI as Grading screen
  participant DAO as DAO + SyncRecorder
  participant DB as Local SQLite
  participant W as SyncWorker
  participant R as RTDB (EU)
  participant L as Laptop
  T->>UI: sets Grammar = 3
  UI->>DAO: setCriterionGrade()
  DAO->>DB: BEGIN, upsert criterion_grade
  DAO->>DB: insert syncable PENDING, baseRev 3
  DAO->>DB: COMMIT
  DB-->>UI: Flow emits, cell shows 3 at once
  Note over W: debounce 1.5 s
  W->>DB: take batch, mark SENDING
  W->>R: PATCH fields of row, rev 4, updatedAt server time, by phone, plus meta/lastWrite
  R-->>W: 200
  W->>DB: syncable SENT, sentRev 4
  R-->>L: doorbell event (SSE)
  L->>R: GET criterionGrades changed since cursor
  R-->>L: row rev 4
  Note right of L: no live syncable for key, apply, UI shows 3
  W->>R: pull after push
  R-->>W: row rev 4 by phone
  W->>DB: syncable CONFIRMED
```

### Same criterion grade on two devices

```mermaid
sequenceDiagram
  autonumber
  participant P as Phone (offline)
  participant R as RTDB (EU)
  participant L as Laptop
  Note right of P: Grammar = 3, syncable PENDING, baseRev 3
  L->>R: PATCH Grammar = 2, rev 4
  R-->>L: 200
  Note over P: connection returns
  P->>R: PATCH Grammar = 3, rev 4
  R-->>P: rejected by rules, rev must be 5
  P->>R: pull this row
  R-->>P: rev 4, value 2, by laptop
  Note right of P: live PENDING upsert, keep 3, rebase to baseRev 4
  P->>R: PATCH Grammar = 3, rev 5
  R-->>P: 200
  R-->>L: doorbell
  L->>R: pull
  R-->>L: rev 5, value 3
  Note over P,L: both show 3, the change that synced last wins
```

### Delete wins over an offline edit

```mermaid
sequenceDiagram
  autonumber
  participant A as Laptop
  participant R as RTDB (EU)
  participant B as Phone (offline)
  Note right of B: grades Lena, syncables PENDING
  Note right of A: delete Lena, rows and cascade gone, DELETE syncables
  A->>R: PATCH tombstones for student, memberships, roster rows, grades
  R-->>A: 200
  Note over B: back online
  B->>R: PATCH grade
  R-->>B: rejected, row is a newer tombstone
  B->>R: pull
  R-->>B: tombstones
  Note right of B: delete wins, remove Lena locally, syncable DISCARDED
  Note right of B: notice, 1 change not applied, Lena was deleted on another device
```

### First sign-in

```mermaid
sequenceDiagram
  autonumber
  actor T as Teacher
  participant App as App
  participant FA as Firebase Auth
  participant R as RTDB (EU)
  T->>App: Sign in with Google, Apple or email
  App->>FA: provider flow
  FA-->>App: uid and tokens
  App->>R: shallow GET /users/uid, any data?
  alt account empty
    Note right of App: adopt, write sync_account, UPSERT syncables for every local row
    App->>R: push in batches, Uploading N items
  else device empty
    App->>R: pull every collection, Downloading your data
  else both have data
    App->>T: sheet with counts, Merge or Use account data or Cancel
    T->>App: Merge
    Note right of App: adopt local rows, ids are unique so it is a union
    App->>R: push, then pull
  end
  Note right of App: mode Account(uid), doorbell on
```

### Desktop sign-in through the web page

```mermaid
sequenceDiagram
  autonumber
  actor T as Teacher
  participant D as Desktop app
  participant B as System browser
  participant W as Web app, desktop sign-in page
  participant FA as Firebase Auth with Apple or Google
  Note right of D: start loopback listener on 127.0.0.1, random port and state
  D->>B: open app domain /desktop-signin with port and state
  B->>W: load page with Firebase JS SDK
  T->>W: Sign in with Apple
  W->>FA: signInWithPopup through the /__/auth proxy
  FA-->>W: Firebase user and refresh token
  W->>B: navigate to 127.0.0.1 callback, state and token in the fragment
  B->>D: loopback page posts the fragment to the app
  Note right of D: check state, store refresh token in the OS keychain
  D->>FA: refresh, get ID token
  D-->>T: signed in, window comes to the front
```

### Schema gate for an outdated app

```mermaid
sequenceDiagram
  autonumber
  participant O as Old app, s = 1
  participant R as RTDB (EU)
  Note over R: config/sync minWriteSchema raised to 2
  O->>R: PATCH rows with s = 1
  R-->>O: rejected by rules
  O->>R: GET /config/sync
  Note right of O: status Update required, keep syncables, keep working locally
  Note over O: user updates the app
  Note right of O: upcast pending payloads 1 to 2
  O->>R: PATCH rows with s = 2
  R-->>O: 200
```

## Sources

- [Firebase: Realtime Database automated backups](https://firebase.google.com/docs/database/backups)
- [Firebase: Realtime Database locations](https://firebase.google.com/docs/database/locations)
- [Firebase blog: conditional REST requests (ETag)](https://firebase.blog/posts/2017/07/introducing-conditional-rest-requests)
