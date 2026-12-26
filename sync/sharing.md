# Sharing grade scales and rubrics: public copies

> Status: draft v0.1, 2026-12-26 · owner: sync-machinery session · readers: Felix, the sync-UX design session (canvas `RkkPWwnruJ4iLHyBHH5K1E`).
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
- **Sharing requires an account** (not anonymous). **Browsing and importing do not**: the anonymous session that already reads the catalogue is enough. Sharing is independent of the sync engine: it needs only Auth + REST, so it **can ship before full sync**, right after the account tickets.

## 3. RTDB layout (EU instance, next to `/users`)

```
/shared/v1/
  items/{shareId}                 full snapshot, read on preview/import
    type: "gradeScale" | "rubric"
    meta:    { country: "DE",        // ISO 3166-1 alpha-2, required
               city?: "München", name: "...", subject?: "...", sharedBy?: "...",
               language: "de", gradeCount | criteriaCount, levelCount }
    payload: { ...same field names/codec as the sync entities, nested as one aggregate...,
               gradeScale?: { ... },          // embedded for rubrics
               gradeScaleShareId?: "..." }
    v: 1                                     // payload schema version (same gate idea as architecture §14)
    createdAt: {".sv":"timestamp"}
    listed: true                             // false = only reachable by link (phase 2)
    curated?: true                           // official entries (migrated catalogue, see §7)
  index/gradeScales/{shareId}     small search entry, only when listed
  index/rubrics/{shareId}         { country, name, city, subject, nameKey, cityKey, subjectKey, count, createdAt }
  owners/{shareId}: uid           private; rules use it for delete; readable only by its owner
  reports/{shareId}/{uid}: { reason, at }
/users/{uid}/shares/{shareId}     the owner's list "My shared items" (synced like other user rows)
/users/{uid}/meta/lastShareAt     rate limit
```

**Search.**
- Query: `GET /shared/v1/index/rubrics.json?orderBy="country"&equalTo="DE"` (needs `.indexOn: ["country"]`).
- The client caches the result and filters locally by text on `nameKey`, `cityKey` and `subjectKey` (lower-case, diacritics stripped).
- An index entry is about 200 B, so 2,000 shares in one country ≈ 400 KB. That is fine for a long time.
- If one country grows beyond that:
  - Page with a composite `countryCreated = "DE|<createdAt>"` and `limitToLast`.
  - Or move search to a real index (Algolia or Typesense) without touching `items`.

**Publish.**
- One multi-path `PATCH` at the root (atomic): `items/{id}`, `index/{type}/{id}` (if listed), `owners/{id}`, `/users/{uid}/shares/{id}` and `/users/{uid}/meta/lastShareAt`.
- Root-level multi-path PATCH and its rule evaluation belong to the RTDB emulator spike (architecture S0).

**Stop sharing.** A multi-path delete of `items`, `index` and `owners`, plus the owner's `shares` row marked deleted.

## 4. Security rules sketch

```json
"shared": { "v1": {
  "items": { "$shareId": {
    ".read": "auth != null",
    ".write": "auth != null && auth.token.firebase.sign_in_provider !== 'anonymous' && ((!data.exists() && newData.exists() && (!root.child('users/' + auth.uid + '/meta/lastShareAt').exists() || root.child('users/' + auth.uid + '/meta/lastShareAt').val() < now - 30000)) || (data.exists() && !newData.exists() && root.child('shared/v1/owners/' + $shareId).val() === auth.uid))",
    ".validate": "!newData.exists() || (newData.hasChildren(['type','meta','payload','v','createdAt','listed']) && newData.child('createdAt').val() === now && newData.child('type').val().matches(/^(gradeScale|rubric)$/) && newData.child('meta/country').val().matches(/^[A-Z]{2}$/) && newData.child('meta/name').isString() && newData.child('meta/name').val().length <= 120 && (!newData.child('meta/city').exists() || newData.child('meta/city').val().length <= 80) && !newData.child('curated').exists())"
  } },
  "index": { "$type": { ".read": "auth != null", ".indexOn": ["country"],
    "$shareId": { ".write": "auth != null && auth.token.firebase.sign_in_provider !== 'anonymous' && (root.child('shared/v1/owners/' + $shareId).val() === auth.uid || (!data.exists() && newData.parent().parent().parent().child('owners/' + $shareId).val() === auth.uid))" } } },
  "owners": { "$shareId": {
    ".read": "auth != null && data.val() === auth.uid",
    ".write": "auth != null && auth.token.firebase.sign_in_provider !== 'anonymous' && ((!data.exists() && newData.val() === auth.uid) || (data.val() === auth.uid && !newData.exists()))" } },
  "reports": { "$shareId": { "$uid": { ".write": "auth != null && auth.uid === $uid" } } }
} }
```

- **Immutable:** existing items can only be deleted (by their owner), never changed. A new version means a new share. "Replace my earlier share" can be a UI convenience that publishes new and deletes old.
- **Curated entries** are written only by Felix (console or Admin SDK, which bypasses rules). Clients cannot set `curated`.
- **Abuse limits:** sign-in required, 30 s rate limit, field lengths, moderation. RTDB rules cannot bound total payload size or array lengths. On Blaze, a Cloud Function validator (size, counts, profanity) is the escalation path.
- **Must be proven on the emulator** (adds to architecture S0):
  - The index write sees `owners` from the same multi-path PATCH.
  - `root` vs. `newData` behaviour in that PATCH.
  - The rate-limit check against the *old* `lastShareAt`.

## 5. Local changes and use cases

- **Migration:** `ALTER TABLE grade_scale ADD COLUMN source_share_id TEXT;` and the same on `rubric` (SQLite 3.18-safe). The column is part of the synced row.
- **Share use case:**
  1. Requires a non-anonymous session. Drafts (`is_draft = 1`) can't be shared. The rubric must load without errors (weights valid).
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
- **Not signed in → "Share"** asks to sign in first. Search and import work without an account.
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
| SH2 | RTDB rules for `/shared` + emulator tests (create, owner-only delete, immutable, rate limit, anonymous read, anonymous write rejected, `curated` rejected) | architecture S0 spike |
| SH3 | `SharedCatalogRemote` (publish multi-path, delete, index query, item GET) with MockEngine tests | SH1 |
| SH4 | Share use case + share-form UI model | SH3, account tickets |
| SH5 | Search/preview UI model in `:feature:importer` (country filter, local text filter, cache) | SH3 |
| SH6 | Import use case: id remap, embedded-scale reuse, provenance, "already imported" | SH1 |
| SH7 | "My shared items" + stop sharing + report | SH4 |
| SH8 | Phase 2: domain, `.well-known` files, Android App Links, iOS Universal Links, web route, paste-link import, listed/unlisted | SH6, Q-S3 |
| SH9 | Copy the curated catalogue into `/shared` (`curated: true`) | catalogue move to EU |

## 10. Open questions

- **Q-S1** Author on shared items: none by default + optional free-text "shared by"? (proposal: yes)
- **Q-S2** Link-only shares (not in search) in phase 2? (proposal: yes)
- **Q-S3** Domain for links (e.g. `gradingscale.app`), or the existing web-app domain?
- **Q-S4** Moderation at the start = "Report" + deleting in the Firebase console?
- **Q-S5** Curated catalogue: mirror it into `/shared` (proposal) or keep separate?
- **Q-S6** Should a shared rubric's *descriptors* be optional to include (some teachers write class-specific notes there)?

## Sources

- RTDB REST (multi-path PATCH, queries, server values): https://firebase.google.com/docs/reference/rest/database
- Firebase Dynamic Links FAQ (shutdown 11 Jan 2027, recommended alternatives): https://firebase.google.com/support/dynamic-links-faq
- App Links / Universal Links guide: https://firebase.google.com/support/guides/app-links-universal-links
