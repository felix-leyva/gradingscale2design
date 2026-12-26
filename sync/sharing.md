# Sharing grade scales and rubrics: public copies

> Status: draft v0.3, 2026-12-26 (sharing without signing in; spike S0 results) · owner: sync-machinery session · readers: Felix, the sync-UX design session (canvas `RkkPWwnruJ4iLHyBHH5K1E`).
> Answers **Q9** of [`sync-options.md`](sync-options.md) ("is an export/sharing feature planned?"): yes. Felix, 2026-12-26: teachers share a grade scale or a rubric as a **copy**, findable by country (city optional), later also via a link that opens the app.
> Builds on the canonical decisions in `sync-options.md` §0.1 and [`sync-engine-architecture.md`](sync-engine-architecture.md): RTDB via REST in `europe-west1` (Blaze), with the public catalogue moving to that instance. It also takes into account review findings B1 (key encoding) and B2 (seeded scale ids) from [`sync-review-2026-12-26.md`](sync-review-2026-12-26.md).

## 1. Requirements (Felix, in short)

1. "Share" on a **grade scale** and on a **rubric**: nothing else is shared.
2. A share is a **copy**. Editing the original later does not change the shared copy, and the UI says so.
3. Sharing puts the copy online **automatically** (no manual work by Felix) in a public branch of the RTDB.
4. Metadata: **country (required)**, city (optional), a name for the shared item.
5. Colleagues find it in **search/import** and import it. Everyone then works with the same scale or rubric.
6. Every share has a **UUID** from day one, so that a later phase can create a **link** (WhatsApp, e-mail…) that opens the app and imports it.

## 2. Model

- **Share** = immutable snapshot + metadata, identified by `shareId`, a client-generated UUID. In links it is encoded as 22 characters of base64url (`3q2-7wAAQJmZ8Q2qVb1aWg`). That encoding is key-safe for RTDB (no `. $ # [ ] /`; see review B1).
- **Shared rubric** = rubric structure (rubric + criteria tree + custom levels + descriptors) **plus its grade scale embedded**. A rubric is unusable without its scale. If that scale was itself imported from a share, `gradeScaleShareId` is kept too.
- **Import** = a new local copy with **new local ids** and `source_share_id = shareId` (provenance). It then syncs like any user-created item. Colleagues' copies are independent of each other and of the original.
- **Stop sharing** removes the item from search and links. Copies already imported stay with the people who imported them.
- No student data is ever part of a share. Rubric descriptors are free text, so the share form says "visible to everyone".
- **Sharing does not require signing in** (Felix, 2026-12-26): every anonymous user can write rubrics and grade scales and can share them. Browsing and importing do not require it either. The anonymous Firebase session that already reads the catalogue is the identity of the share. It is still **not** a sync identity: nothing under `/users` is open to it. Sharing needs only Auth + REST, so it **can ship before accounts and before sync**.

## 3. RTDB layout (EU instance, next to `/users`)

```
/shared/v1/
  items/{shareId}                 full snapshot, read on preview/import
    type: "gradeScales" | "rubrics"
    meta:    { country: "DE",        // ISO 3166-1 alpha-2, required
               city?: "München", name: "...", subject?: "...", sharedBy?: "...",
               language: "de", gradeCount | criteriaCount, levelCount }
    payload: "<JSON>",                        // one string, so rules can limit its length: the sync codec's field names,
                                             // nested as one aggregate; gradeScale embedded for rubrics, gradeScaleShareId?
    v: 1                                     // payload schema version (same gate idea as architecture §14)
    createdAt: {".sv":"timestamp"}
    listed: true                             // false = only reachable by link (phase 2)
    curated?: true                           // official entries (migrated catalogue, see §7)
  index/gradeScales/{shareId}     small search entry, only when listed
  index/rubrics/{shareId}         { country, name, city, subject, nameKey, cityKey, subjectKey, count, createdAt }
  owners/{shareId}: uid           private; rules use it for delete; readable only by its owner
  reports/{shareId}/{uid}: { reason, at }
  byOwner/{uid}/{shareId}         { type, name }: the owner's list "My shared items"; readable only by that uid
  rate/{uid}                      { at, id }: rate limit
  pending/{shareId}               anonymous shares waiting for review; not readable by clients (§4)
/config/sharing                   { enabled, anonymousEnabled }: kill switches
```

**Search.**
- Query: `GET /shared/v1/index/rubrics.json?orderBy="country"&equalTo="DE"` (needs `.indexOn: ["country"]`).
- The client caches the result and filters locally by text on `nameKey`, `cityKey` and `subjectKey` (lower-case, diacritics stripped).
- An index entry is about 200 B, so 2,000 shares in one country ≈ 400 KB. That is fine for a long time.
- If one country grows beyond that:
  - Page with a composite `countryCreated = "DE|<createdAt>"` and `limitToLast`.
  - Or move search to a real index (Algolia or Typesense) without touching `items`.

**Publish.**
- One multi-path `PATCH` on `/shared/v1` (atomic): `items/{id}`, `index/{type}/{id}` (signed in) or `pending/{id}` (anonymous, §4), `owners/{id}`, `byOwner/{uid}/{id}` and `rate/{uid}`. `{type}` is `gradeScales` or `rubrics`.
- The rules of §4 passed spike S0 after one change on `items` (§4). The emulator ran them as they are; the real test instance ran a part, before that change (architecture §11.2).

**Stop sharing.** A multi-path delete of `items`, `index`, `pending`, `owners` and `byOwner`.

**Who can stop sharing.** Only the uid that shared.

- A **signed-in** owner can do it from any device.
- An **anonymous** owner can do it only from the install that shared. Reinstalling, clearing browser data or changing phones loses the anonymous uid (and app data is kept out of OS backups), so the item stays public until Felix removes it on request.
- On **sign-in**, the app hands its anonymous shares over to the account: with the still valid anonymous token it sets `owners/{id}` to the new uid and moves the `byOwner` entry, in one `PATCH` (the rules let the current owner do this). This needs no account linking. It happens before the anonymous session is dropped; if it fails, the shares stay with the anonymous uid.
- The desktop app must **persist** its anonymous session (today it is in memory, so every start is a new user).
- Anonymous accounts must never be cleaned up automatically in Firebase Auth, or their shares are orphaned.

## 4. Security rules sketch

These rules are the `/shared` part of `firebase/database.rules.json` in `gradingscale2`, tested there against the emulator. S0 (2026-12-26) also ran a part of the cases on a real test instance (architecture §11.2). The two clauses on deleting and creating `items`, added in the review of S0, ran on the emulator only.

```json
{ "rules": {
  "config": { "sharing": { ".read": "auth != null" } },
  "shared": { "v1": {
    "items": { "$id": {
      ".read": "auth != null",
      ".write": "auth != null && ((!data.exists() && newData.exists() && !root.child('shared/v1/index/gradeScales/' + $id).exists() && !root.child('shared/v1/index/rubrics/' + $id).exists() && !root.child('shared/v1/pending/' + $id).exists() && root.child('config/sharing/enabled').val() !== false && (auth.token.firebase.sign_in_provider !== 'anonymous' || root.child('config/sharing/anonymousEnabled').val() !== false) && !root.child('accountState/' + auth.uid).exists() && (!root.child('shared/v1/rate/' + auth.uid + '/at').exists() || root.child('shared/v1/rate/' + auth.uid + '/at').val() < now - 30000) && newData.parent().parent().child('rate/' + auth.uid + '/at').val() === now && newData.parent().parent().child('rate/' + auth.uid + '/id').val() === $id && newData.parent().parent().child('owners/' + $id).val() === auth.uid) || (data.exists() && !newData.exists() && !newData.parent().parent().child('index/gradeScales/' + $id).exists() && !newData.parent().parent().child('index/rubrics/' + $id).exists() && !newData.parent().parent().child('pending/' + $id).exists() && root.child('shared/v1/owners/' + $id).val() === auth.uid))",
      ".validate": "newData.hasChildren(['type','meta','payload','v','createdAt','listed']) && newData.child('createdAt').val() === now && newData.child('type').val().matches(/^(gradeScales|rubrics)$/) && newData.child('payload').isString() && newData.child('payload').val().length <= 200000 && newData.child('meta/country').val().matches(/^[A-Z]{2}$/) && newData.child('meta/name').isString() && newData.child('meta/name').val().length <= 120 && (!newData.child('meta/city').exists() || newData.child('meta/city').val().length <= 80) && !newData.child('curated').exists() && (auth.token.firebase.sign_in_provider !== 'anonymous' || newData.child('listed').val() === false)"
    } },
    "index": { "$type": { ".read": "auth != null", ".indexOn": ["country"],
      "$id": {
        ".write": "auth != null && ((!newData.exists() && root.child('shared/v1/owners/' + $id).val() === auth.uid) || (!data.exists() && auth.token.firebase.sign_in_provider !== 'anonymous' && newData.parent().parent().parent().child('owners/' + $id).val() === auth.uid && !root.child('shared/v1/items/' + $id).exists() && newData.parent().parent().parent().child('items/' + $id + '/type').val() === $type))",
        ".validate": "newData.hasChildren(['country','name','createdAt']) && newData.child('country').val().matches(/^[A-Z]{2}$/) && newData.child('name').isString() && newData.child('name').val().length <= 120",
        "$f": { ".validate": "$f.matches(/^(country|name|city|subject|nameKey|cityKey|subjectKey|count|createdAt)$/) && (newData.isNumber() || newData.val().length <= 120)" }
      } } },
    "pending": { "$id": {
      ".write": "auth != null && ((!newData.exists() && root.child('shared/v1/owners/' + $id).val() === auth.uid) || (!data.exists() && newData.parent().parent().child('owners/' + $id).val() === auth.uid && !root.child('shared/v1/items/' + $id).exists() && newData.parent().parent().child('items/' + $id + '/type').val() === newData.child('type').val()))",
      ".validate": "newData.hasChildren(['type','country','name','createdAt']) && newData.child('name').isString() && newData.child('name').val().length <= 120",
      "$f": { ".validate": "$f.matches(/^(type|country|name|city|subject|nameKey|cityKey|subjectKey|count|createdAt)$/) && (newData.isNumber() || newData.val().length <= 120)" }
    } },
    "owners": { "$id": {
      ".read": "auth != null && data.val() === auth.uid",
      ".write": "auth != null && ((!data.exists() && newData.val() === auth.uid && !root.child('shared/v1/items/' + $id).exists() && newData.parent().parent().child('items/' + $id).exists()) || data.val() === auth.uid)",
      ".validate": "newData.isString()"
    } },
    "byOwner": { "$uid": { ".read": "auth != null && auth.uid === $uid",
      "$id": {
        ".write": "auth != null && ((!newData.exists() && auth.uid === $uid) || (newData.exists() && newData.parent().parent().parent().child('owners/' + $id).val() === $uid && (auth.uid === $uid || root.child('shared/v1/owners/' + $id).val() === auth.uid)))",
        ".validate": "newData.hasChildren(['type','name']) && newData.child('name').val().length <= 120"
      } } },
    "rate": { "$uid": { ".write": "auth != null && auth.uid === $uid && newData.exists()",
      ".validate": "newData.child('at').val() === now && newData.child('id').isString()" } },
    "reports": { "$id": { "$uid": { ".write": "auth != null && auth.uid === $uid && !data.exists()", ".validate": "newData.child('reason').isString() && newData.child('reason').val().length <= 500" } } }
  } }
} }
```

- **Immutable:** an item can only be created or deleted (by its owner), never changed. "Replace my earlier share" publishes new and deletes old.
- **An item goes only with its entries:** it can be deleted only in a request that also removes its `index` and `pending` entries, and no item is created while such an entry exists under its id. Without the two clauses, an anonymous owner could delete an approved item and publish other content under the same id, which the search entry then showed without review (found in the review of S0, 2026-12-26).
- **Takedown:** remove `items`, `index`, `pending`, `owners` and `byOwner` together. An `index` or `pending` entry left behind blocks a new item under that id.
- **Curated entries** are written only by Felix (console or Admin SDK, which bypass rules). Clients cannot set `curated`.

**Review before search** (Felix, 2026-12-26). What an anonymous user shares appears in search **only after Felix approves it**. What a signed-in user shares appears at once.

- Anonymous publish writes `pending/{shareId}` (the future search entry plus `type`) instead of `index/…`, with `listed: false`. The rules refuse an index entry or `listed: true` from an anonymous session.
- Clients cannot read `pending`. Felix reviews with a small Admin SDK script on his computer. **Approve:** write `index/{type}/{id}`, set `items/{id}/listed: true`, delete `pending/{id}`. **Reject:** delete `items`, `owners`, `byOwner` and `pending`. A script is enough; no moderator view in the app (Felix, 2026-12-26).
- The app shows "Waiting for review" while its own item has no index entry, and drops it from "My shared items" if the item is gone.
- Until approval the item can be read only by someone who knows its id, which no screen hands out. Phase 2 links must not be offered for unapproved items.
- Handing shares over at sign-in does not approve them: they stay pending until Felix decides.

**Required before any deploy** (found in the review of S0; not in the rules yet; owner gradingscale2#126). The emulator accepts all of this today:

- `items` (also inside `meta`), `reports`, `rate` and `byOwner` need a `$other` validate whitelist and size limits: unknown fields of any size are stored.
- A report must be accepted only for an existing item: today any id takes one.
- `owners/{id}` needs a length limit.
- The review script must check that the item is still the version it showed (for example `createdAt`): an id is free again after a full removal.

The list for `/accountState` and `/users` is in architecture §6.4 (owner gradingscale2#108).

**Other limits.** A limit per uid stops accidents, not an attacker, because anonymous users can be created at will. It now protects the review queue and storage, not the search results:

- one item per 30 s and per uid, and only one item per request;
- no search, pending or owner entry without an item;
- payload at most 200,000 characters, short `meta` fields;
- `anonymousEnabled: false` stops anonymous publishing within seconds;
- "Report" on every item; Felix removes it.

If the queue is flooded: publish through a Cloud Function (Blaze) that limits by address, and Firebase App Check (not yet checked whether it covers RTDB **REST** and the desktop app).

**Store requirements.** Apple's guideline 1.2 requires apps with user-generated content to filter objectionable material, offer reporting with timely reaction, be able to block abusive users, and publish contact information. This applies to sharing with or without sign-in. Needed before release: a basic word filter at publish, "Report", a `banned/{uid}` list in the rules (of little use against anonymous users), and a contact address in the app: **`<CONTACT_EMAIL, to be provided by Felix>`** (he thinks he already has one and will look it up; needed before sharing is released).

**Personal data.** A share holds no email; the owner uid is private. City, "Shared by" and descriptor texts are free text and can name people: the share form says that everything is public, and an anonymous user who lost the install needs the contact address to have an item removed.

## 5. Local changes and use cases

- **Migration:** `ALTER TABLE grade_scale ADD COLUMN source_share_id TEXT;` and the same on `rubric` (SQLite 3.18-safe). The column is part of the synced row.
- **Share use case:**
  1. Uses the current session, anonymous or not (the app creates an anonymous one if there is none). Drafts (`is_draft = 1`) can't be shared. The rubric must load without errors (weights valid).
  2. Snapshot through the entity codec. Embed the scale.
  3. Publish (§3). Offline → "Sharing needs a connection"; it is **not** queued in the outbox, because publishing is an explicit online action with immediate feedback.
- **Import use case:**
  1. `GET items/{id}`. If `v` is newer than supported → "Update the app to import this".
  2. Remap every id (rubric, criteria, custom levels, descriptor keys; grade uuids of the scale) to new UUIDs, and remap `level_key` references accordingly.
  3. Resolve the embedded scale:
     - reuse a local scale with the same `source_share_id`, or an identical one (name, total points, grade list);
     - with deterministic ids for seeded scales (review B2), a seeded scale is recognised by its id;
     - otherwise create it.
  4. Insert in one transaction with `source_share_id`. If the user is signed in, the normal sync picks it up.
  5. Importing the same `shareId` again → "You already have this" + open it.
- **Merge dedupe hook:** at first sign-in, items with the same `source_share_id` on device and account are duplicates. This complements the merge rules in `sync-options.md`.

## 6. Links (phase 2)

- **Use HTTPS links, not a bare custom scheme.** `gradingscale://…` is not clickable in WhatsApp or e-mail and has no fallback.
- Use `https://<domain>/s/<code>` with:
  - **Android App Links:** `/.well-known/assetlinks.json`, `autoVerify` intent filter.
  - **iOS Universal Links:** `/.well-known/apple-app-site-association`, Associated Domains entitlement.
  - **Web:** the same URL is a route of the wasm web app (preview + import).
  - **Desktop:** no reliable OS handoff, so the import screen accepts a pasted link or code. A Conveyor-registered `gradingscale:` scheme is optional later.
- Host the `.well-known` files and the fallback on your own domain (Firebase Hosting or the existing web hosting).
- **Not Firebase Dynamic Links:** deprecated, shutting down on **11 January 2027**.
- **Listed vs. link-only:** `listed: false` skips the index entry. The UUID is unguessable, so the item is effectively private-by-link. That is acceptable for content without personal data.
- **WhatsApp preview:** a generic Open Graph card from the static page. Per-item titles need server rendering (Hosting rewrite + Cloud Function), which is optional.

## 7. Existing curated catalogue

- Today: `countriesAndGrades` + `gradeScales/{country}_{name}`, which move to the EU instance per the canonical decision.
- Proposal: also copy each entry into `/shared/v1/items` with `curated: true` and show those first in search ("official"). That gives one search UI for both.
- The old nodes stay readable for installed app versions until they age out (Q-S5).

## 8. Facts the UX design needs (sharing)

- **Entry points:** "Share" on a grade scale and on a rubric (editor/detail overflow). "Search shared" inside the existing import flow, with tabs or filter for scales and rubrics. "My shared items" in account/settings.
- **Share form:**
  - Country (**required**, picker, pre-filled from the device locale).
  - City (optional).
  - Name (pre-filled, editable).
  - Subject (optional, rubrics).
  - Optional "shared by" text (no author name by default).
  - Phase 2: "Public in search" / "Only people with the link".
  - Copy notice: "You're sharing a copy. Later changes to your rubric won't change the shared copy." Plus "Visible to everyone; don't include student names."
- **Not signed in → "Share"** shares right away. The form says once: "You're not signed in. It appears in search after a review, and you can only remove it from this installation." with an optional "Sign in".
- **Search results:** name, city, subject, number of grades or criteria/levels, share date, "official" badge for curated items. Country filter first, then text filter.
- **Preview** (read-only rubric/scale) → "Import". After import: "Imported — you have your own copy", with a provenance line on the item ("Imported from a shared rubric · DE · München").
- Already imported → "You already have this" + "Open".
- **My shared items:** list with date, "Copy link" (phase 2), "Stop sharing" (confirm: "Colleagues keep the copies they already imported").
- **Report** on the preview.
- **Offline:** share/search/import show an offline state. Nothing is queued.
- **Errors:** rate limit ("Please wait a moment before sharing again"), app too old for this item, item no longer shared (link to a deleted share).

## 9. Tickets

| Id | Ticket | Depends on |
|---|---|---|
| SH1 | Share DTOs (`ShareMeta`, aggregate payload reusing the entity codec) + `source_share_id` migration + codec round-trip tests | entity codec, B2 seeded-id migration |
| SH2 | RTDB rules for `/shared` + emulator tests (create, owner-only delete, immutable, rate limit, anonymous publish, kill switches, hand-over to an account, `curated` rejected) | architecture S0 spike |
| SH3 | `SharedCatalogRemote` (publish multi-path, delete, index query, item GET) with MockEngine tests | SH1 |
| SH4 | Share use case + share-form UI model | SH3, account tickets |
| SH5 | Search/preview UI model in `:feature:importer` (country filter, local text filter, cache) | SH3 |
| SH6 | Import use case: id remap, embedded-scale reuse, provenance, "already imported" | SH1 |
| SH7 | "My shared items" + stop sharing + report | SH4 |
| SH8 | Phase 2: domain, `.well-known` files, Android App Links, iOS Universal Links, web route, paste-link import, listed/unlisted | SH6, Q-S3 |
| SH9 | Copy the curated catalogue into `/shared` (`curated: true`) | catalogue move to EU |
| SH10 | Review script for anonymous shares: list `pending`, approve or reject (Admin SDK); "Waiting for review" in the app | SH2 |

## 10. Open questions

- **Q-S1** Decided (Felix, 2026-12-26): no author by default; it is shown only if the teacher fills in "Shared by".
- **Q-S2** Link-only shares (not in search) in phase 2? (proposal: yes)
- **Q-S3** Domain for links (e.g. `gradingscale.app`), or the existing web-app domain?
- **Q-S4** Moderation at the start = "Report" + deleting in the Firebase console?
- **Q-S5** Curated catalogue: mirror it into `/shared` (proposal) or keep separate?
- **Q-S6** Decided (Felix, 2026-12-26): descriptors are included by default, and the teacher can leave them out.

## Sources

- RTDB REST (multi-path PATCH, queries, server values): https://firebase.google.com/docs/reference/rest/database
- Firebase Dynamic Links FAQ (shutdown 11 Jan 2027, recommended alternatives): https://firebase.google.com/support/dynamic-links-faq
- App Links / Universal Links guide: https://firebase.google.com/support/guides/app-links-universal-links
