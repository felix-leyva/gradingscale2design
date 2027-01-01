# Sync engine: architecture (draft v0.5)

> Status: draft v0.5, 2026-12-26. Incorporates the independent review [`sync-review-2026-12-26.md`](sync-review-2026-12-26.md) (B1–B6, M1–M12); §17 says where each finding went. v0.5 adds the measured results of spike S0 (§11.2, verdict **go**; gradingscale2#94). The accepted terms for students' data (`meta/terms`: §6.1, §6.4, §9, §13.3) were added on 2027-01-01 (gradingscale2#476). The three blocking questions are decided (§12); what is left open does not block (§16).
> **Apple sign-in is deferred** (Felix, 2026-12-27; README, "Decided"): skip every Apple part of this document, diagrams included.
> Builds on [`sync-options.md`](sync-options.md). Where the two differ on engine mechanics, this document wins (list in §12).
> The diagram artifact (https://claude.ai/artifact/Y4rnyiZwmEQpnw16CKWxwt) still shows v0.3. The Mermaid diagrams at the end of this file are current.
> Goal: agree on the **mechanism** before any ticket is written. Spike S0 (§11.2) was the go/no-go.

**What changed from v0.3, in short**

- A push is confirmed by an **ack written in the same atomic request**, no longer by comparing revs. A lost response leads to a new state, `UNKNOWN`, which is resolved before anything is sent again (§4).
- Changes are captured by **SQLite triggers** that only mark *which* row changed. The content is read when it is sent (§5.2).
- A **rubric's structure is one synced unit**, and a **reconcile pass** repairs rosters and grades after each pull (§7.3, §7.4).
- The **applier cannot get stuck**: a row that cannot be applied is parked, and the round goes on (§7.2).
- All rows of a user live in **one indexed node**, so a pull is one consistent query instead of twelve (§6.1).
- Keys are **encoded**, every write sends **all fields**, tombstones are **never compacted**, and an **epoch** forces a full resync after a restore.

## 1. Felix's model (the requirements, in his words)

1. Every change creates a **syncable** holding that change; syncables are stored locally.
2. A **worker** sends them automatically (push), and after some time syncs back (pull).
3. On pull we **verify that the syncable really arrived**; only then the syncable is deleted from persistence.
4. Each syncable has a **status**: stored, being sent, sent, sync error.
5. The engine is **generic**: it accepts any entity type.
6. A **central data source** = data in our database (what the server confirmed) **merged** with the pending syncables.
7. **Deleting must never glitch the UI** (no row that disappears and reappears).
8. **Not signed in** → data lives only in the local database; the engine must tell these modes apart cleanly.

Everything below keeps these eight points. Where v0.4 changes the *how* of a point, it says so: point 3 in §4.2, point 4 in §4.1.

## 2. Vocabulary

| Term | Meaning |
|---|---|
| **Collection** | One synced type. The list is in §5.1. Most are one table row per synced row; `rubrics` is a unit of four tables. |
| **Row key** | `collection~component~component…`, each component encoded (§6.2). Unique per user. |
| **Syncable** | One local change the server is not known to have: which row, plus status. At most one *unsent* syncable exists per row key. |
| **Batch** | The syncables sent in one atomic `PATCH`. A device has at most **one batch in flight**. |
| **Server row** | Envelope (`c`, `s`, `rev`, `updatedAt`, `deletedAt`, `by`, parent keys) + content `v` (§6.1). |
| **Ack** | `/users/{uid}/meta/acks/{deviceId}`: the last batch of this device that the server committed. Written in the same `PATCH` as the rows. |
| **Confirmed** | The ack on the server names our batch. Nothing else counts as proof. |
| **Dirty** | A row with an unsent syncable. |
| **Parked** | A server row we have but cannot apply yet (§7.2). |
| **Epoch** | A counter per user. When it changes, every device downloads everything again (§15). |

## 3. The design choice: merge on write

Decided: **variant B, merge on write** (Felix, 2026-12-25). One local write changes the entity table and marks the row as changed **in the same transaction**. The entity tables are therefore already "confirmed ⊕ pending", and the UI reads them directly. Variant A (overlay, merge on read) keeps only confirmed data in the tables and combines both on every read.

### Why B for this app

| Concern | A · Overlay | B · Write-through |
|---|---|---|
| Existing SQL (joins, counts, `leafCriterionExistsInRubric`, `countEvaluationsForClass`, roster-sync `INSERT … SELECT`) | Every query must also see pending syncables → rewrite each query in Kotlin over merged lists, or duplicate it | Unchanged: the tables already contain the user's changes |
| Business rules inside DAO transactions (roster sync, delete-student snapshot, Undo) | Must be re-implemented on merged data, producing syncables instead of rows | Unchanged; SQLite triggers record the touched rows (§5.2) |
| Delete without UI glitch (req. 7) | Needs care: "write confirmed delete" and "drop syncable" must be one transaction, and every list must filter pending deletes | Natural: the row is gone from the table at once; a pull cannot bring it back while its syncable is unsent (§7) |
| Local-only mode (req. 8) | Where do local writes go? Into the "confirmed" tables (then they are not confirmed) or into syncables forever (merged on every read) | Same writes as always; simply **no syncable is created** (§9) |
| Roll back a change the server rejects permanently | Trivial: drop the syncable | Re-fetch that server row and apply it, then drop the syncable (we are online at that moment anyway) |
| Reactive UI (SQLDelight `Flow`s) | `combine(tableFlow, syncableFlow)` per screen | Existing table flows; one write → one emission |
| Generic engine (req. 5) | Generic merge for flat lists; non-generic for joins | Fully generic: the engine never touches queries |

**What B keeps from A:** syncables with statuses, a generic engine, a worker, verification on pull, deletion only after confirmation, and a central data source. The difference is that this source is the entity tables themselves, kept merged at write time.

## 4. The syncable

```kotlin
enum class SyncableStatus {
    PENDING,    // changed locally, not sent
    SENDING,    // part of the batch in flight; content frozen
    SENT,       // server answered 2xx; the ack has not been read back yet
    UNKNOWN,    // we do not know whether the server committed: timeout, 5xx, crash, app start with SENDING rows
    CONFIRMED,  // the ack names our batch; purged (Q-C)
    FAILED,     // the server refuses this row for good; needs attention
    DISCARDED,  // lost against a delete on another device; kept until the user has seen the notice
}
```

| Felix's status (point 4) | Here |
|---|---|
| stored | `PENDING` |
| being sent | `SENDING`, `UNKNOWN` |
| sent | `SENT`, then `CONFIRMED` |
| sync error | `UNKNOWN` with backoff (automatic), `FAILED` (needs attention) |

**A `PENDING` syncable holds no content.** It says "row X changed". When the worker builds a batch it reads the row as it is at that moment:

| Row in the local tables | `sync_row` (server state we know) | Result |
|---|---|---|
| exists, hash differs from the last synced hash | any | upsert |
| exists, same hash | present | nothing to send, drop the syncable |
| missing | present, not deleted | tombstone |
| missing | absent or already deleted | nothing to send, drop the syncable |

This has four useful effects:

- Ten quick taps are one write.
- A rubric or class save that rewrites identical rows sends nothing, although today's DAOs rewrite all of them (M10).
- Create-then-delete offline sends nothing.
- Pending changes need no conversion after an app update (§14).

Dropping no-ops needs no network, so the pending count is correct offline too.

### 4.1 Lifecycle

- **Freeze.** `PENDING → SENDING` writes the exact request body into `sync_batch`, in one transaction. From then on the batch never changes; a resend is byte for byte the same.
- **An edit during sending** creates a second syncable for that key, `PENDING`. So a key has at most one frozen and one unsent syncable. The unsent one waits until the batch is resolved.
- **Resolve before anything else.** While a batch is `SENDING`, `SENT` or `UNKNOWN`, the worker neither pulls nor sends another batch. This removes the "chains" of v0.3: the applier only ever meets dirty or clean rows.
- **At app start**, every `SENDING` or `SENT` batch becomes `UNKNOWN`.

### 4.2 Confirmation by ack (point 3, B3)

Every `PATCH` contains, besides the rows:

```
meta/lastWrite              server timestamp (the doorbell)
meta/acks/{deviceId}/seq    counter of this device, strictly increasing (enforced by rules)
meta/acks/{deviceId}/batch  id of this batch
meta/acks/{deviceId}/at     server timestamp
meta/acks/{deviceId}/epoch  must equal meta/epoch (enforced by rules)
```

The request is atomic, so `ack.batch == ours` proves that **all** rows of the batch arrived, and nothing else does. A higher `rev` on a row proves nothing: it may be someone else's write.

After a 2xx the worker reads `meta` back and only then confirms. That is Felix's point 3, "verify that it really arrived", at the cost of one small GET per batch.

| Situation | What the worker does |
|---|---|
| 2xx | `SENT` → GET `meta` → ack names the batch → `CONFIRMED` |
| timeout, connection lost, 5xx, crash | `UNKNOWN` → GET `meta`, with backoff until it answers |
| `UNKNOWN`, ack names the batch | `CONFIRMED` |
| `UNKNOWN`, ack does not name it | resend the **same** batch with the same `seq`. If the first copy arrives late, one of the two is refused, and the ack tells |
| batch must change (rebase, split) after it was ever `UNKNOWN` | first **burn** the number: a `PATCH` with only a higher `seq` and `at: now`, leaving `ack.batch` alone. A late copy can then never land. Read `meta` once more, then unfreeze |

On `CONFIRMED`, one local transaction sets `sync_row.rev` and `sync_row.hash` to what was sent and finishes the syncables. The entity tables are not touched, so the UI does not flicker.

### 4.3 When the server refuses a batch (M2)

RTDB answers **401** for a rules violation and also for an expired token. Over REST the body is the same, `{"error":"Permission denied"}` (S0), and does not say which row or which rule. Only a refused stream differs: a `text/plain` body, `Permission denied` or `Auth token is expired`. The worker therefore finds out step by step:

1. GET `meta` with the same token. Refused → refresh the token once and repeat. Still refused → read `accountState` (§13.3); the result is "account deleted", "email address not confirmed" (an email account, §6.4) or "sign-in expired". Nothing is lost locally.
2. The ack names the batch → it did land. Confirm.
3. Read `/config/sync`: writing paused, or this app is too old → stop pushing and show the state (§9).
4. `meta/epoch` changed → full resync (§15).
5. Otherwise unfreeze the batch, pull (which updates revs and merges, §7) and build a new batch.
6. Refused again although nothing new came in → **split in half**, in parent-first order, until one row is left. That row becomes `FAILED`; the rest goes through. Rows whose parent is `FAILED` wait, and are not counted as errors of their own.

A new edit of a `FAILED` row sets it back to `PENDING`.

## 5. Generic engine (point 5)

### 5.1 Collections

| Collection | Local tables | Key components | Parent keys checked by the rules |
|---|---|---|---|
| `gradeScales` | `grade_scale` | id | – |
| `grades` | `grade` | uuid | scale |
| `rubrics` (**unit**) | `rubric`, `criterion`, `custom_level`, `descriptor` | rubric id | – |
| `classes` | `school_class` | id | – |
| `students` | `student` | id | – |
| `classMembers` | `class_student` | class, student | class, student |
| `evaluations` | `evaluation` | id | rubric, class |
| `rosterRows` | `evaluation_student` | evaluation, student | evaluation, student |
| `criterionGrades` | `criterion_grade` | evaluation, student, criterion | roster row, evaluation, student |

The order of the table is the parent-first order. `weighted_grade` is not synced for now (Q8); adding it later is an additive change that needs its rules first (§14.2).

```kotlin
/** Registered once per collection. The engine itself knows no entity. */
interface SyncCollection {
    val name: String
    val schema: Int                                             // `s` this app writes
    /** Current content in wire form, or null when the row does not exist. */
    suspend fun read(key: RawKey): WireRow?
    fun decode(row: ServerRow): Either<DecodeProblem, WireRow>
    /** Called in the applier's transaction with capture off. UPDATE, else INSERT; never INSERT OR REPLACE. */
    suspend fun applyUpsert(row: WireRow): ApplyResult          // Applied | MissingParent | Refused(reason)
    suspend fun applyDelete(key: RawKey): ApplyResult
    /** Only `rubrics` implements this; the default keeps the local content (§7.1). */
    fun merge(base: WireRow?, local: WireRow, server: WireRow): WireRow = local
}

interface SyncTransport {       // RtdbRestTransport today; Supabase / own server later
    suspend fun push(batch: FrozenBatch): PushOutcome           // Committed | Refused | Unclear
    suspend fun meta(): MetaOutcome                             // epoch, lastWrite, own ack
    suspend fun pull(since: Long, until: Long): PullOutcome
    fun doorbell(): Flow<Unit>                                  // SSE on meta/lastWrite
}
```

All storage calls are `suspend`; the code base already generates async queries (`generateAsync = true`). A new entity type = one `SyncCollection`, its triggers and its rules. The engine does not change.

### 5.2 Change capture by triggers (M10)

DAOs do not call the engine. Each synced table has three triggers (insert, update, delete) that mark the row's key as changed. This works for set-based statements (`INSERT … SELECT` for rosters, pruning, cascades) without listing the touched rows in Kotlin, and no future DAO method can forget it.

```sql
CREATE TRIGGER sync_criterion_grade_insert AFTER INSERT ON criterion_grade
WHEN (SELECT capture FROM sync_state) = 1
BEGIN
  UPDATE syncable SET status = 'PENDING'
   WHERE collection = 'criterionGrades' AND k1 = new.evaluation_id AND k2 = new.student_id AND k3 = new.criterion_id
     AND status = 'FAILED';
  INSERT INTO syncable (collection, k1, k2, k3, status, created_at)
  SELECT 'criterionGrades', new.evaluation_id, new.student_id, new.criterion_id, 'PENDING',
         CAST((julianday('now') - 2440587.5) * 86400000 AS INTEGER)
   WHERE NOT EXISTS (SELECT 1 FROM syncable
      WHERE collection = 'criterionGrades' AND k1 = new.evaluation_id AND k2 = new.student_id AND k3 = new.criterion_id
        AND status = 'PENDING');
END;
```

Points that are easy to get wrong:

- **`capture`** is a flag in the one-row table `sync_state`. It is 0 in local-only mode. The applier sets it to 0 and back to 1 inside its own transaction, so no other writer can ever see it off.
- **Do not write `INSERT OR IGNORE` in a trigger.** When the outer statement is `INSERT OR REPLACE` (grades, descriptors), SQLite applies *its* conflict policy inside the trigger. Hence `WHERE NOT EXISTS`.
- **`REPLACE` fires no delete trigger** unless `recursive_triggers` is on. That is harmless here, because the insert trigger marks the same key. It holds only for tables without children, which is the existing rule in the code.
- **Cascaded deletes do fire triggers**, checked with SQLite 3.55 on the desktop. S0 repeated this on Android API 29 and 36 and on the iOS simulator, the web SQLite spike on the web driver (§11.2).
- Triggers on `criterion`, `custom_level` and `descriptor` mark the **rubric**, not themselves.
- **SQLDelight observers:** cascades notify only the tables a statement names. The applier deletes children explicitly, child first, as `StudentDaoImpl.deleteStudent` does, and the engine notifies `syncable` itself after a commit.
- Trigger syntax must stay within SQLite 3.18.

Triggers need SQLite on every target. **Persistent SQLite on the web is therefore a prerequisite of sync**, not a later improvement.

### 5.3 Editors with a draft

The rubric editor saves a whole draft, which would silently undo a change that arrived while it was open. On save, the editor merges three ways: the rubric when it was opened, the draft, and the rubric now, with the same `merge` as §7.3. The class screen sends commands (add, remove, move) instead of a complete list.

## 6. Server layout and worker

### 6.1 Layout

```
/config/sync                      { pushEnabled, minWriteSchema, minReadSchema }
/accountState/{uid}               { deleting: <server ts> }          (§13.3)
/users/{uid}/
  meta/
    epoch                         1, written with the first push; raised only by admin scripts
    lastWrite                     doorbell
    acks/{deviceId}               { seq, batch, at, epoch }
    devices/{deviceId}            { name?, kind?, lastSeen }        for "on Windows"
    terms                         { v, at }                         accepted terms for students' data
  rows/{rowKey}                   { c, s, rev, updatedAt, deletedAt?, by, p1?, p2?, p3?, v: { … } }
```

`c` = collection, `s` = schema of this row, `by` = device id, `p1..p3` = row keys of the parents.

`devices/{deviceId}` names a device for the notices (`ux.md` §7): `name` ≤ 100 characters, `kind` ≤ 40, `lastSeen` = server time of the write. The worker reads it with `meta`, so it costs no extra request. Without a name the text is "on another device". A name can be personal, so the entry, unlike the ack, can be deleted. What an app writes by default is in `ux.md` §7; any further small field is decided in gradingscale2#119.

`terms` records that the account accepted the terms for students' data (Felix, 2027-01-01, gradingscale2#476): `v`, the version of the terms, and `at`, the server time. Nothing is synchronised before it exists (§9), and the first `epoch` cannot be written without it (§6.4). A higher version than the app's counts as accepted, and the app never rewrites an accepted version. It needs no extra request, because every look reads `meta`; it rings no doorbell and changes no row. It is deleted with `/users/{uid}` (§13.3), and a copy of the account holds it. A restore writes it back, with the `v` and `at` of the backup, only where the server has none; it is never replaced or invented. It is not `/shared/v1/terms`, the accepted sharing rules, which anonymous users have too.

**Why one `rows` node.** With one node per collection, a pull is about twelve GETs, and a batch that commits in between delivers children without their parents (M3). One node gives one query and one cursor, and the index needs no wildcard path. The price is that field validation for all collections sits in one rule, switched on `c`. The rules file is written by hand: a field name means the same type in every collection, so each field has one rule, and only the required fields and the parents depend on `c`. The golden rows of `core/domain` run through the rules in their tests, so format and rules cannot drift apart. S0 found no problem with this; should one appear, the fallback is one node per collection with every GET capped by `endAt = lastWrite`. The rest of this document stays valid in that case.

### 6.2 Key encoding (B1)

Student ids from migration 4 contain `/`, so raw ids cannot be keys. Each component is encoded on its own and then joined with `~`:

- `A–Z a–z 0–9 - _` stay as they are.
- Every other byte of the UTF-8 form becomes `!XX` (hex, upper case). `/` → `!2F`, `~` → `!7E`, `!` → `!21`.
- An empty component becomes `!`.

This is reversible. The collection prefix (`students~…`) also means that no key is a plain number, which avoids RTDB returning objects with keys `0, 1, 2…` as an array. Raw ids are stored in `v` as well. Encoded keys stay far below the RTDB limit of 768 bytes. That limit is on the whole path, not on one key: the keys along a path add up to 768 bytes at most. On the RTDB emulator (not measured on a real instance), with a 28-character uid, a row key in `/users/{uid}/rows/{key}/updatedAt` was accepted up to 722 characters; a longer field path under `v` leaves less. The codec today refuses only keys over 768, so gradingscale2#110 has to lower its limit. Golden tests use a database migrated from schema 4.

### 6.3 Full-field writes (B6)

- An upsert writes **every field the app knows**, with nulls and defaults written out (`encodeDefaults`, explicit nulls), and always `deletedAt: null`. Otherwise an old value or an old tombstone survives on the server.
- It writes field paths (`rows/K/v/name`), not the whole node, so fields that only a newer app knows survive.
- A tombstone replaces the whole node with the envelope. Pupil names and grades are gone from the live database at once. Only tombstones of `classes` and `rubrics` keep `v`, because an evaluation can need the class or rubric back (§7.2). It is the server's last living version. A class holds its name, a rubric its text; neither holds pupil data, unless the teacher typed a name into it. The rules refuse any other tombstone with content. A class or rubric tombstone without `v` is accepted too: a device with a damaged body sends none.
- The rubric content is **one JSON string** in `v/body`. RTDB drops empty lists and nulls and turns numeric keys into arrays; a string avoids all three, and rules can limit its length.

### 6.4 Rules sketch

The file in use, with its tests, is `firebase/database.rules.json` in `gradingscale2`; the block below is the same JSON without `/shared`. S0 ran an earlier version on a real test instance (§11.2); everything added by gradingscale2#108 was exercised on the emulator only; the test instance has the file since 2026-12-27 (see below).

```json
{
  "rules": {
    "config": { "sync": { ".read": "auth != null" } },
    "accountState": {
      "$uid": {
        ".read": "auth != null && auth.uid === $uid",
        ".write": "auth != null && auth.uid === $uid && !data.exists() && newData.child('deleting').val() === now",
        ".validate": "newData.getPriority() === null",
        "deleting": { ".validate": "newData.getPriority() === null && newData.isNumber()" },
        "$other": { ".validate": false }
      }
    },
    "users": {
      "$uid": {
        ".read": "auth != null && auth.uid === $uid && auth.token.firebase.sign_in_provider !== 'anonymous' && (auth.token.firebase.sign_in_provider !== 'password' || auth.token.email_verified === true)",
        ".write": "auth != null && auth.uid === $uid && !newData.exists() && root.child('accountState/' + $uid + '/deleting').exists()",
        "meta": {
          "epoch": {
            ".write": "auth != null && auth.uid === $uid && auth.token.firebase.sign_in_provider !== 'anonymous' && (auth.token.firebase.sign_in_provider !== 'password' || auth.token.email_verified === true) && !root.child('accountState/' + $uid).exists() && !data.exists() && newData.val() === 1 && newData.parent().child('terms').exists()",
            ".validate": "newData.getPriority() === null"
          },
          "lastWrite": {
            ".write": "auth != null && auth.uid === $uid && auth.token.firebase.sign_in_provider !== 'anonymous' && (auth.token.firebase.sign_in_provider !== 'password' || auth.token.email_verified === true) && newData.exists() && !root.child('accountState/' + $uid).exists()",
            ".validate": "newData.getPriority() === null && newData.val() === now"
          },
          "terms": {
            ".write": "auth != null && auth.uid === $uid && auth.token.firebase.sign_in_provider !== 'anonymous' && (auth.token.firebase.sign_in_provider !== 'password' || auth.token.email_verified === true) && newData.exists() && !root.child('accountState/' + $uid).exists()",
            ".validate": "newData.getPriority() === null && newData.child('at').val() === now && newData.child('v').isNumber() && (!data.exists() || newData.child('v').val() > data.child('v').val())",
            "v": { ".validate": "newData.getPriority() === null && newData.isNumber() && newData.val() >= 1 && newData.val() % 1 === 0" },
            "at": { ".validate": "newData.getPriority() === null" },
            "$other": { ".validate": false }
          },
          "acks": {
            "$device": {
              ".write": "auth != null && auth.uid === $uid && auth.token.firebase.sign_in_provider !== 'anonymous' && (auth.token.firebase.sign_in_provider !== 'password' || auth.token.email_verified === true) && newData.exists() && !root.child('accountState/' + $uid).exists()",
              ".validate": "newData.getPriority() === null && $device.length <= 128 && $device.matches(/^[A-Za-z0-9_-]*[A-Za-z_-][A-Za-z0-9_-]*$/) && newData.child('at').val() === now && newData.child('seq').isNumber() && (!data.exists() || newData.child('seq').val() > data.child('seq').val()) && newData.child('epoch').val() === newData.parent().parent().child('epoch').val()",
              "seq": { ".validate": "newData.getPriority() === null && newData.isNumber() && newData.val() >= 1 && newData.val() % 1 === 0" },
              "batch": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 128" },
              "at": { ".validate": "newData.getPriority() === null" },
              "epoch": { ".validate": "newData.getPriority() === null" },
              "$other": { ".validate": false }
            }
          },
          "devices": {
            "$device": {
              ".write": "auth != null && auth.uid === $uid && auth.token.firebase.sign_in_provider !== 'anonymous' && (auth.token.firebase.sign_in_provider !== 'password' || auth.token.email_verified === true) && !root.child('accountState/' + $uid).exists()",
              ".validate": "newData.getPriority() === null && $device.length <= 128 && $device.matches(/^[A-Za-z0-9_-]*[A-Za-z_-][A-Za-z0-9_-]*$/) && newData.child('lastSeen').val() === now",
              "name": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 100" },
              "kind": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 40" },
              "lastSeen": { ".validate": "newData.getPriority() === null" },
              "$other": {
                ".validate": "newData.getPriority() === null && (newData.isNumber() || newData.isBoolean() || (newData.isString() && newData.val().length <= 1000))"
              }
            }
          }
        },
        "rows": {
          ".indexOn": ["updatedAt"],
          "$key": {
            ".write": "auth != null && auth.uid === $uid && auth.token.firebase.sign_in_provider !== 'anonymous' && (auth.token.firebase.sign_in_provider !== 'password' || auth.token.email_verified === true) && newData.exists() && !root.child('accountState/' + $uid).exists() && root.child('config/sync/pushEnabled').val() !== false",
            ".validate": "newData.getPriority() === null && $key.matches(/^((gradeScales|grades|rubrics|classes|students|evaluations)~(!|([A-Za-z0-9_-]|![0-9A-F]{2})+)|(classMembers|rosterRows)~(!|([A-Za-z0-9_-]|![0-9A-F]{2})+)~(!|([A-Za-z0-9_-]|![0-9A-F]{2})+)|criterionGrades~(!|([A-Za-z0-9_-]|![0-9A-F]{2})+)~(!|([A-Za-z0-9_-]|![0-9A-F]{2})+)~(!|([A-Za-z0-9_-]|![0-9A-F]{2})+))$/) && $key.beginsWith(newData.child('c').val() + '~') && newData.hasChildren(['c', 's', 'rev', 'updatedAt', 'by']) && newData.child('updatedAt').val() === now && newData.child('rev').val() === (data.exists() ? data.child('rev').val() : 0) + 1 && newData.parent().parent().child('meta/epoch').exists() && newData.child('s').isNumber() && (!data.exists() || newData.child('s').val() >= data.child('s').val()) && (!root.child('config/sync/minWriteSchema').exists() || newData.child('s').val() >= root.child('config/sync/minWriteSchema').val()) && newData.parent().parent().child('meta/lastWrite').val() === now && newData.parent().parent().child('meta/acks/' + newData.child('by').val() + '/at').val() === now && ((newData.child('deletedAt').val() === now && (!newData.child('v').exists() || newData.child('c').val() === 'classes' || newData.child('c').val() === 'rubrics')) || (!newData.child('deletedAt').exists() && newData.child('v').exists() && (newData.child('c').val() === 'grades' ? (newData.hasChildren(['p1']) && newData.child('p1').val().beginsWith('gradeScales~')) : newData.child('c').val() === 'evaluations' ? (newData.hasChildren(['p1', 'p2']) && newData.child('p1').val().beginsWith('rubrics~') && newData.child('p2').val().beginsWith('classes~')) : newData.child('c').val() === 'classMembers' ? (newData.hasChildren(['p1', 'p2']) && newData.child('p1').val().beginsWith('classes~') && newData.child('p2').val().beginsWith('students~') && $key === 'classMembers~' + newData.child('p1').val().replace('classes~', '') + '~' + newData.child('p2').val().replace('students~', '')) : newData.child('c').val() === 'rosterRows' ? (newData.hasChildren(['p1', 'p2']) && newData.child('p1').val().beginsWith('evaluations~') && newData.child('p2').val().beginsWith('students~') && $key === 'rosterRows~' + newData.child('p1').val().replace('evaluations~', '') + '~' + newData.child('p2').val().replace('students~', '')) : newData.child('c').val() === 'criterionGrades' ? (newData.hasChildren(['p1', 'p2', 'p3']) && newData.child('p2').val().beginsWith('evaluations~') && newData.child('p3').val().beginsWith('students~') && newData.child('p1').val() === 'rosterRows~' + newData.child('p2').val().replace('evaluations~', '') + '~' + newData.child('p3').val().replace('students~', '') && $key.beginsWith('criterionGrades~' + newData.child('p2').val().replace('evaluations~', '') + '~' + newData.child('p3').val().replace('students~', '') + '~')) : true) && (!newData.child('p1').exists() || (newData.parent().child(newData.child('p1').val()).exists() && !newData.parent().child(newData.child('p1').val() + '/deletedAt').exists())) && (!newData.child('p2').exists() || (newData.parent().child(newData.child('p2').val()).exists() && !newData.parent().child(newData.child('p2').val() + '/deletedAt').exists())) && (!newData.child('p3').exists() || (newData.parent().child(newData.child('p3').val()).exists() && !newData.parent().child(newData.child('p3').val() + '/deletedAt').exists()))))",
            "c": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().matches(/^[A-Za-z]+$/)" },
            "s": { ".validate": "newData.getPriority() === null && newData.isNumber() && newData.val() >= 1 && newData.val() % 1 === 0" },
            "rev": { ".validate": "newData.getPriority() === null" },
            "updatedAt": { ".validate": "newData.getPriority() === null" },
            "deletedAt": { ".validate": "newData.getPriority() === null" },
            "by": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().matches(/^[A-Za-z0-9_-]+$/)" },
            "p1": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 768 && newData.val().matches(/^[A-Za-z0-9_!~-]+$/)" },
            "p2": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 768 && newData.val().matches(/^[A-Za-z0-9_!~-]+$/)" },
            "p3": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 768 && newData.val().matches(/^[A-Za-z0-9_!~-]+$/)" },
            "v": {
              ".validate": "newData.getPriority() === null && (newData.parent().child('c').val() === 'gradeScales' ? newData.hasChildren(['id', 'name', 'totalPoints', 'sortKey']) : newData.parent().child('c').val() === 'grades' ? newData.hasChildren(['id', 'name', 'percentage', 'scaleId', 'sortKey']) : newData.parent().child('c').val() === 'rubrics' ? newData.hasChildren(['id', 'body', 'sortKey']) : newData.parent().child('c').val() === 'classes' ? newData.hasChildren(['id', 'name', 'archived', 'sortKey']) : newData.parent().child('c').val() === 'students' ? newData.hasChildren(['id', 'name', 'sortKey']) : newData.parent().child('c').val() === 'classMembers' ? newData.hasChildren(['classId', 'studentId', 'position']) : newData.parent().child('c').val() === 'evaluations' ? newData.hasChildren(['id', 'rubricId', 'name', 'classId', 'sortKey']) : newData.parent().child('c').val() === 'rosterRows' ? newData.hasChildren(['evaluationId', 'studentId', 'position', 'leftClass']) : newData.parent().child('c').val() === 'criterionGrades' ? newData.hasChildren(['evaluationId', 'studentId', 'criterionId', 'levelKey']) : false)",
              "id": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 1000" },
              "name": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 1000" },
              "scaleId": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 1000" },
              "classId": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 1000" },
              "studentId": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 1000" },
              "evaluationId": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 1000" },
              "rubricId": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 1000" },
              "criterionId": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 1000" },
              "levelKey": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 1000" },
              "sourceShareId": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 1000" },
              "totalPoints": { ".validate": "newData.getPriority() === null && newData.isNumber() && newData.val() > 0" },
              "percentage": { ".validate": "newData.getPriority() === null && newData.isNumber() && newData.val() >= 0 && newData.val() <= 1" },
              "exactPercent": { ".validate": "newData.getPriority() === null && newData.isNumber() && newData.val() >= 0 && newData.val() <= 1" },
              "position": { ".validate": "newData.getPriority() === null && newData.isNumber() && newData.val() % 1 === 0" },
              "sortKey": { ".validate": "newData.getPriority() === null && newData.isNumber() && newData.val() % 1 === 0" },
              "archived": { ".validate": "newData.getPriority() === null && newData.isBoolean()" },
              "leftClass": { ".validate": "newData.getPriority() === null && newData.isBoolean()" },
              "body": {
                ".validate": "newData.getPriority() === null && newData.parent().parent().child('c').val() === 'rubrics' && newData.isString() && newData.val().length <= 1000000"
              },
              "$other": {
                ".validate": "newData.getPriority() === null && (newData.isNumber() || newData.isBoolean() || (newData.isString() && newData.val().length <= 1000))"
              }
            },
            "$other": { ".validate": false }
          }
        }
      }
    }
  }
}
```

The `meta/terms` node and the `terms` condition of `epoch` are those of gradingscale2#476 (2027-01-01): not deployed anywhere when this was written.

What they enforce:

- no first upload without the accepted terms: `epoch` is written with the first push and needs `meta/terms`, and a row needs `epoch`;
- the accepted version only goes up, and its time is the server's;
- a row write is always accompanied by the ack and the doorbell;
- the ack and the doorbell cannot be deleted (`newData.exists()`). `.validate` does not run on a delete, so without it a client could delete its own ack, and a burnt batch (§4.2) was then accepted (S0);
- `rev` goes up by exactly one, so a write based on an old state is refused;
- an app cannot overwrite a row of a newer schema;
- a child needs living parents, so grades of a deleted student cannot appear (M1);
- a client cannot hard-delete a row, only write a tombstone; the whole tree can go only after the deletion marker;
- anonymous users, and email accounts with an unconfirmed address, have no access to `/users`. The public tree `/shared`, which they can write, has its own rules (`sharing.md` §4).

The rubric unit hides criteria from the rules, so a grade for a removed criterion is accepted by the server and handled in §7.4.

**What a row may hold** (gradingscale2#108):

| Part | Rule |
|---|---|
| Key | one of the nine collections (§5.1) with its number of parts, encoded as in §6.2. A new collection needs a rule first |
| Envelope | only the fields of §6.1. `c` is the collection of the key, `s` a whole number ≥ 1, `by` and `p1`–`p3` stay inside the key alphabet, so none can point below another row. `p1`–`p3` ≤ 768 characters, on a tombstone too |
| Parents | every parent of §5.1, each of the right collection. Where the key is built from parents (`classMembers`, `rosterRows`, `criterionGrades`), they are the ones in the key |
| `v`, known fields | every field the app writes is required (`exactPercent` and `sourceShareId` may be missing) and typed. Texts ≤ 1,000 characters, a rubric `body` ≤ 1,000,000, fractions 0–1, `totalPoints` > 0, `position` and `sortKey` whole (no sign or range) |
| `v`, unknown fields | a number, a boolean or a text ≤ 1,000 is accepted, so a new optional field needs no rules change (§14.2) |
| Tombstone | no `v`, except in `classes` and `rubrics`, where a kept `v` is complete and `v` may also be missing |
| Epoch | a row needs `meta/epoch`. A burn or a doorbell alone does not |

The other nodes: an ack has only its four fields and a device id of at most 128 characters that is not a plain number; a device entry (§6.1) has a limit per field; the deletion marker holds only its time; `terms` holds only `v`, a whole number ≥ 1, and `at`. No node takes an RTDB priority: it is stored beside a value, in any size, and `$other` does not see it.

**The email address must be confirmed before sync starts** (README, "Decided"), and the server holds that for every client. An email account whose token does not say `email_verified: true` can neither read nor write `/users`. Google and Apple accounts do not depend on the claim. Reading is refused too: otherwise `GET meta` would work and the push would not, and §4.3 would look for a bad row and mark every row `FAILED`. For such an account sync stays locked, in both directions, until the address is confirmed; the local data stays as it is. After confirming, the app needs a **new token** (forced refresh), because the old one says "not confirmed" for up to an hour. Deleting the account does not need a confirmed address (§13.3).

**The stop switch** (`pushEnabled: false`) stops **all row writes**. An ack, the doorbell, a device entry and account deletion still work; none of them changes a row.

**What the rules do not check:**

- The parents are checked by `p1`–`p3`, **not by the ids in `v`**: a grade with a living `p1` whose `v.scaleId` names a deleted scale is accepted. The same holds for the ids in `v` against the key. The decoder compares key and ids and reports a mismatch.
- The JSON inside `body`, and how many rows, devices or unknown fields an account stores.
- `s` counts per collection, but `minWriteSchema` is one number for all. Before any `s` is raised above 1, either all collections rise together or the minimum becomes one per collection. Otherwise the gate also refuses up-to-date apps.

**Before the deploy to the real instance** (owner gradingscale2#108):

- Decide whether a class tombstone must keep its name (gradingscale2#110, #113). Today both are accepted. A rubric tombstone cannot be required to keep its content (§6.3).
- The test instance runs the rules of `gradingscale2` as of 2026-12-27, with `/config/sync/pushEnabled` and `/config/sharing/enabled` set to `false`: the server accepts its size, the length of the expressions and the nested groups in the key pattern. Only signed-out requests were tried there (all refused). These were measured on the emulator only: `replace`, `beginsWith`, `%`, `getPriority()`, text lengths, the email clause with real tokens, and how long 500 rows take (about twice as long as before on the emulator).
- On the real instance Felix first sets `/config/sync/pushEnabled` to `false`: a missing switch means "on".
- Rules are published only with `node deployRules.mjs --env development|production` in `gradingscale2/firebase/review`, which names one instance (gradingscale2#374). A plain `firebase deploy` could reach the default instance, which the published app reads. Production needs Felix's OK each time.

The points for `/shared` are closed (gradingscale2#126); what is left before the deploy to the real instance is in `sharing.md` §4.

### 6.5 The worker

One worker per signed-in account. On Android and iOS it runs while the app is in the foreground, plus one final push on the way to the background (`beginBackgroundTask` / expedited work). On the web, one tab holds a Web Lock and syncs.

```
wake on: local change (debounce 1.5 s) | doorbell | connectivity back | "Sync now" | timer (10 min)

1. RESOLVE  a batch in flight? settle it first (§4.2). Not reachable → backoff, stop here.
2. META     GET meta + /config/sync → epoch, schema gates, pushEnabled, T = lastWrite
3. PULL     GET rows, orderBy updatedAt, startAt cursor − 10 s, endAt T → apply (§7)
4. PUSH     drop no-ops, freeze up to 500 rows / 1 MB, PATCH, GET meta → confirm; repeat until nothing is pending
```

- **Pull now runs before push** (v0.3 had it the other way round). Merging then happens before sending, refusals become rare, and a local delete sees what other devices added first (§7.2).
- **Cursor:** the largest `updatedAt` received. The 10 s overlap covers timestamps out of commit order (S0 saw none: the server stamps at commit, §11.2); rows whose `rev` is already known are skipped. A parked row does not hold the cursor back, because its content is stored locally.
- **First download** is paged (2,000 rows). A page boundary may separate a child from its parent; parking covers that.
- **Batch order:** if everything pending fits in one `PATCH`, it goes as one. Otherwise upserts go parent-first and tombstones child-first, so every prefix is valid on its own.
- **Backoff:** 2 s doubling to 5 min, reset by connectivity or "Sync now".
- **SSE** has its own Ktor client without cache and request timeout. Without SSE on a target: pull every 30 s in the foreground. S0 adds:
  - The request must accept `text/event-stream` **only**. With the `*/*` that Ktor adds, the server answers plain JSON and no stream.
  - `socketTimeoutMillis = 60_000`: OkHttp's default ends a quiet stream after 10 s, before the keep-alive (every 30 s). The web engine ignores this timeout, so the web needs its own 70 s watchdog. iOS ends a silent stream after about 60 s by itself.
  - **Reconnect on every end of the stream**: a normal return, an error, or a `CancellationException` that the worker's own cancellation did not cause.
  - `auth_revoked` (the token expired): open a new stream with a fresh token. `cancel`: the rules no longer let this token read.

## 7. Applying server rows

One local transaction per pull: `capture = 0` → apply rows → `capture = 1` → reconcile (§7.4) → advance the cursor.

### 7.1 Merge rules

No batch is in flight at this point (§4.1), so a row is either clean or dirty. Rows with `rev ≤ sync_row.rev` are skipped.

| Local row | Server row | Action |
|---|---|---|
| clean | upsert | apply (UPDATE, else INSERT) |
| clean | tombstone | delete locally, children first (exceptions in §7.2) |
| dirty, exists | upsert | keep the local content, store the new `rev`; the next push wins. `rubrics`: merge (§7.3) |
| dirty, exists | tombstone | **delete wins** (Q-E, §12; exceptions in §7.2): delete locally, syncable → `DISCARDED`, notice |
| dirty, deleted | upsert | stays deleted; store the new `rev`; the tombstone is pushed (exceptions in §7.2) |
| dirty, deleted | tombstone | nothing to do; drop the syncable |

When a tombstone deletes a parent, its dirty children are lost too: their syncables become `DISCARDED` and are counted in the same notice ("3 grades not applied, Lena was deleted on another device"). Exception: a class or rubric that an evaluation uses comes back (§7.2). Children that exist on the server without a living parent get tombstones, so no pupil data is left behind. An evaluation is the exception: it is never deleted because its class or rubric is (§7.2).

**Example, the same grade on two devices:** the phone (offline) sets *Lena · Grammar = 3*. The laptop sets *2* and syncs (rev 4). The phone comes online and pulls rev 4. Its row is dirty, so it keeps 3 and remembers rev 4. It pushes rev 5 = 3, and the laptop receives 3. Both show **3**, no dialog.

### 7.2 The applier never gets stuck (B4)

- **Foreign keys stay immediate, not deferred.** With deferred keys one bad row makes the final COMMIT fail, and with it the whole round. Checked in SQLite: the error then appears only at COMMIT, and releasing a savepoint does not reveal it.
- Each row is checked before writing (decodes, parent exists). If SQLite still refuses it, only that statement fails. The rubric unit needs several statements, so it runs inside a `SAVEPOINT`.
- A row that cannot be applied goes to **`sync_parked`** with its full content and a reason. The round continues.

| Reason | Tried again |
|---|---|
| `MISSING_PARENT` | every round; dropped when the parent is deleted. An evaluation is not dropped for a deleted class or rubric (§7.2) |
| `UNDECODABLE` (value or collection from a newer app) | after an app update; until then a local edit of the same row is kept but not pushed |
| `REFUSED` (constraint) | when a newer version of the row arrives; reported in diagnostics without content |

**References that need an explicit decision** (without a cascade, except `evaluation.rubric_id`):

- **`evaluation.class_id`.** The app refuses to delete a class that has evaluations. Two devices can still produce that: A deletes class C, which has no evaluations, while B, offline, creates an evaluation in it. Decided (Q-E, §12): the class **comes back**: a device that has a living evaluation and receives the class tombstone keeps the class and pushes it again, together with its members and the evaluation. A device that receives the evaluation without having the class restores the class from the server (its tombstone keeps the name) and rebuilds the members from the evaluation's roster. Deleting the class would otherwise delete an evaluation with grades that nobody chose to delete. Since 2026-12-27 the app no longer offers to delete a class (classes are only archived, [gradingscale2#269](https://github.com/felix-leyva/gradingscale2/issues/269)), except as the Undo right after creating one, so this case is a safety net.
- **`evaluation.rubric_id`** has a cascade, but the same rule holds for rubrics (Felix, 2026-12-31): the app refuses to delete a rubric that has evaluations ([gradingscale2#399](https://github.com/felix-leyva/gradingscale2/issues/399)), and one that was deleted while another device had an evaluation with it **comes back** with the evaluation and its grades (built in [gradingscale2#407](https://github.com/felix-leyva/gradingscale2/issues/407)). The tombstone carries `v`, the server's last living version (§6.3). A device that stores an evaluation of the rubric takes `v` over like any pulled version, so an unsent edit is merged with it, keeps the rubric and sends it again. A device without the rubric that gets a living evaluation writes `v`, takes the evaluation and sends the rubric. A rubric without an evaluation stays deleted. An evaluation is never deleted because its rubric is: if nobody here knows the content, it waits. The rows of a deleted pupil go also while the evaluation waits. Known limits:
  - If no tombstone and no device has the content, the evaluation waits, no screen shows it, and it holds grades until the pupil or the account is deleted or the rubric is sent again.
  - "One per grade" levels are missing if the scale was deleted too and no device that still has both rubric and scale syncs again.
  - A rubric that came back stays when its evaluation is deleted later.
  - If the server refuses the deletion of an evaluation but takes that of its rubric, a device that still has the evaluation brings the rubric back.
  - If rubric and evaluation come in two pulls, the device that deleted the rubric is not told (`ux.md` §7).
- **`rubric.grade_scale_id`** has no foreign key, and deleting a scale in use is allowed: `DeleteGradeScaleUseCaseImpl` first copies its levels into the rubrics. The applier must do the same **before** it applies a scale tombstone, because B may have created a rubric on that scale that A did not know. The copy is recorded as a change.
- **`criterion_grade.level_key`** has no foreign key. A grade whose level no longer exists is kept and shown as "level no longer exists"; it is not deleted. Exception: a grade with an exact percentage keeps counting and shows the level that percentage has now (Felix, 2026-12-29, `ux.md` §7).

### 7.3 The rubric as one unit (B5)

Sibling weights must sum to 1, and `Rubric.init` throws otherwise. If criteria were separate rows, two devices editing weights would produce a sum ≠ 1 and crash every device on reading. So rubric, criteria, levels and descriptors travel together in one row with one `rev`.

The price is that two devices editing the same rubric offline now conflict as a whole. Decided (Q-R, §12): the second device to sync merges by part, using the last synced version (`sync_row.body`) as base:

| Part | Changed on one side | Changed on both |
|---|---|---|
| name, subject, scale + level mode + levels, draft flag | take the change | the later sync wins, per part |
| criteria tree including weights and order | take the change | the later sync wins **for the whole tree** |
| each descriptor | take the change | the later sync wins, per descriptor |

The tree is never mixed, so the weights always come from one device and are valid. Scale, level mode and levels form one part, since they only make sense together. Descriptors of criteria or levels that no longer exist are dropped. The result is validated before it is written; if it is invalid, the local version is kept.

**Reading must not throw.** Even so, a wrong row can exist (a bug, an old version). The mapper validates before it builds a `Rubric` and returns the rubric as damaged instead of failing the whole list. Today `RubricDbMapper` handles an unknown level mode this way, but not wrong weights. The same goes for `GradeScale` (`totalPoints > 0`).

### 7.4 Reconcile pass (B5)

Some rules span several rows, and each device applied them without knowing the other's change. After applying, and in the same transaction, with capture **on** so that repairs are synced:

1. **Rosters**, for each class whose members or evaluations changed: roster = class members ∪ graded leavers, the rule `RosterSyncSql` already implements. Missing members are added, ungraded leavers removed, graded leavers marked `left_class`.
2. **Grades**, for each changed rubric: a grade on a criterion that is gone or no longer a leaf. Also for each evaluation that got another rubric: its grades on the old one (gradingscale2#427).
   - The local user removed the criterion in the editor: deleted, as today.
   - The criterion was lost in a merge (§7.3), or a pull removed it while this device had **unsent** grades on it: the device that notices sets the grades aside in `sync_parked` (`LOST_CRITERION`) and shows a notice. They are not deleted silently.
   - The same rules hold for an evaluation that got another rubric in a pull. The grades of the old rubric are listed under its name, also if it is deleted in the same pull. Clean grades that the other device deleted with the change are not listed: the teacher decided that there.
   - A grade that arrives from the server **waits while its evaluation has an unsent change here**, as it does while its rubric has one. This device still has the old rubric for that evaluation, so it cannot tell yet whether the criterion exists, and a tombstone would delete the grade on every device. A change that the server refused holds the grade until the teacher tries again or saves a version that the server takes.
   - **Known limit:** evaluations are merged as whole rows. A rename made offline therefore sends the old rubric again and undoes a change of rubric made on another device. The old grades that the other device deleted are then gone without a notice, and those on the new rubric end among the grades set aside. A rename is an everyday action, so an evaluation must not get another rubric under its id before this is solved. No screen changes the rubric of an evaluation, and the first sign-in gives an evaluation that would move to another rubric under an id of the account a new id, also if the account has deleted it (§9). Two rare cases remain there: the account's row cannot be decoded (malformed), or the account does not know the evaluation while another device has it unsent.
3. **Orphans:** children of a deleted parent get tombstones, except an evaluation whose class or rubric is deleted, and what belongs to it (§7.2). Rows of a deleted pupil get them also then.

The pass must be idempotent (a second run changes nothing) and give the same result on every device. Additions are therefore made in a fixed order (student `sort_key`, then id). Two devices that add the same roster row write the same key, so they converge.

## 8. Deletes without UI glitches (point 7)

- A local delete removes the row and its children in one transaction, and the triggers mark them in the same transaction.
- A pull cannot bring the row back while its syncable is unsent (§7.1).
- Confirmation does not touch the entity tables, so nothing flickers.
- **Undo** is a normal write that restores the rows. If the delete was not sent yet, the content equals the last synced hash and nothing is sent. If it was, the upsert revives the row, because it writes `deletedAt: null`.
- A delete from another device arrives as tombstones and is applied in one transaction.

## 9. Modes (point 8)

```kotlin
sealed interface SyncMode {
    data object LocalOnly : SyncMode                             // never signed in: capture = 0
    data class Account(val uid: String) : SyncMode               // capture = 1, worker runs
    data class Detached(val uid: String) : SyncMode              // signed out, "keep a copy": capture = 1, worker stopped
}
```

The mode is stored in the same database as the data, so "whose data is this?" cannot get out of step. While in `Account`, the worker can be paused for one of these reasons, and local work always continues: sign-in expired, app too old, writing paused by us, account deleted.

**Signing in (M5)**

**Terms first** (Felix, 2027-01-01, gradingscale2#476). Before a database is given to an account, that account must have accepted the terms for students' data (`meta/terms`, §6.1). Until then nothing of the table below happens: nothing is uploaded, downloaded or removed, and the database keeps its owner and mode. The one thing written is the acceptance itself, on the server, when the person accepts.

- A database that already belongs to this account resumes without a question, and a second device finds the acceptance in `meta`.
- Both sides have data: the terms first, then the question of the table.
- Another account's data on the device: that question first (default go back); after "replace", the terms of the account that signed in, and only then is the data replaced.
- An email account with an unconfirmed address waits for the confirmation first. Offline, the look fails as before. A deleted and remade account has a new uid and is asked again.

| Device state | Account | What happens |
|---|---|---|
| `LocalOnly`, no own data | any | download |
| `LocalOnly`, own data | empty | upload everything |
| `LocalOnly`, own data | has data | ask: merge / use the account's data / cancel |
| `Detached`, same uid | any | **resume**: revs and dirty marks are still there, so this is a normal sync. Not a new adoption |
| `Detached`, **other** uid | any | the device's data belongs to someone else. Default (preselected): **go back**, so unsynced changes are not lost. The other choice removes it and uses the new account's data. Never merged |

- **"Own data"** means rows the user created or changed. Untouched seeded scales do not count, and neither do tombstones on the server. Neither does the preinstalled example rubric while it is unchanged and no evaluation on that side uses it (gradingscale2#395). For such an example on the device the account decides: its version replaces it; if the account has rows (tombstones count here) but no example, or one this app cannot fully read, it is removed from the device, and what can be read of the account's comes with the download (removing it when the account has none was chosen by the project coordinator, 2026-12-31, and is not yet confirmed by Felix); if the account has no rows at all, it stays and is uploaded. If only the account's example is unchanged and unused, the device's is kept and sent.
- **Merging** marks every local row as dirty. If a key exists on both sides without a known rev:
  - same content → nothing to do;
  - local is an untouched seed → the server's version is taken;
  - server is the untouched seed → the local version is pushed;
  - both changed → the server keeps the key, and the local version is saved as a copy with a new id. What points at it follows: the evaluations of a copied rubric move to the copy. An evaluation that then differs from the account's in its rubric, its class or a grade is a copy with a new id too, with its roster and grades;
  - deleted in the account → the local version comes back under its key. **Exception:** an evaluation whose rubric moved to another id (to a copy, or to the equal rubric of the account) gets a new id, with its roster and grades. Under the old id it would change its rubric on a device that still has it, and a rename waiting there would undo that and lose grades (§7.4, gradingscale2#427).
- **Deduplication** follows the decided list: only identical grade scales and items with the same `source_share_id`. References in rubrics are moved to the scale that stays.

**Signing out:** push what is pending if online, show the count of unsent changes, then *keep a copy* (preselected, → `Detached`) or *remove data from this device*.

Anonymous Firebase users read the public catalogue and can **share** (Felix, 2026-12-26, [`sharing.md`](sharing.md)); they are still not a sync identity and have no access to `/users`. Signing in keeps the anonymous session; the app hands its shares over to the account once the local data is the account's (`sharing.md` §3).

## 10. Local tables

```sql
CREATE TABLE syncable (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  collection TEXT NOT NULL,
  k1 TEXT NOT NULL, k2 TEXT NOT NULL DEFAULT '', k3 TEXT NOT NULL DEFAULT '',  -- raw ids; encoded in Kotlin
  status TEXT NOT NULL,
  batch_id TEXT,                    -- set while frozen
  sent_rev INTEGER, sent_hash TEXT, -- set while frozen; copied to sync_row on CONFIRMED
  last_error TEXT,
  created_at INTEGER NOT NULL       -- device clock; display only
);
CREATE INDEX idx_syncable_key ON syncable(collection, k1, k2, k3);
CREATE INDEX idx_syncable_status ON syncable(status);

CREATE TABLE sync_batch (           -- at most one row: the batch in flight
  id TEXT PRIMARY KEY NOT NULL, seq INTEGER NOT NULL, body TEXT NOT NULL,
  ever_unknown INTEGER NOT NULL DEFAULT 0, attempts INTEGER NOT NULL DEFAULT 0, next_attempt_at INTEGER
);
CREATE TABLE sync_row (             -- what we know about the server's version
  collection TEXT NOT NULL, k1 TEXT NOT NULL, k2 TEXT NOT NULL DEFAULT '', k3 TEXT NOT NULL DEFAULT '',
  rev INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0,
  hash TEXT,                        -- of the canonical wire content
  body TEXT,                        -- rubrics (also the base of the three-way merge) and classes: their tombstone carries it (§6.3)
  PRIMARY KEY (collection, k1, k2, k3)
);
CREATE TABLE sync_parked (
  row_key TEXT PRIMARY KEY NOT NULL, rev INTEGER NOT NULL, body TEXT NOT NULL, reason TEXT NOT NULL, app_version TEXT NOT NULL
);
CREATE TABLE sync_state (           -- exactly one row
  only_row INTEGER PRIMARY KEY NOT NULL CHECK (only_row = 1),
  capture INTEGER NOT NULL DEFAULT 0,
  mode TEXT NOT NULL DEFAULT 'LOCAL_ONLY', uid TEXT, device_id TEXT,
  next_seq INTEGER NOT NULL DEFAULT 1, epoch INTEGER, cursor INTEGER NOT NULL DEFAULT 0, last_synced_at INTEGER
);
```

**Changes to the entity tables, shipped before sync:**

- **Sort key (M11).** Lists are ordered by `rowid`, which differs per device; two students with the same name could swap places. New column `sort_key INTEGER NOT NULL DEFAULT 0` on `grade_scale`, `grade`, `rubric`, `school_class`, `student` and `evaluation`, filled from `rowid`; new rows use the creation time in ms. Order: `sort_key, id`. It is a synced field.
- **Deterministic ids for seeded scales (B2).** Today the ten seeded scales have ids `"0".."9"` and random grade ids. A migration maps them to fixed ids for scale and grades and rewrites `rubric.grade_scale_id`, `criterion_grade.level_key`, `descriptor.level_key` and `custom_level.id`. The generator uses the same ids. Seeding happens **once per install**, never because the table is empty, and never in `Account` mode.
- **`source_share_id`** on `grade_scale` and `rubric` (see [`sharing.md`](sharing.md) §5).

## 11. Testing

### 11.1 Test levels

- **`commonTest`:** engine logic against `FakeTransport`, an in-memory server with the same rules. It must model bare 401 refusals, responses lost after the commit, late duplicates, paging, and numeric keys as arrays.
- **`jvmTest`:** everything that needs SQL: triggers per DAO method, applier, migrations, and two or three engines on their own databases.
- **Emulator (CI):** the *same* transport contract tests run against `FakeTransport` and the RTDB emulator, so the fake cannot drift. Plus the rules tests.
- **Property test:** random edits, deletes, crashes and offline periods on N devices. At the end all devices have the same tables, nothing is dirty, every rubric loads, and every roster equals members ∪ graded leavers. It must include the cases of B4 and B5: weights edited twice, student added while an evaluation is created, class deleted while used, rubric deleted while used, criterion split while graded, scale deleted while used.

### 11.2 Spike S0: what had to be proven

Run on 2026-12-26 (gradingscale2#94). **Emulator**: RTDB emulator 4.11.2, the rules tests in `firebase/` of `gradingscale2`, run by its CI. **Real**: a test instance in `europe-west1`, with anonymous users only: anonymous refusals under the unmodified rules, signed-in behaviour with the clause that refuses anonymous users replaced by `true`. **Probes**: throwaway code with Ktor 3.6.1 and the app's SQLDelight drivers, on the desktop, Android emulators (API 29, 36), an iOS simulator and browsers.

| Assumption | Result | How measured |
|---|---|---|
| Rules see all paths of one `PATCH` merged, and one `now` for all | ✔ | emulator, real |
| One refused row refuses the whole `PATCH` | ✔ | emulator, real |
| Child and parent created (or revived) in the same `PATCH` | ✔ | emulator, real |
| Stale `rev`, repeated `seq`, wrong epoch, missing ack → refused | ✔ | emulator, real |
| After a burn, a late batch is refused and `ack.batch` keeps its value | ✔ after a rules change (§6.4) | emulator, real |
| Upsert without `deletedAt: null` keeps the tombstone (B6) | ✔ it does; the final rules refuse such a write | emulator |
| Overlapping paths in one `PATCH` | ✔ 400 | emulator, real |
| `~` and `!` in keys; numeric keys come back as an array | ✔ both | emulator, real |
| Tree deletion only with marker; no re-creation afterwards | ✔ | emulator; real only for another user's tree and marker |
| 500 rows in one `PATCH` under these rules | ✔ | emulator, real |
| `/shared` rules from [`sharing.md`](sharing.md) §4 | ✔ after a rules change (review bypass, `sharing.md` §4) | emulator; real for publishing, ownership and writes by others, under the rules before the change; emulator only for the new clauses, the `bypass` cases (review bypass, rate, ownership), limits, switches and field shapes |
| 401 body: expired token vs. rules violation | REST: **the same** body. Stream: it differs (§4.3) | real, 1 and 5 minutes after expiry |
| Token of a deleted account (§13.3) | still reads and writes right after the deletion | real |
| SSE through Ktor on all four targets, reconnect, `auth_revoked` | ✔ with the settings of §6.5 | desktop, Android, web (Firefox): emulator, a fake server, real. iOS: simulator against emulator and fake server only |
| Order of timestamps vs. commits; is 10 s overlap enough? | ✔ 3 runs of about 270 rows, none missed, no inversion; a `PATCH` that uploaded for 23 s was stamped about 0.4 s before its answer | real, one client computer, one region |
| Triggers on cascades, `SAVEPOINT`, immediate FK errors | ✔ | probes: desktop (SQLite 3.53.4), API 29 (3.22.0), API 36 (3.44.3), iOS simulator (3.51.0). Web driver: [`spike-web-sqlite.md`](spike-web-sqlite.md) |
| An `https` page reaches `http://127.0.0.1` (§13.4) | ✔ by navigation and `window.open`, not by `fetch` | Chrome 159, Safari 27.2, Firefox 162 |

**Verdict: go.** Production evaluates a multi-path `PATCH` as the emulator does, so the `rev` and ack scheme stands and `SyncTransport` needs no server function in front of RTDB.

**Not measured:** on iOS the real server (TLS, a long stream and its keep-alive); any physical device; the app in the background; web streams outside Firefox; a signed-in token on the real server; timestamps under load or from several places; on the real server a stream that stalls silently and a 307 redirect; `cancel` after a redeploy that keeps the read permission; how long a deleted user's token keeps working.

## 12. Decisions and superseded text

Decided by Felix (2026-12-25/26): see "Decided" in the [`README`](README.md). This document does not reopen any of them. Decided on this draft:

- **Q-E** (Felix, 2026-12-26): **delete wins over edit, except that a class with evaluations comes back** (§7.1, §7.2). Since 2026-12-31 a rubric with evaluations comes back too (§7.2).
- **Fallback polling** (Felix, 2026-12-26): kept. A timer every 10 min, and every 30 s in the foreground only where SSE does not work (§6.5).
- **Q-R** (Felix, 2026-12-26): the same rubric edited offline on two devices is **merged by part**. If both changed the criteria, the later sync wins, and grades that lose their criterion are set aside with a notice (§7.3, §7.4).
- **Q-B1** (Felix, 2026-12-26): the database is **excluded from OS backups now**. Until accounts exist, a new phone starts empty (§13.2).
- **Texts of removed criteria** (Felix, 2026-12-30, gradingscale2#382): they are not stored or synced. So §7.3 "take the change" cannot hold for a rewording whose criterion was then removed: the criterion can return with the old wording, unless the editor that made the rewording is still open (gradingscale2#384).

Parts of [`sync-options.md`](sync-options.md) replaced by this document:

- §4.2, §4.3: per-collection nodes, `sync_outbox`, recorder calls in DAOs, `sync_account`.
- §4.4, §4.5: `PATCH` on `v1.json`, push before pull, deferred foreign keys, parking only within a round.
- §4.7, §6: linking anonymous users, desktop Google loopback; compaction of tombstones after 90 days.
- §5: the rules sketch.
- §7: tickets S2, S8, S11, S12.
- §1: "all ids are UUIDs" is not true (§6.2).

## 13. Accounts and devices: what the engine relies on

Sign-in per platform is described in `sync-options.md` §6 and §11. The engine needs the following on top.

### 13.1 Tokens (M2)

- Sync uses its **own HTTP client**, without `FirebaseAuthPlugin`. That plugin repeats every request after a 401 and may fall back to an **anonymous** sign-in.
- The token source is bound to the uid in `sync_state`. A token for another uid, or an anonymous one, is an error and is never sent.

### 13.2 Device id and OS backups (M9)

- The device id is stored **outside** OS backups (`noBackupFilesDir`, Keychain `ThisDeviceOnly`) and, as a copy, in `sync_state`. If the two differ, the database was restored or cloned.
- A restored database is an **old copy**. The device takes a new id, drops the batch in flight and downloads everything. A dirty row is kept only if the server still has the rev it was based on; otherwise the server wins, because the original phone probably sent that change long ago.
- **Today** the Android manifest does not set `allowBackup`, whose default is on. So the database with pupil names may already be in the user's Google backup. Decided (Q-B1, §12): the database is excluded from Android and iOS backups and phone-to-phone transfers now, before sync ships. Ticket: [gradingscale2#91](https://github.com/felix-leyva/gradingscale2/issues/91).

### 13.3 Deleting the account (M6)

Tokens stay valid for up to an hour after the account is gone, and another device could recreate the data. Order:

1. Fresh sign-in. For Apple users, obtain what is needed to revoke the Apple token.
2. Write `/accountState/{uid}/deleting`. From here on the rules refuse every write of every device. This step and the delete in step 3 need **no** confirmed email address: a mistyped address can never be confirmed, and the account must be deletable all the same.
3. Ask whether to stop sharing the account's shared items (preselected: yes; they are public copies and can stay); if so, remove them. Then delete `/users/{uid}`, which includes the record of the accepted terms (`meta/terms`). Items that stay can no longer be withdrawn in the app.
4. Revoke the Apple token, then delete the Firebase account.
5. Ask whether to keep or remove the local data.

If it stops halfway, the marker stays; the next sign-in finds it and offers to finish. Other devices read the marker and show "account deleted". The marker holds only the uid and a time; an admin script clears old ones. Backups keep the data for up to 30 more days, which the privacy policy must say.

### 13.4 Desktop hand-off (M7)

The page `/desktop-signin` gets these changes. S0 checked the way back: from an `https` page, a top-level navigation and `window.open` to `http://127.0.0.1` work, and the loopback page can post the fragment to the app (Chrome 159, Safari 27.2, Firefox 162, also in HTTPS-Only mode). `fetch` is refused or held, so the hand-off stays a navigation. What a person sees (prompts, warnings) is not verified.

- It uses a separate Firebase app instance that keeps the session **in memory** and signs out after the hand-off.
- The user must click to confirm. The page shows the account and a short code that the app shows too.
- The token is encrypted with a one-time public key from the app, and `history.replaceState` clears the URL at once.
- The app listens on 127.0.0.1 only, for one request, with a timeout, a `Host` check and a constant-time comparison of `state`. The page accepts only a numeric port.
- nginx uses `location ^~ /__/auth/`, otherwise its regex rules catch the scripts first.

### 13.5 More than one provider (M8)

Apple sign-in is deferred (Felix, 2026-12-27); the rules below apply to Google and email.

Apple on the iPhone and Google on Android give two accounts and split the data without warning. Needed: handle `account-exists-with-different-credential` (sign in with the existing provider, then link), offer "Link another sign-in method" in settings, and always show the account's e-mail next to the sync status. How this looks is open (UX session).

**Linking a password or changing the address must confirm the new address first.** Otherwise an account that already has data becomes an email account with an unconfirmed address, and the rules lock its sync in both directions (§6.4). The local data stays, but other devices stop getting changes until the address is confirmed.

## 14. Schema evolution and migrations

| Layer | Where | Versioned by | Migrated by |
|---|---|---|---|
| Local schema | SQLite tables (`.sqm`) | SQLDelight schema version | the app at start-up |
| Wire schema | content of each row | `s` in the row, per collection | expand/contract releases, rarely an admin script |

The third layer of v0.3, versioned syncable payloads with upcasters, is **gone**: pending syncables hold no content. Only a frozen batch does. After an app update it is resolved first (§4.2): landed → confirmed; not landed → burn, unfreeze, read the rows again in the new format.

### 14.1 Rules that make most changes safe

1. Updates write field paths, so unknown fields survive (§6.3).
2. Every new field has a default; decoding ignores unknown fields.
3. Unknown collections are parked, not dropped, and applied after the app is updated.
4. Ids created by a migration are **deterministic**, so two devices running it produce the same rows.
5. A row can only be overwritten by an app that knows its schema: the rules require `s` to stay equal or go up.
6. **Exception, the rubric unit:** its content is one string, so an old app would drop new fields. Any change to it raises its `s`. An old app can then still show the rubric, but its edits stay on the device until it is updated.
7. Sync triggers must be off while a local migration rewrites rows, unless the change is meant to be uploaded. Every migration states which.

### 14.2 Classes of change

| Change | Example | Procedure |
|---|---|---|
| Additive, small | new optional field in `v`: a number, a boolean or a text ≤ 1,000 | release |
| Additive, other | new collection, new envelope field, longer text, another type | rules first, then release (§6.4) |
| Tightening | `weight` ≤ 1 | clients first, then rules |
| Breaking | rename, split, new meaning | expand → gate → migrate → contract |

1. **Expand:** the app reads both shapes and writes both.
2. **Gate:** raise `minWriteSchema`, enforced by rules, **and** `minReadSchema`, checked by the app in step 2 of the worker. Without the read gate, an old app would store new-shape rows with defaults and never fetch them again (M12). An app below either value pauses sync, keeps working locally and shows "Update the app to keep syncing".
3. **Migrate:** backup → `pushEnabled: false` → admin script → raise each user's `epoch` → `pushEnabled: true`. The script bypasses the rules, so no client may write meanwhile. It sets `rev + 1` and server timestamps and can be repeated safely.
4. **Contract:** drop the old shape in the next release.

### 14.3 Testing migrations

- Golden JSON files per collection and schema version.
- Two devices, old and new app, on one fake server: no data loss in either direction.
- Emulator tests for the gates, and for the script on a copy of a backup.
- SQL migration tests extended with dirty rows and with a frozen batch.

## 15. Backups, restore and epoch

**What Firebase offers** (Blaze): daily automated backups as compressed JSON in a Cloud Storage bucket, manual backups at any time, no point-in-time recovery. The documented restore replaces the whole database.

1. **Daily backups**, kept 30 days, in an **EU bucket**, plus a manual one before every rules change, script or engine release. [gradingscale2#93](https://github.com/felix-leyva/gradingscale2/issues/93) checks that this works for a non-default instance (not part of S0).
2. **Every signed-in device holds a full copy** and can upload it again.
3. **Tombstones stay forever.** v0.3 compacted them after 90 days. That restarts the row at rev 1, and devices that remember rev 7 would ignore it (M4). A tombstone is around 100 bytes and holds no names, except that of a class or rubric, which keeps its content (§6.3): some KB for a rubric.
4. **Restoring one user** (script, with `pushEnabled: false`): for each row `rev = max(current, backup) + 1`, server timestamps; rows that are not in the backup get tombstones; a rubric or class that is deleted in the backup while a living evaluation there uses it is restored as living, or, if its content is missing, the evaluation is deleted too; then raise `epoch`.
5. **No in-app export of everything** (Felix, 2026-12-27). Approved instead (`ux.md`, "Export"): grades exported per evaluation and per class; requests for a copy of account data are answered outside the app.
6. **Kill switch:** `pushEnabled: false` stops all row writes within seconds.

**Epoch.** If `meta/epoch` differs from the local value, the device drops its cursor and `sync_row`, downloads everything and compares. Clean local rows that the server does not have are removed; dirty rows are pushed on top. A device that has not noticed the new epoch cannot write, because the rules compare it with the ack.

## 16. Open questions

None of these blocks the spike or the first tickets:

- **Q-C** Keep `CONFIRMED` syncables for 24 h or delete at once? Assumed: delete at once and keep only `last_synced_at`.
- **Q-D** "Not synced" mark per row? `syncable` can provide it either way.
- **Q3, Q4, Q8** of `sync-options.md`; provider linking UX (M8); DPIA (before public release).

## 17. Where the review findings went

| Finding | Section | | Finding | Section |
|---|---|---|---|---|
| B1 key encoding | §6.2 | | M4 compaction | §15 |
| B2 seeded ids | §10, §9 | | M5 re-sign-in | §9 |
| B3 confirmation | §4.1, §4.2 | | M6 account deletion | §13.3, §6.4 |
| B4 stuck applier | §7.2 | | M7 desktop hand-off | §13.4 |
| B5 cross-row rules | §7.3, §7.4 | | M8 provider linking | §13.5 (UX open) |
| B6 full fields | §6.3 | | M9 OS backups | §13.2 |
| M1 orphans, observers | §6.4, §7.1, §5.2 | | M10 change capture | §5.2, §5.3 |
| M2 401 | §4.3, §13.1 | | M11 sort order | §10 |
| M3 snapshot | §6.1, §6.5 | | M12 migrate, restore | §14.2, §15 |

Minor findings: `PATCH` root, rules and `.write` depth §6.4; SSE client §6.5; test levels §11.1; web tab lock §6.5; EU bucket §15. Left for tickets: Blaze budget alerts, keeping the US catalogue readable, Safari's 7-day storage eviction, wording for the privacy policy.

**Order of work:** S0 → web SQLite → local migrations (seed ids, sort keys, `source_share_id`) → engine. Expected size: 3–4k lines plus a large test suite (review estimate).

## Appendix: diagrams (Mermaid)

### Syncable lifecycle

```mermaid
stateDiagram-v2
  [*] --> PENDING: trigger marks the row
  PENDING --> [*]: nothing to send (same hash)
  PENDING --> SENDING: batch frozen
  SENDING --> SENT: 2xx
  SENDING --> UNKNOWN: timeout, 5xx, crash
  SENT --> UNKNOWN: app restart
  SENT --> CONFIRMED: ack names the batch
  UNKNOWN --> CONFIRMED: ack names the batch
  UNKNOWN --> SENDING: ack does not, resend the same batch
  SENDING --> PENDING: refused, pull and merge
  SENDING --> FAILED: single row refused again
  FAILED --> PENDING: edited again or Retry
  PENDING --> DISCARDED: deleted on another device
  CONFIRMED --> [*]
  DISCARDED --> [*]: notice shown
```

### Edit, push, confirm

```mermaid
sequenceDiagram
  autonumber
  actor T as Teacher
  participant DB as Local SQLite
  participant W as SyncWorker
  participant R as RTDB (EU)
  participant L as Laptop
  T->>DB: Grammar = 3 (DAO), trigger marks the row PENDING
  DB-->>T: Flow emits, cell shows 3 at once
  Note over W: debounce 1.5 s, then pull
  W->>DB: read the row, freeze batch 12
  W->>R: PATCH row rev 4 + ack batch 12 + lastWrite
  R-->>W: 200
  R-->>L: doorbell (SSE)
  W->>R: GET meta
  R-->>W: ack names batch 12
  W->>DB: CONFIRMED, sync_row rev 4
  L->>R: GET rows since cursor
  R-->>L: row rev 4, apply, UI shows 3
```

### Lost response

```mermaid
sequenceDiagram
  autonumber
  participant P as Phone
  participant R as RTDB (EU)
  P->>R: PATCH batch 12 (seq 12)
  Note over R: committed
  R--xP: response lost
  Note right of P: UNKNOWN, nothing else is sent
  P->>R: GET meta
  alt ack names batch 12
    R-->>P: CONFIRMED, no resend
  else ack is still batch 11
    P->>R: PATCH the same batch 12 (seq 12)
    Note over R: if the first copy lands late, one of the two is refused
    P->>R: GET meta, confirmed
  end
```

### Same grade on two devices

```mermaid
sequenceDiagram
  autonumber
  participant P as Phone (offline)
  participant R as RTDB (EU)
  participant L as Laptop
  Note right of P: Grammar = 3, dirty, based on rev 3
  L->>R: PATCH Grammar = 2, rev 4
  Note over P: connection returns
  P->>R: GET rows since cursor
  R-->>P: rev 4, value 2
  Note right of P: dirty, keep 3, remember rev 4
  P->>R: PATCH Grammar = 3, rev 5
  R-->>L: doorbell, pull, shows 3
```

### Class deleted while another device uses it

```mermaid
sequenceDiagram
  autonumber
  participant A as Laptop
  participant R as RTDB (EU)
  participant B as Phone (offline)
  Note right of B: new evaluation in class 7b, dirty
  A->>R: tombstone class 7b and its members
  Note over B: back online
  B->>R: pull
  R-->>B: tombstone 7b
  Note right of B: living evaluation uses 7b, keep the class
  B->>R: PATCH class 7b, members, evaluation, roster
  R-->>A: doorbell, pull, class 7b is back with its evaluation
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
  App->>R: GET meta and rows
  opt meta has no accepted terms for students' data
    App->>T: terms, Accept and synchronise or Not now
    T->>App: Accept and synchronise
    App->>R: PATCH meta/terms, then look again
  end
  alt account empty
    Note right of App: mark every local row dirty
    App->>R: push in batches, Uploading N items
  else device has no own data (untouched seeds do not count)
    App->>R: pull, Downloading your data
  else both have data
    App->>T: sheet with counts, Merge or Use account data or Cancel
    T->>App: Merge
    Note right of App: mark local rows dirty, resolve equal keys (§9)
    App->>R: pull, then push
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
  Note right of D: start loopback listener on 127.0.0.1, random port, state and one-time key
  D->>B: open app domain /desktop-signin with port, state and public key
  B->>W: load page with Firebase JS SDK
  T->>W: Sign in with Apple, check code and account, confirm
  W->>FA: Apple: signInWithPopup through the /__/auth proxy. Google: own window for the email only, then signInWithCredential
  FA-->>W: Firebase user and refresh token
  W->>B: navigate to 127.0.0.1 callback, state and encrypted token in the fragment
  B->>D: loopback page posts the fragment to the app
  Note right of D: check state, decrypt, store refresh token in the OS keychain
  D->>FA: refresh, get ID token
  D-->>T: signed in, window comes to the front
```

## Sources

- Code: `felix-leyva/gradingscale2@1b28937` (the DAO, schema and seed files checked for v0.4 are unchanged since the reviewed `a4bf955`)
- [SQLite: CREATE TRIGGER](https://www.sqlite.org/lang_createtrigger.html) (conflict policy inside triggers)
- [Firebase: Realtime Database automated backups](https://firebase.google.com/docs/database/backups)
- [Firebase: Realtime Database locations](https://firebase.google.com/docs/database/locations)
- [Firebase blog: conditional REST requests (ETag)](https://firebase.blog/posts/2017/07/introducing-conditional-rest-requests)
