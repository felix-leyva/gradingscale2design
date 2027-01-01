# Sync — options, recommendation and architecture

> Note: canonical version (Felix, 2026-12-25). A parallel session's alternative is kept in `archive/sync-options-other-session-2026-12-25.md` for reference only.

> Status: first analysis, 2026-12-25; updated the same day with Felix's decisions (§0.1) and the research on desktop sign-in (§11) and web storage (§12). The engine mechanism is in [`sync-engine-architecture.md`](sync-engine-architecture.md).
> Owner: sync-machinery session. Readers: Felix, the sync-UX design session (canvas `RkkPWwnruJ4iLHyBHH5K1E`).
> The UX-relevant facts are collected in **[§9 Facts the UX design needs](#9-facts-the-ux-design-needs)**.

## 0. TL;DR

- **Recommendation: keep Firebase (Realtime Database through REST + Firebase Authentication) and build our own small sync engine on the local database.** The local DB stays the source of truth; an outbox table holds pending changes; a push worker sends them as atomic multi-path `PATCH` requests; a pull worker fetches rows changed since a cursor; a single Server-Sent-Events stream on a tiny "doorbell" node tells open devices to pull. All of it is common Kotlin on Ktor, so it runs identically on Android, iOS, desktop JVM and wasmJs and is testable in `commonTest` with `MockEngine`.
- Auth: GitLive Firebase Auth on Android/iOS (already in the project), the Firebase JS SDK on web (already loaded), and the **Identity Toolkit REST API** on desktop JVM (system browser + loopback redirect + PKCE). Today every install signs in **anonymously**; signing in with Google/Apple **links** that anonymous user, so the uid and its data are kept.
- The engine talks to the backend through a `SyncTransport` interface, so moving to Supabase or an own Ktor server later only replaces the transport, not the outbox, cursor or conflict logic.
- **Strongest alternative: Supabase** (Postgres + RLS, EU region, realtime) with the same local engine. Choose it if relational server-side validation/reporting or leaving Google matters more than reusing Firebase. PowerSync would be the best ready-made engine, but its web (wasm) target is explicitly not production-ready and it needs an own write endpoint.

## 0.1 Decisions (Felix, 2026-12-25)

- **Firebase Realtime Database via REST + own sync engine**, Firebase Authentication.
- **Everything in the EU**: user data in an RTDB instance in `europe-west1` (Belgium). The existing catalogue database is a legacy `*.firebaseio.com` instance (= `us-central1`); RTDB locations cannot be changed, and a second instance needs the **Blaze** plan → either Blaze + a second instance, or a new EU-only project (open question Q-A in the architecture doc). Firebase Authentication itself is not region-pinned; it only holds the teacher's account (email, provider ids), never pupil data.
- **Providers: Google, Apple, email.** On desktop, Apple **and** Google go through the "desktop sign-in" page of the web app (§11); email/password stays native.
  - **Changed 2026-12-27 (Felix): Apple is deferred** (no paid Apple Developer membership), so the providers are Google and email. Everything about Apple in this document (§6, §11 and elsewhere) is the plan for later.
  - **Added 2026-12-27 (Felix): an account keeps only the email**, never the name or picture ([README](README.md), "Decided").
- **Firebase Blaze plan, EU from the start** (Felix, 2026-12-25): create a new RTDB instance in `europe-west1` in the existing Firebase project for user data, **and move the public grade-scale catalogue there too** (it holds no personal data, so the move is a plain export/import). Then switch `GRADINGSCALE_BASE_URL` to the new instance and retire the old `*.firebaseio.com` (US) instance. Staying in the same project keeps the existing auth users, app registrations and provider setup. A fully EU stack including authentication (e.g. Supabase or an own server behind `SyncTransport`) only if the app grows a lot.
  - **Added 2027-01-01 (Felix): the catalogue in the EU is read by signed-in sessions only**, the app's anonymous session included ([README](README.md), "Decided").
- **Merge on write (variant B)** for the sync engine; schema migrations and backups are first-class parts of the plan (architecture §14, §15).
- **EU region + Google's data-processing terms now; client-side encryption of pupil data later**, possibly as a paid tier.
- **Web storage moves from `localStorage` to persistent SQLite** in the browser (§12).
- **Anonymous Firebase users are not a sync identity** (they stay only for reading the public catalogue). Local data is *adopted* by whichever account signs in; no anonymous-account linking (see architecture §9). This replaces the "link the anonymous user" approach in §0, §4.7 and §6 below.
- The sync mechanism follows Felix's **syncables** model (generic engine, statuses, worker, verification on pull); the remaining choice "merge on read vs. merge on write" is discussed in the architecture doc.

## 1. What the code does today (facts that shape the design)

| Area | Today | Consequence for sync |
|---|---|---|
| Online feature | `:data:network` `GradeScaleApiImpl`: two **GETs** on RTDB REST — `countriesAndGrades.json` and `gradeScales/{country}_{name}.json`. No upload code exists. | The "import from catalogue" stays as it is (public, read-only). An imported scale becomes an ordinary user grade scale and syncs like any other. Export to the cloud does not exist yet (see open question Q9). |
| Auth | `:data:authFirebase`: GitLive `firebase-auth` 2.7.0 on Android/iOS/JVM (JVM through `firebase-java-sdk`), Firebase JS SDK (CDN, compat API) on wasmJs. **Only anonymous sign-in.** `FirebaseAuthPlugin` adds `?auth=<idToken>` and retries once after a 401. | Token handling and 401-refresh already exist and are tested. Linking anonymous → Google/Apple keeps the uid. |
| JVM auth persistence | `InMemoryFirebasePlatform` stores the Firebase session **in memory**. | Every desktop launch creates a **new anonymous user**. Must be fixed (persist the refresh token) before sync on desktop. |
| Local DB | SQLDelight on Android/iOS/JVM; on wasmJs **KStore over `localStorage`** with `clearOnError = true`. Two DAO implementations of the same interfaces. | The outbox and sync metadata must exist in both. `localStorage` is ~5 MB and `clearOnError` can wipe data — risky once an outbox holds unsynced changes (see R3). |
| Ids | All entities have random string ids (UUIDs). Join/child tables use composite keys: `class_student(class_id, student_id)`, `custom_level(rubric_id, id)`, `descriptor(rubric_id, criterion_id, level_key)`, `evaluation_student(evaluation_id, student_id)`, `criterion_grade(evaluation_id, student_id, criterion_id)`. | Ids are globally unique, so two devices never collide: merging is a union. Composite keys become RTDB keys like `evalId~studentId~criterionId`. |
| Cascades | `ON DELETE CASCADE` everywhere (rubric → criteria/levels/descriptors/evaluations → roster → grades; student → memberships, roster rows, grades). Queries warn "never INSERT OR REPLACE". | Applying a remote row must be UPDATE-then-INSERT, never REPLACE. Applying a remote delete can rely on local cascades. Pulled rows must be applied parent-first in one transaction. |
| Business rules in DAOs | Roster sync (`appendToClassEvaluations`, `markLeftInClassEvaluations`, …) runs inside the DAO transaction. | Derived rows (roster rows) are synced as rows too, so the other device does not need to re-run the rule and cannot diverge. |

## 2. Data that must sync

| Collection (RTDB path segment) | Local table(s) | Key | Parent(s) |
|---|---|---|---|
| `gradeScales` | `grade_scale` | `id` | — |
| `grades` | `grade` | `uuid` | gradeScale |
| `rubrics` | `rubric` | `id` | gradeScale (reference, no cascade) |
| `criteria` | `criterion` | `id` | rubric, parent criterion |
| `customLevels` | `custom_level` | `rubricId~id` | rubric |
| `descriptors` | `descriptor` | `rubricId~criterionId~levelKey` | rubric, criterion |
| `classes` | `school_class` | `id` | — |
| `students` | `student` | `id` | — |
| `classMembers` | `class_student` | `classId~studentId` | class, student |
| `evaluations` | `evaluation` | `id` | rubric, class |
| `rosterRows` | `evaluation_student` | `evaluationId~studentId` | evaluation, student |
| `criterionGrades` | `criterion_grade` | `evaluationId~studentId~criterionId` | evaluation, roster row, criterion |
| `weightedGrades`* | `WeightedGrade.sq` tables | id | — |

\* Check whether the weighted-grade calculator data is user data worth syncing (Q8).

Row-level granularity matters: **one criterion grade = one synced row**, so two devices grading different students or criteria never conflict.

## 3. Options compared

Legend: ✅ good · 🟡 workable with caveats · ❌ blocker.

| | 1. GitLive SDK (RTDB or Firestore SDK) | **2. RTDB REST + own engine (recommended)** | 3. Firestore (REST or SDK) | 4. Supabase + own engine | 5. PowerSync |
|---|---|---|---|---|---|
| Android / iOS / JVM / wasmJs | ✅ since **v3.0.0 (7 Dec 2026)** wasm for all modules, via the JS SDK; JVM via `firebase-java-sdk` | ✅ Ktor everywhere (already used) | 🟡 like 1 for SDK; REST is verbose | 🟡 supabase-kt covers all, current v4 is **"Public Alpha"** | ❌ web/wasm **"Experimental… not ready for production"**; JVM ✅ |
| Local DB is source of truth | ❌ SDK caches are a second store; the RTDB JS cache is memory-only; would duplicate SQLDelight | ✅ SQLDelight/KStore stay SoT | ❌ same as 1 (Firestore web has IndexedDB cache, still a second store) | ✅ | ✅ but PowerSync owns the SQLite file (SQLDelight via its integration) |
| Real-time | ✅ listeners | ✅ SSE stream, ~sub-second while open | ✅ | ✅ websockets (Postgres changes) | ✅ |
| Conflicts | LWW by SDK, little control | ✅ our policy (row LWW + rev guard in rules) | 🟡 transactions online only | ✅ our policy, can enforce in SQL | ✅ server decides in our write endpoint |
| Auth on all platforms | ✅ Android/iOS; 🟡 JVM; ✅ web | ✅ (JVM via REST, see §6) | same as 2 | ✅ built-in OAuth on JVM/Android/JS/Wasm/iOS; Linux: session not kept after restart | needs a JWT provider (Supabase or custom) |
| Cost for an indie app | ✅ free tier | ✅ Spark: 100 simultaneous connections, 1 GB stored, 10 GB/month; Blaze $5/GB stored, $1/GB downloaded; Auth free to 50k MAU | ✅ | 🟡 free projects **pause after 7 days** of low activity → Pro (~$25/month) for production | 🟡 free projects deactivated after 1 week inactive; Pro from **$49/month** + Postgres |
| GDPR / EU residency | 🟡 RTDB `europe-west1` | 🟡 RTDB `europe-west1` (Belgium); Auth data not region-pinned | 🟡 `eur3` | ✅ EU regions (e.g. Frankfurt) | 🟡 EU region not documented on pages read |
| Effort | M (but fights 2 stores) | M–L (engine ~1.5–2.5k LOC + tests) | L | L (new auth, new backend, engine) | M, plus own write API and Postgres |
| Testability in `commonTest` | ❌ SDKs need platforms | ✅ MockEngine + fake clock; RTDB emulator for rules | ❌/🟡 | ✅ engine; 🟡 supabase-kt mockable via Ktor engine | 🟡 |
| Migration (local data, anonymous users, catalogue import) | ✅ | ✅ initial upload; anonymous uid kept by linking; catalogue untouched | ✅ | 🟡 users must create new accounts; catalogue stays on Firebase or moves | 🟡 |
| Lock-in | high | low–medium (transport interface; data is plain JSON) | high | low (Postgres, open source, self-hostable) | medium (open core, self-hostable) |

**One line each for the rest**

- **ElectricSQL** — since its 2024 rewrite a read-path sync of Postgres "shapes" over HTTP; writes go through your own API; TypeScript-first, no Kotlin Multiplatform client. Not a fit. *(from prior knowledge, not re-verified in this run)*
- **Couchbase Lite via Kotbase** — Android, JVM, iOS, macOS, experimental native Linux/Windows, **no JS/wasm target**; last release about a year ago; needs Sync Gateway/Capella. ❌ web.
- **Ditto** — commercial peer-to-peer + cloud sync, enterprise pricing, no wasm Kotlin story. Overkill. *(not re-verified)*
- **CRDTs (Automerge, Yjs…)** — Rust/JS cores, no maintained KMP binding for all four targets; our conflicts are per cell, so row-level LWW is enough. Not worth it.
- **Own Ktor backend + WebSockets** — full control and EU hosting (e.g. Hetzner), but you run auth, backups, uptime and GDPR yourself. Kept as a future transport behind `SyncTransport`.
- **Realm / Atlas Device Sync** — Atlas Device SDKs "reached end-of-life and were removed on September 30, 2025". Excluded.

### Why not the GitLive SDK for data, now that it has wasm?

v3.0.0 is three weeks old; its Realtime Database API coverage badge is 48 %, Firestore 23 %. More importantly, every Firebase SDK keeps its own cache and decides what is "pending" — we already have SQLDelight (and the KStore web store) as the queryable source of truth, so we would either duplicate every row in two stores or give up SQL queries. The RTDB JS SDK (which GitLive uses on web/wasm) keeps offline writes only in memory, so on web a reload loses them. We keep GitLive **for auth only**, where it is useful.

## 4. Recommended architecture

### 4.1 Overview

```
 UI (Molecule) ──▶ use cases ──▶ DAO (SQLDelight | KStore)
                                   │  same transaction
                                   ├─▶ domain tables (unchanged)
                                   └─▶ sync_outbox + sync_row
                                              │
 SyncEngine (commonMain, one per signed-in uid)
   ├─ PushWorker:  outbox ─▶ multi-path PATCH /users/{uid}/v1.json
   ├─ PullWorker:  GET /users/{uid}/v1/{collection}.json?orderBy="updatedAt"&startAt=cursor
   ├─ Doorbell:    SSE GET /users/{uid}/meta/lastWrite.json (Accept: text/event-stream)
   ├─ Applier:     remote rows ─▶ local tables (parent-first, one transaction, no outbox echo)
   └─ SyncStatus:  StateFlow for the UI (§9)
 SyncTransport interface ◀── RtdbRestTransport (Ktor)  [later: Supabase / own server]
```

Difference to Felix's "syncables" pattern from work: there, pending syncables are kept apart and merged into server-confirmed data in the UI. Here the **local tables already contain the user's change** (optimistic, local-first) and the outbox only records *what to send*. The UI reads one source and needs no merge logic; "pending" is a count on the outbox. After the server confirms, the outbox row is deleted (optionally kept 7 days in a `sync_log` for diagnostics). If Felix prefers the work pattern (server-confirmed data separate from pending), it is possible with a `server_rev` per row, but it doubles the read paths — not recommended here.

### 4.2 Server data model (RTDB)

```
/users/{uid}/
  meta/
    schemaVersion: 1
    lastWrite: <server timestamp>      ← the doorbell; every push also sets it
    devices/{deviceId}: { name, platform, lastSeen }
  v1/
    {collection}/{key}: {
      ...entity fields (camelCase, same as domain),
      rev: Int,                         ← incremented on every write
      updatedAt: {".sv":"timestamp"},   ← server time, used by pull cursors
      deletedAt: <server ts> | absent,  ← tombstone: fields removed, node kept
      by: deviceId                      ← lets a device ignore its own echoes
    }
countriesAndGrades/ , gradeScales/      ← public catalogue, unchanged
```

Keys: UUIDs are valid RTDB keys; composite keys joined with `~` (RTDB forbids `. $ # [ ] /`; level keys must be checked/escaped).

### 4.3 Local sync metadata

Domain tables stay **unchanged** (no soft-delete columns, all existing queries and cascades keep working). New tables, in SQLDelight and in the KStore store:

```sql
-- One row per synced entity row the server knows about.
CREATE TABLE sync_row (
  collection TEXT NOT NULL,
  row_key TEXT NOT NULL,
  rev INTEGER NOT NULL,           -- last rev seen from / confirmed by server
  server_updated_at INTEGER NOT NULL,
  PRIMARY KEY (collection, row_key)
);

-- Pending changes. Coalesced: at most one pending row per (collection, row_key).
CREATE TABLE sync_outbox (
  seq INTEGER PRIMARY KEY AUTOINCREMENT,
  collection TEXT NOT NULL,
  row_key TEXT NOT NULL,
  op TEXT NOT NULL,               -- 'UPSERT' | 'DELETE'
  payload TEXT,                   -- JSON of the row (null for DELETE)
  base_rev INTEGER,               -- sync_row.rev when the change was made (null = new)
  created_at INTEGER NOT NULL,    -- device clock, only for display/order
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error TEXT,
  state TEXT NOT NULL DEFAULT 'PENDING', -- PENDING | IN_FLIGHT | BLOCKED
  UNIQUE (collection, row_key)
);

-- Pull position per collection.
CREATE TABLE sync_cursor (
  collection TEXT PRIMARY KEY NOT NULL,
  cursor INTEGER NOT NULL,        -- max server updatedAt applied
  last_full_sync INTEGER
);

-- Who this local DB belongs to (prevents mixing accounts).
CREATE TABLE sync_account (uid TEXT PRIMARY KEY NOT NULL, device_id TEXT NOT NULL, linked_at INTEGER NOT NULL);
```

**Recording changes:** every DAO write method calls a `SyncRecorder` inside its existing transaction, with the rows it actually touched (including rows changed by roster-sync statements and the rows removed by cascades, which the DAO already reads for Undo snapshots). Not SQL triggers: the KStore backend has none, and an explicit recorder is testable in `commonTest` against both backends. Writes performed by the Applier bypass the recorder (no echo).

**Undo** keeps working: Undo is just another local write; if the delete was already pushed, Undo pushes an upsert with a newer rev, which revives the row everywhere.

### 4.4 Push

1. Debounce 1.5 s after the last local write (grading taps come in bursts), or immediately on app background.
2. Take up to N outbox rows (e.g. 200 / 256 KB) in `seq` order, mark `IN_FLIGHT`.
3. Send **one multi-path `PATCH /users/{uid}/v1.json`** (atomic: all paths succeed or none) plus `meta/lastWrite`. Each row carries `rev = base_rev + 1`, `updatedAt` as server value, `by = deviceId`. Deletes write a tombstone `{deletedAt, rev, updatedAt, by}`.
4. Success → update `sync_row`, delete outbox rows. 401 → existing `FirebaseAuthPlugin` refreshes and retries. Rule rejection (rev moved, i.e. someone else wrote first) → mark the batch, run a pull for those keys, then resolve (§4.6) and re-queue. Network error → exponential backoff (2 s … 5 min), retry on connectivity change.
5. A batch that keeps failing for a non-network reason goes to `BLOCKED` after 5 attempts and is shown as an error (§9).

ETag conditional writes (`X-Firebase-ETag` / `if-match`, 412 on mismatch) only guard one location per request, so they cannot protect a multi-row batch. The **rev check in the security rules** gives the same compare-and-swap for every row inside one atomic PATCH. ETags remain useful for the single `meta` node (schema migration).

### 4.5 Pull and real-time

- **Doorbell stream:** one SSE connection per open device to `/users/{uid}/meta/lastWrite.json`. Events: `put`/`patch` → schedule a pull; `keep-alive` → nothing; `auth_revoked` → refresh token and reconnect; `cancel` → reconnect with backoff. Streaming the whole user tree instead would resend all data on every reconnect; the doorbell costs a few bytes. One connection per device also keeps us far below the Spark limit of 100 simultaneous connections for a long time.
- **Pull:** for each collection, `GET …/{collection}.json?orderBy="updatedAt"&startAt=<cursor − 10 s>` (needs `.indexOn: updatedAt`). The 10 s overlap tolerates writes committed slightly out of timestamp order; applying is idempotent (skip rows whose `rev` ≤ `sync_row.rev`). Rows with `by == deviceId` and the same rev are skipped.
- **Apply:** one local transaction per pull round, collections in parent-first order (scales → grades → rubrics → criteria → levels/descriptors → classes → students → members → evaluations → roster rows → criterion grades); foreign keys deferred (`PRAGMA defer_foreign_keys = ON`) for the transaction; UPDATE-then-INSERT, never REPLACE. A tombstone deletes locally (local cascades remove children). A child whose parent is missing is parked until the end of the round, then dropped if the parent is tombstoned.
- **When:** on start/foreground, on doorbell, after a push, and every 10 min as a safety net. Mobile apps keep the stream only in the foreground; iOS/Android background sync is a later option (BGTask/WorkManager), not required.

### 4.6 Conflict policy

Unit of conflict = one row. Policy = **last write that reaches the server wins**, with two refinements:

1. **Delete wins over a concurrent edit of the same row or of its children.** If device B (offline) graded Lena while device A deleted Lena, B's grade is dropped when B comes online, and B shows "1 change could not be applied because Lena was deleted on another device". Undo on A is still possible as a new write.
2. **A concurrent edit is detected, not silently overwritten in the wrong order:** if a push is rejected because `rev` moved, the device pulls the row; if its own pending change is newer in user intent (it always is — it was made after its base), it re-applies on top of the server row (`rev = server.rev + 1`). Net effect for the user: the later *sync* wins, both devices converge within seconds, nothing is merged field by field.

**Example — a criterion grade changed on two devices:** phone (offline) sets *Lena · Grammar = 3*; laptop (online) sets *Lena · Grammar = 2*. Laptop's write lands first (rev 4). The phone comes online, its push with base rev 3 is rejected, it pulls rev 4 (=2), re-applies its own value (rev 5, =3), and the laptop receives 3 through the doorbell. Final value: **3** (the change that synced last). No dialog. Optionally the phone shows a quiet "Grammar for Lena was also changed on another device" note in the sync details (Q4). A field-level or manual-resolution UI is **not** proposed: teachers rarely grade the same cell on two devices at once.

Structural edits (weights of sibling criteria, criterion order `position`) are rows too; two devices reordering the same rubric offline can produce a mixed order. Mitigation: push the whole sibling set of a rubric's criteria in one batch, so one device's ordering wins as a unit.

### 4.7 First sign-in, sign-out, account deletion

- **First sign-in on a device that has local data, account empty (typical first device):** link the anonymous user to Google/Apple (uid unchanged), enqueue every local row as `UPSERT` (initial upload), show "Uploading N items". No question needed.
- **Account already has data, device has none (new device):** full download, show "Downloading your data".
- **Both have data** (second device used offline before signing in; or the IdP account already belongs to another uid → `credential-already-in-use`): ask once, before anything is changed:
  - **Merge (recommended):** union by id. Ids are random, so nothing is overwritten; content duplicates are possible (e.g. the same catalogue scale imported on both devices → two "Germany 1–6"). Imported catalogue scales with identical name and grades are de-duplicated automatically; everything else is kept (Q5).
  - **Use only the account's data:** this device's data is removed (with a count of what will be lost).
  - **Cancel:** stay signed out.
- **Sign-out:** pending changes are pushed first if online. Then the user chooses **Keep a copy on this device** (preselected, Felix 2026-12-26; it stops syncing; signing in again with the same account simply resumes; with a different account the preselected choice is **go back** and the data is never merged, see architecture §9) or **Remove data from this device** (recommended on shared/school computers and on web). If there are unsynced changes and no connection, warn with the count.
- **Account deletion** (required by Apple for apps with account creation, and by GDPR): recent sign-in required (re-authenticate if the token is old) → delete `/users/{uid}` → `accounts:delete` on Identity Toolkit → ask keep/remove local data → back to anonymous mode. Other signed-in devices get `auth_revoked`/401 and land in "signed out — account deleted".
- **Tombstones** are compacted after 90 days by the device that sees them; a device whose cursor is older than 90 days does a full resync (download all, reconcile by id, keep its pending outbox).

## 5. Security rules sketch (RTDB)

The rules of the two catalogue nodes are in `firebase/database.rules.json` of `gradingscale2`, and `firebase/review/catalogue.mjs` there copies and compares the catalogue. The copy to the EU instance itself is pending (gradingscale2#125).

```json
{
  "rules": {
    "countriesAndGrades": { ".read": "auth != null" },
    "gradeScales":        { ".read": "auth != null" },
    "users": {
      "$uid": {
        ".read":  "auth != null && auth.uid === $uid && auth.token.firebase.sign_in_provider !== 'anonymous'",
        ".write": "auth != null && auth.uid === $uid && auth.token.firebase.sign_in_provider !== 'anonymous'",
        "meta": {
          "lastWrite": { ".validate": "newData.val() === now" }
        },
        "v1": {
          "$collection": {
            ".indexOn": ["updatedAt"],
            "$key": {
              ".validate": "newData.hasChildren(['rev','updatedAt','by']) && newData.child('updatedAt').val() === now && ((!data.exists() && newData.child('rev').val() === 1) || (data.exists() && newData.child('rev').val() === data.child('rev').val() + 1))"
            }
          }
        },
        "$other": { ".validate": false }
      }
    }
  }
}
```

Notes: `.write` grants cascade downward, `.validate` does not cascade and does not run for deletes — that is why deletes are tombstone writes, and real removal (compaction, account deletion) is allowed by the `$uid` write rule. Per-collection field validation (types, string lengths, `weight` in 0..1) is added per collection in ticket S6. Rules are tested with the Firebase Emulator Suite (RTDB emulator speaks the same REST API).

## 6. Auth flow per platform

| Platform | Google | Apple | Email (optional) | Session storage |
|---|---|---|---|---|
| Android | Google's page in a browser tab, opened by the app itself with the scopes `openid email`; the ID token comes back through `/google-return.html` of the web app and an intent for our app, and goes to Firebase as a credential. Not Credential Manager, and since 2026-12-31 not `startActivityForSignInWithProvider`: both bring the picture (README, "Decided") | Firebase `OAuthProvider("apple.com")` web flow (Android SDK `startActivityForSignInWithProvider`), via a small `androidMain` actual | GitLive email/password or email link | Firebase SDK |
| iOS | Google Sign-In SDK → ID token → GitLive credential. Not built; its token must first be checked for name and picture (README, "Decided") | `ASAuthorizationController` with nonce → `OAuthProvider.credential("apple.com", idToken, rawNonce)` | GitLive | Firebase SDK (Keychain) |
| Web (wasmJs) | Our own window with Google's page (`openid email`), then the JS SDK's `signInWithCredential` / `linkWithCredential` with that ID token. Since 2026-12-31 not `signInWithPopup` / `linkWithPopup`, which bring the picture (README, "Decided") | JS SDK `signInWithPopup(OAuthProvider('apple.com'))` (needs the Apple Services ID + domain verification) | JS SDK | JS SDK (IndexedDB) |
| Desktop JVM (see §11) | System browser → Google OAuth "Desktop app" client with **loopback redirect `http://127.0.0.1:<random port>` + PKCE** → code → Google ID token → `accounts:signInWithIdp` (`postBody=id_token=…&providerId=google.com`, `requestUri=http://localhost`, plus `idToken` of the anonymous user to link) | Apple does not allow loopback redirects: needs an https redirect page (e.g. Firebase Hosting) that hands the code back to the app (deep link or polling) — **open question Q2** | `accounts:signInWithPassword` / `sendOobCode` | Refresh token in OS keychain (or encrypted file); refresh via `securetoken.googleapis.com/v1/token` (`grant_type=refresh_token`); ID tokens live 3600 s |

Decision suggested for JVM: **replace `firebase-java-sdk` with a small REST auth client** (Identity Toolkit + Secure Token) in common code — it is a handful of endpoints, fixes the in-memory-session bug, and is fully testable with MockEngine. Android/iOS/web keep their SDKs behind the existing `AuthGateway` seam.

Apple App Store guideline: if Google sign-in is offered on iOS, an equivalent privacy-focused option (Sign in with Apple) must also be offered. In-app account deletion is mandatory there. (Apple is deferred since 2026-12-27: this applies before any App Store release.)

Anonymous users: still created on first launch (needed for the public catalogue today). Sync requires a linked provider (rules above deny anonymous access to `/users`), so unlinked users never upload student data.

## 7. Phased plan (small tickets)

| # | Ticket | Done when | Size |
|---|---|---|---|
| S0 | **Spikes:** (a) RTDB SSE through Ktor on all four targets, incl. wasmJs and iOS (or `EventSource` actual on web); (b) JVM Google loopback+PKCE → `signInWithIdp` | Demo + notes; go/no-go on SSE engine per target | S |
| S1 | Sync domain: `SyncStatus`, `SyncTransport`, `SyncRecorder`, collection registry and JSON codecs per entity (key encoding) | Round-trip tests for every entity, key-escaping tests | M |
| S2 | Sync metadata storage (`sync_row`, `sync_outbox`, `sync_cursor`, `sync_account`) in SQLDelight **and** KStore; DAOs record changes in the same transaction (incl. roster-sync rows and cascaded deletes) | Tests per DAO method on both backends: outbox contents after each write; coalescing | L |
| S3 | Push worker: batching, multi-path PATCH, debounce, backoff, BLOCKED state, rule-rejection handling | MockEngine tests: success, 401 refresh, rejection → pull → re-apply, offline queueing | M |
| S4 | Pull + applier: cursors with overlap, parent-first apply, deferred FKs, tombstones, echo suppression, parked orphans | Two-fake-device tests in `commonTest` (shared fake transport) converge for the scenarios in §4.6 | L |
| S5 | Doorbell SSE + lifecycle (foreground only on mobile, reconnect, `auth_revoked`) | Fake SSE tests; manual test on 4 targets | M |
| S6 | Security rules + per-collection validation, emulator tests in CI | Emulator suite: other uid denied, anonymous denied, stale rev rejected, bad types rejected | M |
| S7 | Auth repository: sign-in Google/Apple (+email?), state flow, sign-out, per platform (§6); JVM REST auth client with persisted refresh token | Sign-in works on 4 targets; JVM session survives restart | L |
| S8 | Link anonymous → provider; first-sign-in decision (upload / download / merge / use account / cancel); catalogue-scale dedupe | Tests for each case incl. `credential-already-in-use` | M |
| S9 | Sign-out keep/remove, account deletion (server + Auth + local choice), deleted-elsewhere handling | Tests + manual | M |
| S10 | `SyncStatus` UI model wired into bars/settings per the design session | Screens match canvas | M |
| S11 | Tombstone compaction + full-resync fallback; `schemaVersion` migration gate | Tests with old cursor | S |
| S12 | Web storage hardening: move the web store from `localStorage` to IndexedDB (or OPFS SQLite), remove `clearOnError` for synced data; single-tab leader (Web Locks) for the sync engine | Multi-tab test, 20 MB dataset test | M |
| S13 | Privacy: RTDB in `europe-west1`, Firebase data-processing terms accepted, privacy policy, a way to send a teacher their account data on request (`ux.md`, "Export"); optional encryption of student names (Q6) | Checklist signed off by Felix | S–M |

Order: S0 → S1 → S2 → (S3, S4) → S5 → S6 → S7 → S8 → S9 → S10; S11–S13 before public release. S12 can run in parallel any time and is worth doing first on web.

## 8. Risks

- **R1 SSE on wasmJs / iOS:** Ktor's SSE support differs per engine; fallback is a browser `EventSource` actual on web and periodic pulls (every 30 s while foreground) anywhere it fails. Real-time degrades to "within 30 s", sync stays correct.
- **R2 Ordering/cursor edge cases:** server timestamps are not a strict sequence across concurrent writes; mitigated by the overlap window + idempotent rev-based apply. Covered by two-device tests.
- **R3 Web storage:** `localStorage` quota (~5 MB) and `clearOnError = true` can wipe the outbox → unsynced changes lost. Fix in S12.
- **R4 Two local DAO implementations:** every sync rule must be implemented twice; mitigated by shared contract tests. Long term, one SQL backend on web (SQLDelight web worker driver + OPFS) would remove the duplication (Q7).
- **R5 GDPR for minors' data:** names and grades of pupils are personal data; the teacher (or school) is controller, Felix the processor. Some German schools/Länder forbid US-owned clouds for pupil data even in EU regions. Mitigations: `europe-west1`, DPA, optional client-side encryption of student names, sync off by default (opt-in). Since 2027-01-01 (Felix) no agreement is offered to schools; users accept terms for students' data before the first synchronisation ([README](README.md), "Decided").
- **R6 Spark connection limit:** 100 simultaneous connections; one doorbell stream per open device. Beyond that, Blaze pay-as-you-go (cheap at this data size) — needs a billing account.
- **R7 Apple sign-in on desktop JVM** needs an https page (Apple forbids loopback redirects); solved by a small "desktop sign-in" page on the web app's domain (§11).
- **R8 Firebase/Google dependency:** contained by `SyncTransport`; data is plain JSON, exportable.

## 9. Facts the UX design needs

**Sync states the UI must show** (one `SyncStatus` flow; the design decides where: bar icon, settings row, sheet):

| State | When | What the user should understand | Suggested affordance |
|---|---|---|---|
| **Signed out / local only** | Default; anonymous user | Data is only on this device | "Sign in to sync" entry in settings; no nagging in the bars |
| **Signing in** | Browser/OS sheet open (desktop: system browser opens, app waits) | Waiting for Google/Apple | Spinner + "Continue in your browser" on desktop, Cancel |
| **First sync — uploading** | First device, linking | "Uploading 312 items" with progress | Blocking only the first seconds; app usable meanwhile |
| **First sync — downloading** | New device | "Downloading your data" with progress | Show empty-state skeletons until done |
| **First sync — decision needed** | Both device and account have data | Choose Merge / Use account data / Cancel, with counts per side ("This device: 3 classes, 2 rubrics, 41 students · Account: 5 classes…") | Sheet (phone) / dialog (desktop); nothing changes until chosen |
| **Syncing** | Push or pull in flight | Normal, transient | Subtle animated icon; never block input |
| **Synced** | Outbox empty, stream connected | "All changes saved to your account" + last sync time in details | Quiet check icon (or no icon at all) |
| **Offline · N pending** | No network, outbox has N rows | Changes are safe on this device and will upload later | Cloud-off icon with count badge; details: "3 changes waiting · last synced 10:42" |
| **Offline · 0 pending** | No network, nothing pending | Fine, but other devices' changes won't arrive | Cloud-off icon, no badge |
| **Error · retrying** | Server/network errors, backoff running | Will retry automatically | Warning icon; details show "Retrying in 30 s" + Retry now |
| **Error · blocked** | A batch keeps failing for a non-network reason | Some changes can't be uploaded | Error icon; details list the affected items; Retry / Contact support (diagnostics) |
| **Sign-in expired** | Refresh token revoked (password change, account disabled, signed out elsewhere) | Changes are kept locally; sign in again to continue syncing | Banner/row "Sign in again to keep syncing"; pending count stays visible |
| **Update required** | Server raised the minimum schema (§14 of the architecture doc); this app version may no longer write | Work continues locally and is kept; update the app to sync again | Banner/row "Update the app to keep syncing" + store link; pending count visible |
| **Account deleted elsewhere** | 401/`auth_revoked` after deletion | Account no longer exists | Dialog: keep local copy / remove |
| **Change discarded (rare)** | Own offline edit hit a row deleted on another device | "1 change could not be applied: Lena Hoffmann was deleted on another device" | Snackbar or entry in sync details; no blocking dialog |

There is **no conflict-resolution dialog**: concurrent edits of the same cell resolve to the change that synced last; deletes win over edits (§4.6).

**How fast is "real-time":** while the app is open and online on both devices, a change appears on the other device in about **1–3 s** (1.5 s write debounce + push + doorbell + pull). Phones/tablets in the background do not receive changes; they catch up within a second or two of coming to the foreground. If SSE is unavailable on a platform, the fallback is "within 30 s". Offline changes upload as soon as a connection returns.

**First sign-in:** first device → silent upload; new device → download; both have data → the decision sheet above. Signing in never deletes data without that explicit choice. Duplicates can appear after a merge (except identical catalogue scales, which are merged).

**Sign-out:** pushes pending changes first if online; then asks **Keep a copy (stops syncing)** (preselected) vs **Remove data from this device**; warns with the count if unsynced changes would be lost.

**Other screen-relevant facts**

- Sync is **opt-in**: until the teacher signs in, nothing leaves the device (the public catalogue import keeps working as today).
- Every edit is saved locally first; the existing "Saved" label in headers stays truthful offline. A second, separate indicator says whether it is in the cloud.
- Undo snackbars keep working with sync (Undo is a new change).
- Settings needs: account row (provider, email), sync status + "last synced", "Sync now", devices list (optional, from `meta/devices`), sign out, delete account (with re-auth), privacy info ("Stored in the EU, Belgium").
- Desktop sign-in opens the **system browser**; the app shows a waiting state and comes back to the front after success.
- Web: sign-in uses a popup; blocked popups need a fallback message. Multiple open tabs: only one tab syncs, the others update from it.
- Long first sync (thousands of grades) is still small (a few MB): seconds, not minutes, on normal connections.
- Deleting an account is irreversible and removes the data on all devices; the screen must say so.

## 10. Open questions for Felix

- **Q1** Go with Firebase RTDB REST + own engine (recommended), or switch to Supabase now to get Postgres, EU-only hosting and a non-Google stack?
- **Q2** Providers: Google + Apple on all platforms? Email (link or password)? Is Apple on desktop JVM needed at launch (requires a hosted redirect page)?
- **Q3** Should sync stay opt-in, and should anonymous (unsigned) users keep working forever with local data only?
- **Q4** Is a quiet "also changed on another device" note wanted, or is silent last-sync-wins enough?
- **Q5** Merge on first sign-in: is automatic de-duplication of identical catalogue scales OK; anything else to de-duplicate (students with the same name in the same class)?
- **Q6** GDPR: is EU region + DPA enough for your target schools, or do you want client-side encryption of student names (needs a passphrase/key on each device)?
- **Q7** Web storage: OK to move the web store from `localStorage` to IndexedDB (or to SQLDelight with an OPFS worker, unifying the DAO code)?
- **Q8** Should weighted-grade calculator data and app preferences sync too?
- **Q9** The brief mentions "export/import of grade scales" via RTDB — the code only *imports* from the public catalogue. Is there an export/sharing feature planned (e.g. share a rubric with a colleague)? That would be a separate, shared path outside `/users/{uid}`.
- **Q10** Is a Blaze (pay-as-you-go) billing account acceptable once usage exceeds the free tier?

## 11. Research: Google, Apple and email sign-in on desktop JVM

**Question:** is there a Firebase Auth API that does the provider sign-in for a desktop app, so no own redirect page is needed?

**Answer: not for Apple.** Firebase Auth has no desktop SDK and no device-code flow. Its REST API (`accounts:signInWithIdp`) only *exchanges* a provider credential (Google/Apple ID token or OAuth code) for a Firebase session — it does not run the browser part. The browser part differs per provider:

- **Google:** works without any page of ours. Google allows **loopback redirects** (`http://127.0.0.1:<port>`) for "Desktop app" OAuth clients with PKCE. The app opens the system browser, receives the code on a local port, gets a Google ID token and calls `signInWithIdp` (`postBody=id_token=…&providerId=google.com`).
- **Apple:** Apple only accepts **https** return URLs on a verified domain (no `localhost`, no IP), and with the `email`/`name` scopes it delivers the result as an **HTTP POST** (`response_mode=form_post`), which a static page cannot read. Firebase's own page for this is `https://<project>.firebaseapp.com/__/auth/handler`, the return URL registered with Apple for every Firebase Apple setup (Android uses it too, through a Custom Tab). But that handler only works as part of the **Firebase JS SDK** flow (popup/redirect) in a browser page — a desktop app cannot call it directly.
- **Email/password:** pure REST (`accounts:signInWithPassword`, `accounts:signUp`, `accounts:sendOobCode` for verification and password reset). Our own Compose screen, no browser. Email *link* sign-in would need a page or deep link again → prefer email + password on desktop.

**Changed 2026-12-31** (gradingscale2#279): for Google the page below no longer uses `signInWithPopup`; it asks Google for the email by itself, like the web app (§6). Apple's part is unchanged.

**Proposed solution — a "desktop sign-in" page on the web app (no extra backend):**

1. The desktop app starts a loopback listener on a random port and opens the system browser at `https://<web-app-domain>/desktop-signin?port=<p>&state=<random>`.
2. That page is part of the existing wasm/JS web deployment (nginx). It uses the **Firebase JS SDK** (already loaded by the web app) with `signInWithPopup` / `signInWithRedirect` for Apple (and, if wanted, Google), so Firebase's `__/auth/handler` handles Apple's form-post.
3. After success, the page navigates to `http://127.0.0.1:<p>/callback#state=…&refreshToken=…` (navigation, not `fetch`, so browsers' private-network restrictions do not apply). The loopback server serves a tiny page that reads the fragment (fragments are never sent over the network or logged) and posts it to itself; the app checks `state`.
4. The desktop REST auth client stores the Firebase **refresh token** in the OS keychain and from then on refreshes ID tokens itself (`securetoken.googleapis.com/v1/token`).

Recommended variant: use this page for **Apple and Google** on desktop (one flow, no separate Google desktop OAuth client); email/password stays native. Alternative: Google via loopback + PKCE directly, page only for Apple.

Hosting details: the web app is served by your own nginx (not Firebase Hosting). For Firebase popup/redirect flows on a non-Firebase domain, Google recommends **proxying `/__/auth/` to `<project>.firebaseapp.com`** and setting `authDomain` to your own domain (self-hosting the handler files does *not* work for Apple). That is a few lines in `docker/nginx.conf`, and it also avoids the third-party-storage problems of `signInWithRedirect` in Safari/Firefox for the web app itself. Apple additionally needs the domain verified (`/.well-known/apple-developer-domain-association.txt`) and the Services ID configured in the Firebase console. Firebase Hosting (free `*.web.app`) is the alternative if you prefer not to touch nginx.

## 12. Research: persistent SQLite on the web (replacing `localStorage`)

- State of the art (PowerSync's "May 2026 update"): SQLite in the browser persists in the **Origin Private File System (OPFS)**. `OPFSCoopSyncVFS` (wa-sqlite) is "a good general-purpose VFS"; the **OPFS SyncAccessHandle pool** ("opfs-sahpool", used by sqlite-wasm) needs no COOP/COEP headers but allows one connection per file; `IDBBatchAtomicVFS` (IndexedDB) is "a good fallback". Browser support for the OPFS options: Chrome 108+, Safari 16.4+, Firefox 111+. Caveats: multi-tab needs coordination; Safari private mode has no OPFS.
- **AndroidX SQLite** now has a web worker driver (`WebWorkerSQLiteDriver`; androidx.sqlite 2.7.x — status to be verified in its release notes).
- **`com.eygraber:sqldelight-androidx-driver-opfs`** (pre-release **0.5.0-alpha.11**, Sept 2026) is a SQLDelight driver on top of it: database files are "persisted in the browser's Origin Private File System", worker embedded (no extra JS file), multi-tab modes `PauseOnHidden` (default), `Shared` (one elected tab owns the DB and proxies others via BroadcastChannel) and `Single`. Alpha.
- Consequence: the web target can use the **same SQLDelight schema, queries and DAOs** as Android/iOS/JVM. The KStore DAO implementations, the `wasmjs-storage` module and the duplicated sync code go away (removes risks R3 and R4). Only constraint: the web driver is asynchronous, so the SQLDelight database must be generated with `generateAsync = true` (all platforms then use the suspend API).
- Plan: a spike ticket first (driver + async generation + one DAO + multi-tab mode `Shared` + migration of existing `localStorage` data into SQLite on first start). Fallback if the alpha driver is not good enough: keep KStore but swap its codec from `localStorage` to IndexedDB, and keep the two DAO implementations.

## 13. Existing Kotlin sync libraries (search of GitHub, klibs.io, Maven Central, community posts — Dec 2026)

Felix's question: sync is a common problem, so is there a Kotlin Multiplatform library that already implements the engine (outbox, push/pull, conflicts, statuses), leaving us only the transport and the persistence?

| Library | Targets | Web / wasmJs | Backend | Maturity | Fit |
|---|---|---|---|---|---|
| **SyncForge** 2.0.0 (Jul 2026), `studio.syncforge` | Android, iOS, JVM, macOS | JS "experimental — not published to Central", no wasm | Own REST push/pull contract, or transports (REST/Ktor, GraphQL, Supabase, Firebase); BYO entity store (stable only on unreleased main) | 1 maintainer, ~40 stars; "no built-in schemaVersion migrate API yet" | Closest match — but no web |
| **PowerSync** 1.16 | Android, iOS, JVM | "Experimental… not ready for production" | PowerSync Service + Postgres/MongoDB/MySQL + own write endpoint | Company-backed, paid cloud from $49/month | Web blocker, needs Postgres |
| **Store5** 5.1.0-alpha (`org.mobilenativefoundation.store`) | Android, iOS, JVM (JS) | wasm not listed | Any (`Updater`, `Bookkeeper`) | Widely used for caching | Not a sync engine: per-key write queue not documented as persistent, no pull/cursor |
| **buoyient** syncable-objects 0.1.x | Android, iOS, JVM | No | Fixed HTTP/JSON convention (`id`, `reference_id`, `version`) | 4 stars, no releases | Too early |
| **KSync** 1.3.0 | Android, iOS, JVM | "soon" | Own worker | 1 star; outgoing queue only, no pull | No |
| **Syncox** 1.0.0 | Android, iOS, JVM | No | Not documented | Two releases on one day (Jul 2026) | No |
| **Horus** 0.17 | Android, iOS | No | Own server protocol | Pre-1.0 | No |
| **synk** (CharlieTap) | Android, JVM | No | Merge logic only (CRDT metadata) | Last push Nov 2023 | No |
| **Turso Sync** | Kotlin SDK Android only | No | Turso Cloud | Technical preview | No |

**Conclusion:** several KMP sync engines appeared in 2026, but none supports **wasmJs with persistent storage** together with a **backend-agnostic transport** at a maturity we can rely on. Web is one of our four targets, so we build the engine ourselves (`:core:sync`) and borrow proven ideas: pluggable conflict policies and a mock server for multi-device tests (SyncForge), queue-vs-squash strategies and a rebase hook for pending changes (buoyient), Store5's Bookkeeper as the record of failed syncs. Revisit SyncForge when it publishes a wasmJs target and a schema-migration API; our `SyncTransport` + `SyncCollection<T>` seams would make switching possible.

## Sources

- [GitLive firebase-kotlin-sdk (README)](https://github.com/GitLiveApp/firebase-kotlin-sdk) and [releases (v3.0.0, 7 Dec 2026: "Wasm support for all modules")](https://github.com/GitLiveApp/firebase-kotlin-sdk/releases); [Maven: firebase-analytics-wasm-js 3.0.0](https://repo1.maven.org/maven2/dev/gitlive/firebase-analytics-wasm-js/3.0.0/)
- [Firebase Realtime Database REST API reference (streaming, ETag, server values)](https://firebase.google.com/docs/reference/rest/database/)
- [RTDB REST: saving data (PUT/PATCH, conditional requests)](https://firebase.google.com/docs/database/rest/save-data)
- [Firebase blog: Introducing conditional REST requests](https://firebase.blog/posts/2017/07/introducing-conditional-rest-requests)
- [Firebase Auth REST API (signInWithIdp, signUp, token refresh)](https://firebase.google.com/docs/reference/rest/auth)
- [RTDB locations (europe-west1)](https://firebase.google.cn/docs/database/locations?hl=en)
- [Firebase pricing](https://firebase.google.com/pricing)
- [supabase-kt feature page (targets, Public Alpha v4)](https://supabase.com/features/client-library-kotlin)
- [Supabase free project pausing](https://supabase.com/docs/guides/platform/free-project-pausing)
- [Supabase pricing](https://supabase.com/pricing)
- [PowerSync supported platforms](https://docs.powersync.com/resources/supported-platforms.md), [Kotlin SDK reference](https://docs.powersync.com/client-sdks/reference/kotlin), [powersync-kotlin](https://github.com/powersync-ja/powersync-kotlin), [pricing](https://www.powersync.com/pricing), [open source](https://powersync.com/open-source)
- [Firebase: Realtime Database automated backups](https://firebase.google.com/docs/database/backups)
- [SyncForge (GitHub)](https://github.com/Arsenoal/syncforge), [klibs.io](https://klibs.io/project/Arsenoal/syncforge), [Maven versions](https://mvnrepository.com/artifact/studio.syncforge/syncforge/versions)
- [Store5: Mutable Store](https://store.mobilenativefoundation.org/docs/concepts/store5/mutable-store), [Bookkeeper](https://store.mobilenativefoundation.org/docs/concepts/store5/bookkeeper)
- [buoyient](https://github.com/lauren2020/buoyient), [KSync](https://klibs.io/project/AlirezaJavan/KSync), [syncox-core](https://klibs.io/package/io.github.samiuzhong/syncox-core), [Horus sync client](https://deepwiki.com/apptanksas/horus-sync-client-kmm), [synk](https://awesome.ecosyste.ms/projects/github.com%2FCharlieTap%2Fsynk)
- [Turso Sync](https://docs.turso.tech/sync), [Turso Kotlin SDK](https://docs.turso.tech/sdk/kotlin)
- [Kotbase on klibs.io](https://klibs.io/project/jeffdgr8/kotbase)
- [Atlas Device SDKs deprecation](https://mongodb.com/docs/atlas/device-sdks/deprecation)
- [Firebase: Authenticate using Apple with JavaScript](https://firebase.google.com/docs/auth/web/apple), [on Android](https://firebase.google.com/docs/auth/android/apple)
- [Firebase: best practices for signInWithRedirect (proxy `/__/auth/`)](https://firebase.google.com/docs/auth/web/redirect-best-practices)
- [RTDB locations (location fixed at creation; multiple instances on Blaze)](https://firebase.google.com/docs/database/locations)
- [PowerSync: The current state of SQLite persistence on the web (May 2026)](https://powersync.com/blog/sqlite-persistence-on-the-web)
- [sqldelight-androidx-driver releases (OPFS web driver)](https://github.com/eygraber/sqldelight-androidx-driver/releases), [AndroidX SQLite release notes](https://developer.android.com/jetpack/androidx/releases/sqlite)
- Code: `felix-leyva/gradingscale2@a4bf955` — `data/network`, `data/authFirebase`, `data/persistance/db/src/commonMain/sqldelight/…/*.sq`, `data/persistance/wasmjs-storage`, `gradle/libs.versions.toml`
