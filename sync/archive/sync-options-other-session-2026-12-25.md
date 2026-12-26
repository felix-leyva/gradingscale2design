# GradingScale2 – Accounts & multi-device sync: options and recommendation

*Status: proposal for discussion · 2026-12-25 · author: sync-machinery session (Claude) · readers: Felix, design session*

This document decides **how sync works internally**. The UX of sync (sign-in screens, status in the bars, offline states) is designed in a separate session; everything the screens depend on is collected in **§9 "Facts the UX design needs"**. That section can be read on its own.

---

## 0. TL;DR

- **Recommendation: build our own small sync engine where the local DB stays the source of truth.** Every local write goes into the local tables **and** an outbox in the same transaction. A sync loop pushes the outbox and pulls remote changes by a cursor. It runs on **Firebase Realtime Database via REST** (region `europe-west1`), with real-time nudges over **RTDB REST streaming (Server-Sent Events)**. Accounts use **Firebase Authentication** (Google and Apple, email optional).
- Why: it is the only option that covers **all four targets, wasmJs included**, without a second local database. It keeps today's SQLDelight/KStore DAOs and all their roster and cascade logic. It costs ~0 € at indie scale, is fully testable in `commonTest`, and the engine sits behind an interface, so the backend can be swapped later.
- **Runner-up: Supabase** (Postgres + RLS + supabase-kt), with the same engine. It is the better choice if all personal data, including the account e-mail, must stay in the EU (Firebase Auth processes data only in the US). It is also better if you'd rather have SQL on the server than RTDB rules.
- **Not recommended now:** PowerSync (its Kotlin web target is experimental, and it wants to own the SQLDelight schema), GitLive's Firestore/RTDB offline caches (a second local store, with no disk persistence for RTDB on JVM or web), and ElectricSQL, Kotbase, Ditto, CRDTs, Realm (details in §2).
- **Biggest prerequisite:** web storage. The wasmJs build keeps whole aggregates as JSON in `localStorage` (KStore, ~5 MB browser cap). Sync works with it, but we should decide early whether to move web to SQLDelight's web-worker driver on OPFS (§8, ticket S1).
- "Real-time" means about **1–3 s** device-to-device while both apps are open and online. Closed or backgrounded mobile apps catch up when they are next opened.

---

## 1. What exists today (from the code)

| Area | Finding | Consequence for sync |
|---|---|---|
| Ids | All entities use client-generated `Uuid.random()` strings (`InsertGradeScaleUseCaseImpl`, etc.). | No id collisions across devices, so a merge is a union by id. |
| Schema (`*.sq`, 4 migrations) | `grade_scale` → `grade` (cascade). `rubric` → `criterion` (self-tree via `parent_id`), `custom_level`, `descriptor`, `evaluation` (cascade). `school_class`, `student`, `class_student(position)`. `evaluation_student(position, left_class)`. `criterion_grade(eval, student, criterion)` with composite PK and 3 cascading FKs. `weighted_grade` (calculator scratch). | Cascades are deep. A remote apply must never use `INSERT OR REPLACE` on a parent, because REPLACE deletes first and wipes rosters and grades. The code already warns about this in `Classes.sq`. |
| Roster logic | Evaluation rosters follow class membership inside DAO transactions (`appendToClassEvaluations`, `markLeftInClassEvaluations`, …). | Rosters are partly **derived** data. Sync must either replay intents or sync the roster rows and **not** re-run the derivation on apply (§4.3). |
| Persistence on web | `:data:persistance:db` wasmJs uses `*DaoStoreImpl` over KStore backed by `localStorage` (`WasmJsStorage.web.kt`), with one JSON blob per store (`GradeScalesStoreData`, `RubricStoreData`, …). `sqljs-driver` is in the version catalog but unused. | Sync metadata must be implemented twice (SQLDelight + store), or web moves to SQLite (§8). |
| Network | `GradeScaleApiImpl` only does **GETs**: `countriesAndGrades.json` and `gradeScales/{country}_{name}.json`. The auth token goes in `?auth=` via `FirebaseAuthPlugin`, with a refresh-and-retry once on 401. | "Export/import" today is really a **read-only public catalog**; nothing user-owned is uploaded yet. The catalog stays as it is (public, read by any signed-in or anonymous user). User data goes to a new `/users/{uid}` subtree. |
| Auth | `:data:authFirebase` uses **GitLive `firebase-auth` 2.7.0** on Android/iOS/JVM (JVM through GitLive's firebase-java-sdk, in-memory platform store) and the **Firebase JS SDK from a CDN** on wasmJs. Every platform signs in **anonymously**. A good seam exists already (`AuthGateway`, `FirebaseAuthTokenProvider`, tested in commonTest). | We extend the existing seam with provider sign-in and linking instead of starting over. Desktop needs a persistent token store (today it is in-memory, so it signs in anonymously again on every start). |

---

## 2. Options compared

Legend: ✅ good · ⚠️ caveat · ❌ blocker.

| | **A. GitLive SDK (RTDB/Firestore offline caches)** | **B. RTDB via REST + own engine (recommended)** | **C. Firestore** | **D. Supabase + own engine (runner-up)** | **E. PowerSync** |
|---|---|---|---|---|---|
| Android / iOS | ✅ | ✅ Ktor | ✅ | ✅ supabase-kt | ✅ |
| Desktop JVM | ⚠️ firebase-java-sdk is "alpha". RTDB has **no disk persistence** on JVM; Firestore persistence works but defaults to the temp dir. | ✅ Ktor | ⚠️ same alpha layer | ✅ | ✅ (Win x64, macOS, Linux) |
| Web wasmJs | ⚠️ only from **3.0.0 (Dec 2026, 3 weeks old)**. RTDB on web has no disk persistence. | ✅ Ktor JS engine (fetch streaming, SSE confirmed on wasm) | ⚠️ needs Firestore JS persistent cache (IndexedDB, opt-in, single-tab by default) | ✅ supabase-kt ships wasmJs artifacts | ❌ Kotlin web is "experimental, not production-ready" |
| Local DB = source of truth | ❌ The SDK cache is a second store; all DAOs and SQL joins would be rewritten or duplicated. | ✅ SQLDelight/KStore unchanged, plus metadata tables | ❌ same as A | ✅ | ⚠️ PowerSync owns the tables (views over its schema), needs `generateAsync`, schema from its own definition |
| Offline & catch-up | ⚠️ varies per platform (see above) | ✅ outbox survives restarts on every platform | ⚠️ | ✅ | ✅ (best-in-class) |
| Real-time latency | ✅ <1 s | ✅ ~1–3 s (SSE nudge + delta GET) | ✅ <1 s (not via REST: Firestore REST has no listen) | ✅ ~1–2 s (Realtime websockets) | ✅ ~1 s |
| Conflicts | LWW per path, by server arrival | ✅ our policy: per-record "newest edit wins" via HLC, enforced by rules (§4.4) | LWW per field | ✅ our policy, enforced in SQL | ⚠️ we implement it in our upload backend |
| Auth on every platform | ⚠️ provider sign-in on JVM not supported (Activity-based); needs a manual flow | ⚠️ we build the desktop loopback+PKCE flow and the Apple Services ID web flow ourselves | like A | ✅ built-in OAuth on JVM (local callback server), web, Android native Google, iOS native Apple | needs one of B or D for auth |
| Cost (indie) | Free tier | ✅ free (Spark: 1 GB, 10 GB/month download, **100 simultaneous connections**); Blaze pay-as-you-go beyond | 50k reads/day free; reads cost per document | ⚠️ Free plan **pauses after 1 week of inactivity**; Pro $25/month | Free (instances deactivated after 7 days idle) / Pro $49/month **plus** a backend |
| GDPR / EU residency | Data in EU region; **Auth only in US** | RTDB `europe-west1`; **Auth US-only** (only e-mail/uid/provider ids, no student data) | `eur3` / EU regions; Auth US | ✅ everything incl. auth in Frankfurt/Ireland/Paris/Stockholm; DPA with SCCs | EU region available; plus Supabase/Postgres |
| Effort | M (but rewrite DAOs) | **M–L** (engine ~2–3 k LOC + auth flows) | L | M–L (same engine, auth cheaper, server schema & RLS) | M (but schema migration + web gap) |
| Testability in commonTest | ⚠️ SDKs need fakes | ✅ engine against a fake remote; Ktor MockEngine; RTDB emulator for integration | ⚠️ | ✅ same engine; local Supabase in Docker | ⚠️ |
| Migration of local data | ❌ copy into SDK cache | ✅ none: first sign-in enqueues existing rows | ❌ | ✅ none | ⚠️ move tables under PowerSync |
| Existing catalog import | stays | ✅ stays as is (same RTDB) | stays (RTDB) | ⚠️ two backends, or move the catalog to Postgres | stays |
| Lock-in | high | low–medium (engine behind `SyncRemote`) | high | low–medium | medium (FSL-licensed service) |

**Other options in one line each**

- **ElectricSQL:** read-path only (Shapes), TypeScript-only client, no Kotlin. Electric joined Databricks in Aug 2026 and **Electric Cloud is winding down**. ❌
- **Couchbase Lite via Kotbase:** Android/JVM/iOS/macOS but **no JS/wasm**. Needs a Sync Gateway/Capella, and some features are Enterprise-only. ❌ (web)
- **Ditto:** SDK v5 (2026) is Kotlin-native, but only Android is documented for Kotlin. Web is a separate JS SDK, and prices beyond the free tier come from sales. ❌
- **CRDTs (Automerge…):** automerge-java (JVM/Android) and an immature third-party KMP binding exist, but no wasmJs binding. Overkill: our data is records, not collaborative text. Per-record LWW is enough. ❌ for now
- **Own Ktor backend + WebSockets:** the most control and EU hosting, but Felix runs and secures a server (uptime, backups, auth). The engine below would work against it unchanged, so it stays a later option. ⚠️
- **Realm / Atlas Device Sync:** deprecated Sept 2024, **end-of-life 30 Sept 2025**. Only the local DB survives as a community project. ❌

**Does Firestore change the picture (C)?** No. Its strengths (offline cache, queries) only come through the native/JS SDKs, which means a second local store as in A. Through REST it has no streaming listen, so there is no real-time. Its per-document read billing also punishes the "pull many small grade records" pattern.

---

## 3. Recommendation and reasons

**Option B: own engine, RTDB REST + SSE, Firebase Auth. The engine is written against a `SyncRemote` interface so that D (Supabase) can be plugged in later.**

1. **Four targets today.** Ktor (already in the project) does REST and SSE on Android, iOS, JVM and wasmJs. No SDK maturity bets: GitLive wasm is 3 weeks old and its JVM layer is alpha.
2. **Local-first by construction.** The UI keeps reading SQLDelight/KStore exactly as today. Sync is a background process that never blocks a screen. This matches the "works fully offline" requirement on every platform, including RTDB on web and desktop, where the official SDKs have no disk persistence.
3. **Reuses what exists.** Same Firebase project, `FirebaseAuthPlugin` (token in `?auth=`, refresh on 401), `AuthGateway` seam, Arrow `Either` error style, Koin modules.
4. **Cheap and simple to operate.** No server code. Security comes from RTDB rules scoped to `/users/{uid}`. Expected usage fits the free quotas for a long time (a heavy teacher is ~5 MB; see §7 risk R4 for the 100-connection limit).
5. **Testable.** The engine is pure Kotlin with three seams (local store, remote, clock). Most logic runs in `commonTest` with fakes. The Firebase Emulator Suite covers REST and rules for integration tests.
6. **Escape hatch.** If GDPR review says "the account e-mail must not leave the EU", or RTDB rules become painful, implement `SyncRemote` + `AccountGateway` for Supabase. Local schema, outbox, UI states and tests stay.

**Relation to the "syncables" pattern from work.** Same idea (outbox of pending changes, deleted after server confirmation), with one simplification. Here the local tables already contain the user's edit, so the UI never has to *merge* pending syncables with server data. The outbox only records *what still has to be sent*. The UI reads one source, and "pending" is just `COUNT(*)` of the outbox. Optionally, confirmed outbox rows are kept for N days as a debug log (`state = 'confirmed'`), which matches "deleted after a while".

---

## 4. Architecture of the recommended option

```
 UI (Molecule) ──reads──▶ DAOs (SQLDelight | KStore) ◀──apply── SyncEngine.pull
        │                         ▲   │ same transaction
        └──writes via use cases ──┘   └──▶ sync_outbox ──▶ SyncEngine.push ──▶ RTDB REST (PATCH)
                                                                  ▲
                         RTDB SSE stream /users/{uid}/meta ───────┘ (nudge → pull)
 SyncStatus: StateFlow<SyncState>  ──▶ top bar / settings
```

Module proposal:
- `:core:sync:api`: `SyncState`, `SyncStatusProvider`, `AccountRepository`, `SyncRemote`, `RecordCodec`.
- `:core:sync:impl`: engine, HLC, conflict policy, scheduler. Pure common code.
- `:data:sync:rtdb`: `SyncRemote` over Ktor (REST + SSE).
- `:data:authFirebase`: extended with provider sign-in and a persistent session store.
- Metadata and outbox tables live in `:data:persistance:db` (SQLDelight `.sq` and a store impl for wasm).

### 4.1 Sync records (what travels)

Sync uses **records**, not table rows. A record is one aggregate whose root has a UUID. Records are chosen so that frequent concurrent edits touch *different* records.

| Collection | Record key | Payload | Why this granularity |
|---|---|---|---|
| `gradeScales` | scale id | name, totalPoints, grades[] (uuid, name, percentage) | edited rarely, always as a whole |
| `rubrics` | rubric id | name, subject, gradeScaleId, levelMode, isDraft, criteria[] (id, parentId, name, weight, position), customLevels[], descriptors[] | the editor saves the aggregate; weights must sum consistently, so the tree must never be half-merged |
| `classes` | class id | name, archived, members[] (studentId, position) | ordered membership belongs to the class |
| `students` | student id | name | a student is stored once, used in many classes |
| `evaluations` | evaluation id | rubricId, classId, name, roster[] (studentId, position, leftClass) | roster rows are synced as data, not re-derived (§4.3) |
| `grades` | `{evaluationId}_{studentId}_{criterionId}` | levelKey, exactPercent | the hot path: one tap = one tiny record, so two devices grading different criteria never conflict |
| *(not synced)* | `weighted_grade`, preferences | – | calculator scratch and device settings (open question Q5) |

Each remote record envelope:

```json
{ "d": { ...payload... },     // absent/null for tombstones
  "h": "0001767000000000-0003-a1b2c3",  // HLC: physical ms, counter, deviceId — orders edits
  "u": {".sv": "timestamp"},  // server time of arrival; pull cursor
  "x": false,                 // deleted (tombstone)
  "v": 1 }                    // payload schema version
```

### 4.2 Local sync metadata (no changes to domain tables)

Domain tables stay untouched. Metadata lives beside them, so the same schema works for SQLDelight and (as stores) for wasm:

```sql
CREATE TABLE sync_record (            -- one row per known record
  collection TEXT NOT NULL,
  record_id  TEXT NOT NULL,
  hlc        TEXT NOT NULL,           -- HLC of the version currently in local tables
  server_updated_at INTEGER,          -- null = never confirmed by server
  deleted    INTEGER NOT NULL DEFAULT 0, -- local tombstone (domain rows already gone)
  PRIMARY KEY (collection, record_id)
);

CREATE TABLE sync_outbox (            -- "syncables"
  seq        INTEGER PRIMARY KEY AUTOINCREMENT,
  collection TEXT NOT NULL,
  record_id  TEXT NOT NULL,
  op         TEXT NOT NULL,           -- 'upsert' | 'delete'
  payload    TEXT,                    -- JSON snapshot of the record at enqueue time
  hlc        TEXT NOT NULL,
  state      TEXT NOT NULL DEFAULT 'pending', -- pending | inflight | failed | confirmed
  attempts   INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  created_at INTEGER NOT NULL
);
CREATE UNIQUE INDEX idx_outbox_pending ON sync_outbox(collection, record_id) WHERE state = 'pending';
-- coalescing: a second edit of the same record replaces the pending payload (10 taps = 1 upload)

CREATE TABLE sync_state (key TEXT PRIMARY KEY NOT NULL, value TEXT NOT NULL);
-- uid, deviceId, cursor:<collection> = "<serverUpdatedAt>|<recordId>", hlc_last,
-- lastFullSyncAt, remoteSchemaVersion, accountBoundAt
```

Partial indexes need SQLite ≥ 3.8, so they fit the project's 3.18 constraint. Without UPSERT (3.18), coalescing is done with UPDATE-then-INSERT inside the transaction.

**Write path.** Use cases call DAOs as today. Each mutating DAO method also calls `SyncRecorder.touched(collection, rootId)` **inside its transaction**. After the transaction, or at its end on SQLDelight, the recorder snapshots the aggregate and writes or coalesces the outbox row with a new HLC. Cascading deletes produce outbox deletes for the root *and* for dependent records that are records themselves (deleting a rubric → tombstones for its evaluations and their grades). This keeps remote state consistent even for devices that never had the parent.

When signed out, nothing is recorded: no outbox growth. On first sign-in, all existing data is enqueued once (§5.1).

### 4.3 Pull and apply

- **Nudge channel:** one SSE stream per device on `/users/{uid}/meta/lastChange.json` (tiny). Every push also writes `meta/lastChange = {".sv":"timestamp"}` in the same multi-path PATCH. This is one connection per device instead of one per collection, which matters for the 100-connection Spark limit.
- **Delta fetch:** on a nudge, on app start, on reconnect and every 5 min as a fallback: for each collection `GET /users/{uid}/v1/{collection}.json?orderBy="u"&startAt=<cursor>` (needs `.indexOn: "u"`). Records with the same `u` as the cursor are re-fetched and skipped by `(u, id)`.
- **Apply** in dependency order: gradeScales → students → classes → rubrics → evaluations → grades, in one local transaction per batch:
  - Skip if `incoming.h <= sync_record.hlc` (stale, or the echo of our own write).
  - If a pending outbox row exists for the record with a newer HLC, local wins and the outbox will overwrite remote. If remote is newer, apply it and drop the pending row.
  - Apply aggregates as **diffs** (update existing ids, insert new, delete missing children) and never with `INSERT OR REPLACE` on a parent, so cascades don't wipe grades.
  - Roster rows from `evaluations.roster` are written directly. The class-membership derivation (`appendToClassEvaluations`, …) runs **only for local user actions**, never on apply, because the originating device already derived and synced the result.
  - Orphans (a grade whose evaluation hasn't arrived yet) are parked in a `sync_inbox` table and retried after the next batch. FKs stay enforced.
- **Tombstones:** remote tombstones are kept for **180 days**, then garbage-collected by any client that sees them. A device whose cursor is older than that does a **full resync**: download everything and replace local synced data, keeping its pending outbox.

### 4.4 Conflict policy

- **Unit of conflict = record.** Different records never conflict. This includes different criteria of the same student, different students, and descriptors vs. grades.
- **Rule: newest edit wins (by HLC), not "last to sync wins".** HLC = max(local clock, last seen HLC/server time) + counter + deviceId. It is monotonic per device and roughly wall-clock ordered across devices. The rule is **enforced on the server** by RTDB rules (`newData.h > data.h`, a string comparison over fixed-width HLC). A stale device cannot overwrite a newer edit even if it comes online days later.
- **Example: a criterion grade changed on two devices.** The phone (offline) sets *Ana · Criterion 2* to "Good" at 10:00. The desktop (online) sets it to "Very good" at 11:00, which reaches the server at once. The phone comes online at 12:00. Its write carries HLC 10:00 < 11:00, the rule rejects it, the phone drops the outbox row and pulls "Very good". Both devices show "Very good". The newest decision by the teacher wins regardless of sync order.
  - If the multi-path PATCH is rejected as a whole (RTDB applies multi-path updates atomically), the engine retries record by record and discards only the stale ones.
- **Delete vs. edit:** a tombstone is just a record version with an HLC, so the same rule applies. A delete at 11:00 beats an edit at 10:00, and an edit at 12:00 "resurrects" the record. Resurrecting a grade whose evaluation is deleted is impossible, because the evaluation tombstone cascades locally and the grade lands in the orphan inbox and is dropped.
- **No conflict UI in v1.** Losing edits are rare (the same field, on two devices, while offline) and silent. Optional later: a "Recently overwritten" list (Q4).

### 4.5 First sign-in, sign-out, account deletion

**First sign-in on a device** (`accountBoundAt` unset):
1. Fetch remote meta: does the account have data?
2. Four cases:
   - Device empty, account empty: bind, done.
   - Device has data, account empty: upload everything (enqueue all records).
   - Device empty, account has data: download everything.
   - **Both have data: ask** (see §9). **Merge** (default) = union by id. No data is lost, because UUIDs never collide. **Use account data only** = discard this device's synced-type data after a confirmation. Duplicates by meaning (e.g. the same country scale imported on both devices) can appear after a merge. v1 offers no automatic dedupe; Q3 covers scales with identical name and grades.
3. During the initial transfer the app stays usable. Writes go to the outbox as usual.

**Sign-out:**
- If the outbox is not empty: warn "N changes haven't been uploaded yet" and offer to try syncing now.
- Then choose **Remove data from this device** (recommended default; teachers use shared school computers and the data concerns minors) or **Keep data on this device** (the data stays local and unbound: `sync_record` and the outbox are cleared, `accountBoundAt` is unset). Signing in later, with any account, goes through the first-sign-in flow.
- Tokens are deleted in both cases.

**Account deletion** (required in-app by Apple for apps with sign-in):
1. Re-authenticate if the sign-in is old (Firebase returns `CREDENTIAL_TOO_OLD_LOGIN_AGAIN`).
2. `DELETE /users/{uid}` (all records).
3. Revoke the Apple token (Apple requirement).
4. `accounts:delete`.
5. Ask keep/remove local data as in sign-out.

Other devices get `auth_revoked` or 401 on refresh, show "signed out", and keep their local data until the user decides.

### 4.6 Scheduling

- Push is debounced 1.5 s after the last write (grading taps come in bursts) and flushed immediately on app background or close where possible.
- Backoff on failure: 2 s → 4 s → … max 5 min, reset by connectivity change or a manual "Retry".
- Mobile: no streaming in the background. On foreground: reconnect SSE and pull. Android WorkManager / iOS BGAppRefresh for flushing the outbox are optional later.
- Web: only **one tab** syncs (leader election via `BroadcastChannel`/`navigator.locks`). Other tabs receive changes through storage events.

---

## 5. Auth flow per platform

Common model: a Firebase user with linked providers `google.com`, `apple.com` and optionally `password`. Session = refresh token stored securely, ID token (1 h) refreshed through `securetoken.googleapis.com/v1/token` or the SDK. Anonymous sessions stay for catalog reads while signed out, and user data is never stored under an anonymous uid. Provider sign-in **links** to the current anonymous user where possible (`signInWithIdp` with `idToken`), so the uid doesn't change mid-session.

| Platform | Google | Apple | Session storage |
|---|---|---|---|
| Android | Credential Manager ("Sign in with Google") → Google ID token → `GoogleAuthProvider.credential` via GitLive `firebase-auth` | Web-based OAuth via Firebase `OAuthProvider("apple.com")` (Android SDK supports it) | Firebase SDK (encrypted prefs) |
| iOS | GoogleSignIn SDK → ID token → GitLive credential | Native `ASAuthorizationAppleIDProvider` with SHA-256 nonce → `OAuthProvider.credential("apple.com", idToken, rawNonce)` | Firebase SDK (Keychain) |
| Desktop JVM | **System browser + loopback redirect `http://127.0.0.1:<random port>` + PKCE (S256)** with a Google "Desktop app" OAuth client. Exchange the code for a Google ID token, then Identity Toolkit `accounts:signInWithIdp` (REST). | Apple has no loopback flow. Open the browser on a small hosted page (Firebase Hosting, same project) that runs the Firebase JS Apple sign-in and hands the Firebase credential back to the loopback port. Needs an Apple **Services ID**. | Refresh token in the OS keystore (macOS Keychain / Windows DPAPI / libsecret). Today it is in-memory, which must change. |
| Web wasmJs | Firebase JS SDK `signInWithPopup(GoogleAuthProvider)` (already loaded from the CDN) | `signInWithPopup(OAuthProvider('apple.com'))` with a Services ID and return URL `https://<project>.firebaseapp.com/__/auth/handler` | Firebase JS (IndexedDB) |
| Email (optional) | `accounts:signUp` / `signInWithPassword` + verification e-mail | – | as above |

Desktop could alternatively use GitLive's JVM auth with `signInWithCredential`. Its firebase-java-sdk supports "some credential providers" but is alpha, so a thin own REST implementation behind the existing `AuthGateway` is safer and testable with MockEngine.

**Token handling in sync:**
- REST calls keep using `FirebaseAuthPlugin` (refresh + retry once on 401).
- The SSE stream ends with `auth_revoked` when the ID token expires (~hourly). The engine refreshes and reconnects silently.
- Only a failed *refresh* (revoked or expired refresh token, account deleted or disabled) becomes the **"Sign-in expired"** state.

---

## 6. Security rules sketch (RTDB)

```json
{
  "rules": {
    "countriesAndGrades": { ".read": "auth != null" },
    "gradeScales":        { ".read": "auth != null" },
    "users": {
      "$uid": {
        ".read": "auth != null && auth.uid === $uid && auth.token.firebase.sign_in_provider !== 'anonymous'",
        "meta": {
          ".write": "auth != null && auth.uid === $uid && auth.token.firebase.sign_in_provider !== 'anonymous'",
          "lastChange":    { ".validate": "newData.val() === now" },
          "schemaVersion": { ".validate": "newData.isNumber()" }
        },
        "v1": {
          "$collection": {
            ".indexOn": ["u"],
            ".validate": "$collection.matches(/^(gradeScales|rubrics|classes|students|evaluations|grades)$/)",
            "$id": {
              ".write": "auth != null && auth.uid === $uid && auth.token.firebase.sign_in_provider !== 'anonymous' && (!data.exists() || !newData.exists() || newData.child('h').val() > data.child('h').val())",
              ".validate": "!newData.exists() || (newData.hasChildren(['h','u','x','v']) && newData.child('u').val() === now && newData.child('h').isString() && newData.child('h').val().length === 28)"
            }
          }
        }
      }
    }
  }
}
```

Notes:
- `.write` is granted at the record level, not at `$uid`, because RTDB rules cascade and a grant higher up cannot be narrowed further down.
- Deleting a whole record (`!newData.exists()`) is only used by tombstone GC and account deletion. Normal deletes write a tombstone with a newer HLC.
- Account deletion deletes `/users/$uid` with a single call, which needs a `.write` at `$uid` for that case. Alternative: delete per collection.
- The existing catalog rules must be read from the console and merged. They are not in the repo.

---

## 7. Phased plan (small tickets)

Phase 0: decisions
- **S0** Confirm the backend (B vs D), the EU stance on Auth data, and the answers to the open questions (§10).
- **S1** Spike on web storage: SQLDelight web-worker driver + SQLite-Wasm on OPFS for wasmJs (requires `generateAsync`, so all DAOs go suspend) vs. keeping KStore with the metadata added. Measure the `localStorage` size of a large teacher dataset. *Outcome decides whether S3 is done once or twice.*

Phase 1: local foundations (no network, shippable dark)
- **S2** `RecordCodec`: DTOs + JSON for the 6 collections, `v` versioning, round-trip tests against domain models.
- **S3** Tables `sync_record`, `sync_outbox`, `sync_state`, `sync_inbox` (migration `5.sqm` + wasm store) and `SyncRecorder` hooks in every mutating DAO path, including cascade tombstones. Tests: every use case produces the expected outbox rows.
- **S4** HLC + device id, with commonTest property tests (monotonic, skew).
- **S5** Apply engine: diff-apply per aggregate, dependency order, orphan inbox, no derivation on apply. Tests with in-memory DB fixtures.

Phase 2: remote
- **S6** `SyncRemote` RTDB implementation: multi-path PATCH with `.sv` timestamps, per-record fallback on 412/permission-denied, delta GET by cursor, SSE stream on `meta` with reconnect and `auth_revoked` handling. MockEngine tests + emulator tests.
- **S7** RTDB rules + `europe-west1` instance + emulator rule tests (stale HLC rejected, other uid rejected, anonymous rejected).
- **S8** `SyncEngine` loop + scheduler + backoff + `SyncState` flow. Fake-remote tests for offline/online, conflicts, echo suppression.

Phase 3: accounts
- **S9** `AccountRepository` + Google/Apple on Android and iOS (GitLive) + linking from anonymous.
- **S10** Web: Google/Apple popup through the JS SDK.
- **S11** Desktop: loopback + PKCE Google, hosted Apple bridge page, keystore session storage.
- **S12** First-sign-in flow (4 cases + merge/replace choice).
- **S13** Sign-out keep/remove, account deletion (re-auth, Apple revoke, remote wipe).

Phase 4: hardening
- **S14** Sync status UI wiring (top bar, settings page) according to the design session.
- **S15** Tombstone GC + full-resync path + schema-version gate ("update the app").
- **S16** Web single-tab leader; mobile background flush (optional).
- **S17** Privacy: data-processing notes in the privacy policy, DPA acceptance in the Firebase console, export-my-data (optional).

---

## 8. Risks

| # | Risk | Mitigation |
|---|---|---|
| R1 | **Web storage**: `localStorage` ~5 MB cap, whole-blob writes, no transactions across stores. Clearing site data loses unsynced changes. | S1 spike. Move to OPFS SQLite if the numbers are bad. Show "N changes not uploaded" prominently on web. |
| R2 | Roster derivation running twice (on origin and on apply) → duplicate or misplaced roster rows. | Rule: derivation only for local intents. Tests in S5. |
| R3 | Clock skew breaks "newest edit wins". | HLC takes max(local, last seen remote/server); the server time comes from each pull. A skew of minutes only matters for edits of the same record on two devices within that window. |
| R4 | Spark plan allows **100 simultaneous connections** (each open SSE stream counts). | One stream per device. Switch to Blaze (same free quota, 200k connections) with a budget alert before launch. |
| R5 | Firebase Auth processes data **only in the US** (account e-mail, provider ids). | Student data never goes to Auth. Covered by the Google DPA + EU-US Data Privacy Framework. If not acceptable, Option D (Supabase EU). See Q1. |
| R6 | Desktop Apple sign-in needs a hosted bridge page and a Services ID; more moving parts. | Ship desktop with Google (+ email) first; Apple on desktop later. |
| R7 | Payload growth: a rubric with many descriptors is one record (could be 50–100 KB). | Fine for RTDB. Revisit if rubric editing on two devices at once becomes common. |
| R8 | Schema evolution: an old app reads newer payloads. | `v` per record + `meta/schemaVersion`. Old clients stop syncing and show "Update the app", never corrupt data. Unknown JSON fields are kept (`ignoreUnknownKeys` + raw passthrough). |
| R9 | Ktor SSE bugs (3.4–3.5: UTF-8 split across buffers on long lines; a CIO import broke wasm in 3.5.0). | The project is on Ktor 3.6.1. Only tiny `meta` events go over SSE, and payloads go over plain GET. |
| R10 | Brand-new GitLive 3.0 (wasm) or the alpha JVM layer could tempt a later switch. | Not needed for B; the auth seam isolates it. |

---

## 9. Facts the UX design needs

**Sync states the UI must be able to show** (one `SyncState` flow, available everywhere):

| State | When | What the user should understand | Suggested affordance |
|---|---|---|---|
| **Signed out / local only** | no account, or signed out with "keep data" | Data lives only on this device. Nothing is lost, it's just not synced. | Quiet hint and "Sign in to sync" entry point (settings / account button). No warning colour. |
| **First sync** | right after the first sign-in on a device; uploading and/or downloading everything | "Setting up sync…". The app is usable meanwhile. | Progress (records done / total is available), not blocking. |
| **Choose how to combine** (first sign-in, both have data) | device and account both contain data | Merge (default, nothing lost; duplicates possible) or use account data only (this device's data removed, with confirmation). | Modal decision, shown once per device. |
| **Syncing** | pushing or pulling right now | Normally sub-second to a few seconds. | Subtle activity indicator; don't flash it for every tap (show only if it lasts > ~1 s). |
| **Synced / up to date** | outbox empty, last pull OK | "Everything is saved to your account" + last-sync time. | Calm check / nothing at all. |
| **Offline, N pending changes** | no connectivity, or the server unreachable | Changes are saved on this device and will upload automatically. N = outbox count (coalesced: 10 taps on the same grade = 1). | Offline badge + count; no error colour. Web only: warn that clearing browser data would lose them. |
| **Error / retrying** | repeated failures (server error, quota, rejected writes other than conflicts) | Saved locally, retrying automatically (backoff up to 5 min). | Badge + "Retry now" + short reason. |
| **Sign-in expired** | the refresh token was revoked or expired, or the account was disabled or deleted elsewhere | Needs the user to sign in again. Local edits are kept and upload after re-sign-in. | Persistent but non-blocking banner, "Sign in again". |
| **Update required** | the account contains data from a newer app version | Sync paused until the app is updated. Local work continues. | Banner with a store link. |
| **Conflict** | **No conflict state in v1.** The newest edit wins silently, per record. | – | Optional later: "Recently overwritten" list (Q4). |

**Timing ("real-time")**
- Both devices open and online: a change shows on the other device in about **1–3 s** (1.5 s write debounce + nudge + fetch).
- A closed or backgrounded phone gets changes **when it is next opened** (a few seconds after launch). There are no push notifications for data changes in v1.
- Offline edits upload automatically when the connection returns. No user action needed.

**What sync guarantees, and what screens can rely on**
- Saving is always local and instant. Sync never blocks an editor or the grading screen, and no screen needs a spinner for saving.
- Concurrent edits: different students or criteria never collide. The same grade edited on two devices → the **most recent edit** (by time of editing, not time of syncing) wins on all devices.
- A delete on one device removes the item everywhere. A later edit on another device can bring it back if it is newer than the delete.
- Remote changes can make data change "under" an open screen (e.g. a grade updates while the evaluation is open). Screens already observe Flows, so they update live. Design for that (no jarring jumps, keep focus and scroll).

**First sign-in**
- Upload/download happens automatically. Only when **both** device and account have data does the user choose **Merge** (recommended, default) or **Use account data only**.
- After a merge, identical-looking items (e.g. the same grade scale imported on two devices) can appear twice. There is no automatic dedupe in v1.

**Sign-out**
- If changes are still pending: warn "N changes haven't been uploaded" and offer "Sync now".
- Then choose **Remove data from this device** (recommended default; shared computers, data about minors) or **Keep data on this device** (stays as unsynced local data).

**Account deletion**
- Available in-app (an Apple requirement). It may require signing in again first.
- It deletes all synced data on the server and the account, then asks keep/remove for local data.
- Other devices then show "Signed out".

**Sign-in options per platform**
- Google: everywhere.
- Apple: iOS natively; Android, web and desktop through a browser window.
- Email (if wanted): everywhere.
- On desktop, sign-in opens the **system browser** and returns to the app automatically. A "waiting for browser…" state with a cancel option is needed.

**Other facts that affect screens**
- What syncs: grade scales, rubrics (criteria, weights, levels, descriptors), classes, students, evaluations with rosters, grades.
- What doesn't sync (proposal): calculator weighted grades and app preferences (theme etc.).
- The public grade-scale catalog import works as today, signed in or not.
- Web: one browser tab syncs, and other tabs follow. "Synced" on web means the data is safe in the account; local browser storage can be cleared by the browser.
- Privacy copy: data about students is stored in the EU (Belgium). The account e-mail is processed by Google in the US (if Option B). Exact wording comes with the privacy policy (S17).

---

## 10. Open questions for Felix

1. **Q1: GDPR stance.** Is "student data in the EU, account e-mail in the US (Firebase Auth)" acceptable? If not → Option D (Supabase EU) instead of B.
2. **Q2: Web storage.** Are you OK to move wasmJs from KStore/`localStorage` to SQLDelight on OPFS (all DAOs become suspend/async)? Or keep KStore and implement metadata twice?
3. **Q3: Merge duplicates.** On merge, should grade scales with an identical name and grades be deduplicated automatically?
4. **Q4: Conflict visibility.** Is silent "newest edit wins" enough, or do you want a "recently overwritten" list?
5. **Q5: Scope.** Should calculator weighted grades or preferences sync too?
6. **Q6: Email sign-in.** Needed in v1, or only Google + Apple?
7. **Q7: Sign-out default.** Is "remove from device" the right default for teachers?
8. **Q8: End-to-end encryption** of names/grades (the server can't read them). It would complicate multi-device key handling. Wanted now, later, or never?
9. **Q9: Sharing** (co-teachers on one class) is out of scope here, and the `/users/{uid}` model doesn't support it. Confirm it isn't planned soon; it would change the data layout.

---

## Sources

- GitLive firebase-kotlin-sdk (README, JVM via Firebase Java SDK): https://github.com/GitLiveApp/firebase-kotlin-sdk
- GitLive versions (3.0.0, Dec 2026) and wasmJs artifacts: https://mvnrepository.com/artifact/dev.gitlive/firebase-app/versions · https://repo1.maven.org/maven2/dev/gitlive/firebase-auth/3.0.0/ · https://repo1.maven.org/maven2/dev/gitlive/firebase-database-wasm-js/3.0.0-beta1/
- GitLive firebase-java-sdk (alpha; RTDB without persistence; auth limits): https://github.com/GitLiveApp/firebase-java-sdk
- RTDB offline (Apple): https://firebase.google.com/docs/database/ios/offline-capabilities
- RTDB vs Firestore (offline per platform): https://firebase.google.com/docs/firestore/rtdb-vs-firestore
- Firestore offline persistence: https://firebase.google.com/docs/firestore/manage-data/enable-offline
- RTDB REST reference (ETag, if-match, 412, server values, queries): https://firebase.google.com/docs/reference/rest/database
- RTDB REST streaming (SSE events): https://firebase.google.com/docs/database/rest/retrieve-data
- RTDB REST auth: https://firebase.google.com/docs/database/rest/auth
- RTDB locations (europe-west1): https://firebase.google.com/docs/database/locations
- Firestore locations: https://firebase.google.com/docs/firestore/locations
- Firebase privacy (Auth processed in the US): https://firebase.google.com/support/privacy
- Firebase data processing terms: https://firebase.google.com/terms/data-processing-terms
- Google Cloud data residency terms: https://cloud.google.com/terms/data-residency
- Firebase Auth REST API: https://firebase.google.com/docs/reference/rest/auth
- Apple sign-in on web with Firebase: https://firebase.google.com/docs/auth/web/apple
- Google OAuth for native/desktop apps (loopback + PKCE): https://developers.google.com/identity/protocols/oauth2/native-app
- OOB flow removal: https://developers.google.com/identity/protocols/oauth2/resources/oob-migration
- Firebase pricing: https://firebase.google.com/pricing
- supabase-kt versions: https://mvnrepository.com/artifact/io.github.jan-tennert.supabase/supabase-kt
- supabase-kt v4 alpha (official SDK): https://supabase.com/changelog/supabase-kt-v4-alpha
- Supabase Kotlin client features and targets: https://supabase.com/features/client-library-kotlin
- supabase-kt wasmJs auth artifact: https://mvnrepository.com/artifact/io.github.jan-tennert.supabase/auth-kt-wasm-js
- Supabase Kotlin reference (OAuth, ID token sign-in): https://supabase.com/docs/reference/kotlin/v4
- Supabase Compose Auth: https://supabase-community.github.io/supabase-kt/plugins/compose-auth/io.github.jan.supabase.compose.auth/-compose-auth/index.html
- Supabase pricing: https://supabase.com/pricing.md
- Supabase regions: https://supabase.com/docs/guides/platform/regions
- Supabase GDPR: https://supabase.com/docs/guides/security/gdpr-compliance
- Supabase DPA: https://supabase.com/legal/customer-resources/data-processing-addendum
- PowerSync supported platforms: https://docs.powersync.com/resources/supported-platforms.md
- PowerSync Kotlin SDK: https://docs.powersync.com/client-sdks/reference/kotlin
- PowerSync + SQLDelight: https://docs.powersync.com/client-sdks/orms/kotlin/sqldelight.md
- PowerSync pricing: https://powersync.com/pricing.md
- PowerSync licensing: https://www.powersync.com/legal/overview
- PowerSync subprocessors and regions: https://powersync.com/legal/subprocessors.md
- ElectricSQL joins Databricks: https://electric.ax/blog/2026/08/11/electric-joining-databricks
- Kotbase targets: https://klibs.io/project/jeffdgr8/kotbase
- Ditto SDK v5: https://www.ditto.com/blog/ditto-sdk-v5
- Ditto Kotlin install guide: https://docs.ditto.live/sdk/latest/install-guides/kotlin.md
- Ditto pricing: https://ditto.com/pricing
- automerge-java: https://github.com/automerge/automerge-java
- Atlas Device SDKs deprecation: https://www.mongodb.com/docs/atlas/device-sdks/deprecation.md
- SQLDelight releases (wasmJs web-worker driver): https://www.github.com/cashapp/sqldelight/releases
- SQLDelight persistent web storage discussion: https://slack-chats.kotlinlang.org/t/33096759/hey-hey-the-question-on-sqldelight-is-there-any-persistent-i
- Room 3.0 (JS/wasm, OPFS): https://android-developers.googleblog.com/2026/03/room-30-modernizing-room.html
- Ktor SSE client: https://ktor.io/docs/client-server-sent-events.html
- Ktor client engines: https://ktor.io/docs/client-engines.html
- Ktor SSE on Compose wasm: https://slack-chats.kotlinlang.org/t/26781758/hi-all-i-m-currently-trying-to-implement-an-sse-implemention
- Ktor 3.5 changelog (SSE fixes): https://ktor.io/changelog/3.5/
- Code read: `felix-leyva/gradingscale2@a4bf955` (`data/persistance/db/src/commonMain/sqldelight/**`, `data/network/**`, `data/authFirebase/**`, `data/persistance/wasmjs-storage/**`)
