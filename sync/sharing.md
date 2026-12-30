# Sharing grade scales and rubrics: public copies

> Status: draft v0.7, 2026-12-27 (Q-S7 decided: an unconfirmed email address shares without review; v0.6: the review script of gradingscale2#140; v0.5: payload format and client behaviour from gradingscale2#127; v0.4: sharing without signing in; spike S0 results; rules completed in gradingscale2#126) · owner: sync-machinery session · readers: Felix, the sync-UX design session (canvas `RkkPWwnruJ4iLHyBHH5K1E`).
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

- **Share** = immutable snapshot + metadata, identified by `shareId`, a client-generated UUID. It is written as 22 characters of base64url (`3q2-7wAAQJmZ8Q2qVb1aWg`), in links and as the key in the database; the rules refuse any other form. That encoding is key-safe for RTDB (no `. $ # [ ] /`; see review B1).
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
               language: "de", gradeCount | criteriaCount, levelCount,
               by: "<sharer code>" }  // also in index and pending (gradingscale2#298)
    payload: "<JSON>",                        // one string, so rules can limit its length: the sync codec's field names,
                                             // nested as one aggregate; gradeScale embedded for rubrics, gradeScaleShareId?
    v: 1                                     // payload schema version (same gate idea as architecture §14)
    createdAt: {".sv":"timestamp"}
    listed: true                             // false = only reachable by link (phase 2)
    curated?: true                           // official entries (migrated catalogue, see §7)
  index/gradeScales/{shareId}     small search entry, only when listed
  index/rubrics/{shareId}         { country, name, city?, subject?, nameKey?, cityKey?, subjectKey?,
                                    count?, levelCount?, createdAt }
  owners/{shareId}: uid           private; rules use it for delete; readable only by its owner
  reports/{shareId}/{uid}         { reason, at }: at most one per user and version of the item
  byOwner/{uid}/{shareId}         { type, name, country, city?, createdAt }: the owner's list "My shared items";
                                  readable only by that uid
  rate/{uid}                      { at, id }: rate limit
  publishers/{uid}: code          the sharer code of this uid; readable only by that uid
  publisherUids/{code}: uid       or "retired" after the account was deleted; not readable by clients
  terms/{uid}                     { v, at }: the version of the sharing rules this uid accepted
  personReports/{shareId}/{uid}   { by, reason, at }: a report about the person behind an item
  pending/{shareId}               the index entry plus type: shares waiting for review; not readable by
                                  clients (§4)
/config/sharing                   { enabled, anonymousEnabled }: kill switches; termsVersion: see §4
/banned/{uid}                     any value: this uid cannot publish; written by Felix only (§4)
```

`{shareId}` is the 22-character code of §2. The rules accept the named fields only, with these limits:

| Field | Limit |
|---|---|
| `payload` | 200,000 characters, counted as UTF-16 units like Kotlin's `String.length` (an emoji counts 2) |
| `v` | whole number, 1 or more. A reader treats a higher `v` than its own as "update the app" |
| `name` | 120 characters. The rules accept an empty name, so the form has to require one |
| `country` | two capital letters |
| `city`, `subject`, `sharedBy` | 80 characters each |
| `language` | 35 characters |
| `gradeCount`, `criteriaCount`, `levelCount` | numbers. Optional and not checked against the payload, so a reader copes with a missing or wrong one |
| `nameKey`, `cityKey`, `subjectKey` | 120 characters each; the client cuts them after stripping accents, which can lengthen a text |
| `reason` | 500 characters: a short code (for example `person`), never the translated text |
| `owners/{shareId}` | 128 characters |

`count` in an entry is `criteriaCount` of a rubric or `gradeCount` of a grade scale.

**Reports.** A report needs an item that already exists and the server time as `at`. The same user can report an id again only when it holds a newer item than their report. Nobody can delete a report. The app (gradingscale2#131) sends `person` (names a student or another person), `offensive` or `other` as `reason`, always with the anonymous session, and the review script walks the `person` reports first.

**Payload** (gradingscale2#127, `core/domain` package `entities/sharing`; golden files in `src/jvmTest/resources/sharing/v1/`). One JSON object as a string:

```
gradeScales: { "gradeScale": { "id", "name", "totalPoints", "grades": [ { "id", "name", "percentage" } ] } }
rubrics:     { "rubricId", "rubric": <the synced rubric body>, "gradeScale": <as above>, "gradeScaleShareId": string | null }
```

- Local ids stay in the payload: import replaces them (§5) and recognises seeded scales by them.
- `v` counts per type, both 1. A change to the synced rubric body also raises `v` of rubrics.
- A reader checks the payload like a writer does (grades present with unique ids; rubric not a draft, with criteria, valid levels, its own scale) and reports anything else as unreadable. Unknown fields are ignored.
- `meta`: `gradeCount` of a scale; `criteriaCount` (main criteria) and `levelCount` of a rubric.

**Search.**
- Query: `GET /shared/v1/index/rubrics.json?orderBy="country"&equalTo="DE"` (needs `.indexOn: ["country"]`).
- The client caches the result and filters locally by text on `nameKey`, `cityKey` and `subjectKey` (lower-case, diacritics stripped).
- An index entry is about 200 B, so 2,000 shares in one country ≈ 400 KB. That is fine for a long time.
- If one country grows beyond that:
  - Page with a composite `countryCreated = "DE|<createdAt>"` and `limitToLast`.
  - Or move search to a real index (Algolia or Typesense) without touching `items`.

**Publish.**
- One multi-path `PATCH` on `/shared/v1` (atomic): `items/{id}`, `index/{type}/{id}` (signed in) or `pending/{id}` (anonymous), `owners/{id}`, `byOwner/{uid}/{id}`, `rate/{uid}`, `terms/{uid}` and, at the first publish, `publishers/{uid}` with `publisherUids/{code}`. `{type}` is `gradeScales` or `rubrics`.
- `index` or `pending` and `byOwner` are built from the same `meta` as the item. The rules refuse an entry that says something else, or leaves out a city or subject the item has.
- The rules of §4 passed spike S0 after one change on `items` (§4). The emulator ran them as they are; the real test instance ran a part, before that change (architecture §11.2).

**Stop sharing.** One multi-path delete of `items/{id}`, `index/gradeScales/{id}`, `index/rubrics/{id}`, `pending/{id}`, `owners/{id}` and `byOwner/{uid}/{id}`. Naming both index types is allowed, so the request does not depend on the type. `owners/{id}` cannot go before the item. If the item is already gone (removed by an admin who left the owner's entries), this request is refused. The app then reads `owners/{id}`: if it is its own uid, it removes everything but `items/{id}` (both index types, `pending`, `owners`, `byOwner`); else it removes only `byOwner/{uid}/{id}`.

**Outcomes** (gradingscale2#127). The server answers every refusal with 401, so after a refused or unanswered publish the app reads `owners/{id}` and `items/{id}/listed`: its own item means success. "Too soon" is inferred from the app's own last publish, else from the newest `createdAt` of `byOwner/{uid}`.

**Who can stop sharing.** Only the uid that shared.

- A **signed-in** owner can do it from any device.
- An **anonymous** owner can do it only from the install that shared. Reinstalling, clearing browser data or changing phones loses the anonymous uid (and app data is kept out of OS backups), so the item stays public until Felix removes it on request.
- **After sign-in**, once the data on the device belongs to the account, the app hands its anonymous shares over to it: with the still valid anonymous token it sets `owners/{id}` to the new uid and moves the `byOwner` entry, in one `PATCH` (the rules let the current owner do this). The new `byOwner` entry is the old one as it was read, with its numeric `createdAt`. Before that, the app checks which items still exist (`items/{id}/createdAt`) and hands over only those: for the others it sends neither `owners` nor `byOwner`, because an entry has to equal its item (§4) and one refused path refuses the whole request. If an item disappears in between, it checks again and repeats. After any other refusal it tries one item per request, so that one bad entry does not block the others. This needs no account linking. Signing in does not end the anonymous session. An account with email and password receives them only once its address is confirmed. If the hand-over fails, the shares stay with the anonymous uid, and the app tries again when the network returns or the app is visible.
- The desktop app must **persist** its anonymous session (today it is in memory, so every start is a new user).
- Anonymous accounts must never be cleaned up automatically in Firebase Auth, or their shares are orphaned.

## 4. Security rules sketch

These rules are the `/shared` part of `firebase/database.rules.json` in `gradingscale2`, tested there against the emulator. S0 (2026-12-26) also ran a part of the cases on a real test instance (architecture §11.2). Everything added since then ran on the emulator only: the two clauses on deleting and creating `items` (review of S0), and the field rules, the comparison of entries, the item a report needs and the guard on `owners` (gradingscale2#126), the ban clause (gradingscale2#139), and the sharer code, the accepted rules and person reports (gradingscale2#298).

```json
{
  "rules": {
    "config": {
      "sharing": { ".read": "auth != null" }
    },
    "shared": {
      "v1": {
        "items": {
          "$id": {
            ".read": "auth != null",
            ".write": "auth != null && ((!data.exists() && newData.exists() && !root.child('shared/v1/index/gradeScales/' + $id).exists() && !root.child('shared/v1/index/rubrics/' + $id).exists() && !root.child('shared/v1/pending/' + $id).exists() && root.child('config/sharing/enabled').val() !== false && (auth.token.firebase.sign_in_provider !== 'anonymous' || root.child('config/sharing/anonymousEnabled').val() !== false) && !root.child('accountState/' + auth.uid).exists() && !root.child('banned/' + auth.uid).exists() && (!root.child('shared/v1/rate/' + auth.uid + '/at').exists() || root.child('shared/v1/rate/' + auth.uid + '/at').val() < now - 30000) && newData.parent().parent().child('rate/' + auth.uid + '/at').val() === now && newData.parent().parent().child('rate/' + auth.uid + '/id').val() === $id && newData.parent().parent().child('owners/' + $id).val() === auth.uid && newData.child('meta/by').val() === newData.parent().parent().child('publishers/' + auth.uid).val() && newData.parent().parent().child('terms/' + auth.uid + '/v').val() === (root.child('config/sharing/termsVersion').exists() ? root.child('config/sharing/termsVersion').val() : 1)) || (data.exists() && !newData.exists() && !newData.parent().parent().child('index/gradeScales/' + $id).exists() && !newData.parent().parent().child('index/rubrics/' + $id).exists() && !newData.parent().parent().child('pending/' + $id).exists() && root.child('shared/v1/owners/' + $id).val() === auth.uid))",
            ".validate": "newData.getPriority() === null && $id.matches(/^[A-Za-z0-9_-]{22}$/) && newData.hasChildren(['type', 'meta', 'payload', 'v', 'createdAt', 'listed'])",
            "type": { ".validate": "newData.getPriority() === null && newData.val().matches(/^(gradeScales|rubrics)$/)" },
            "meta": {
              ".validate": "newData.getPriority() === null && newData.hasChildren(['country', 'name', 'by'])",
              "country": { ".validate": "newData.getPriority() === null && newData.val().matches(/^[A-Z]{2}$/)" },
              "name": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 120" },
              "by": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().matches(/^[A-Za-z0-9_-]{22}$/)" },
              "city": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 80" },
              "subject": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 80" },
              "sharedBy": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 80" },
              "language": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 35" },
              "gradeCount": { ".validate": "newData.getPriority() === null && newData.isNumber()" },
              "criteriaCount": { ".validate": "newData.getPriority() === null && newData.isNumber()" },
              "levelCount": { ".validate": "newData.getPriority() === null && newData.isNumber()" },
              "$other": { ".validate": false }
            },
            "payload": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 200000" },
            "v": { ".validate": "newData.getPriority() === null && newData.isNumber() && newData.val() >= 1 && newData.val() % 1 === 0" },
            "createdAt": { ".validate": "newData.getPriority() === null && newData.val() === now" },
            "listed": { ".validate": "newData.getPriority() === null && newData.isBoolean() && (auth.token.firebase.sign_in_provider !== 'anonymous' || newData.val() === false)" },
            "$other": { ".validate": false }
          }
        },
        "index": {
          "$type": {
            ".read": "auth != null",
            ".indexOn": ["country"],
            "$id": {
              ".write": "auth != null && ((!newData.exists() && root.child('shared/v1/owners/' + $id).val() === auth.uid) || (!data.exists() && auth.token.firebase.sign_in_provider !== 'anonymous' && newData.parent().parent().parent().child('owners/' + $id).val() === auth.uid && !root.child('shared/v1/items/' + $id).exists() && newData.parent().parent().parent().child('items/' + $id + '/type').val() === $type))",
              ".validate": "newData.getPriority() === null && newData.hasChildren(['country', 'name', 'by', 'createdAt']) && newData.child('city').val() === newData.parent().parent().parent().child('items/' + $id + '/meta/city').val() && newData.child('subject').val() === newData.parent().parent().parent().child('items/' + $id + '/meta/subject').val()",
              "country": { ".validate": "newData.getPriority() === null && newData.val() === newData.parent().parent().parent().parent().child('items/' + $id + '/meta/country').val()" },
              "name": { ".validate": "newData.getPriority() === null && newData.val() === newData.parent().parent().parent().parent().child('items/' + $id + '/meta/name').val()" },
              "by": { ".validate": "newData.getPriority() === null && newData.val() === newData.parent().parent().parent().parent().child('items/' + $id + '/meta/by').val()" },
              "city": { ".validate": "newData.getPriority() === null && newData.isString()" },
              "subject": { ".validate": "newData.getPriority() === null && newData.isString()" },
              "nameKey": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 120" },
              "cityKey": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 120" },
              "subjectKey": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 120" },
              "count": { ".validate": "newData.getPriority() === null && newData.isNumber() && newData.val() === ($type === 'rubrics' ? newData.parent().parent().parent().parent().child('items/' + $id + '/meta/criteriaCount').val() : newData.parent().parent().parent().parent().child('items/' + $id + '/meta/gradeCount').val())" },
              "levelCount": { ".validate": "newData.getPriority() === null && newData.isNumber() && newData.val() === newData.parent().parent().parent().parent().child('items/' + $id + '/meta/levelCount').val()" },
              "createdAt": { ".validate": "newData.getPriority() === null && newData.val() === newData.parent().parent().parent().parent().child('items/' + $id + '/createdAt').val()" },
              "$other": { ".validate": false }
            }
          }
        },
        "pending": {
          "$id": {
            ".write": "auth != null && ((!newData.exists() && root.child('shared/v1/owners/' + $id).val() === auth.uid) || (!data.exists() && newData.parent().parent().child('owners/' + $id).val() === auth.uid && !root.child('shared/v1/items/' + $id).exists() && newData.parent().parent().child('items/' + $id + '/type').val() === newData.child('type').val()))",
            ".validate": "newData.getPriority() === null && newData.hasChildren(['type', 'country', 'name', 'by', 'createdAt']) && newData.child('city').val() === newData.parent().parent().child('items/' + $id + '/meta/city').val() && newData.child('subject').val() === newData.parent().parent().child('items/' + $id + '/meta/subject').val()",
            "type": { ".validate": "newData.getPriority() === null && newData.isString()" },
            "country": { ".validate": "newData.getPriority() === null && newData.val() === newData.parent().parent().parent().child('items/' + $id + '/meta/country').val()" },
            "name": { ".validate": "newData.getPriority() === null && newData.val() === newData.parent().parent().parent().child('items/' + $id + '/meta/name').val()" },
            "by": { ".validate": "newData.getPriority() === null && newData.val() === newData.parent().parent().parent().child('items/' + $id + '/meta/by').val()" },
            "city": { ".validate": "newData.getPriority() === null && newData.isString()" },
            "subject": { ".validate": "newData.getPriority() === null && newData.isString()" },
            "nameKey": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 120" },
            "cityKey": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 120" },
            "subjectKey": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 120" },
            "count": { ".validate": "newData.getPriority() === null && newData.isNumber() && newData.val() === (newData.parent().child('type').val() === 'rubrics' ? newData.parent().parent().parent().child('items/' + $id + '/meta/criteriaCount').val() : newData.parent().parent().parent().child('items/' + $id + '/meta/gradeCount').val())" },
            "levelCount": { ".validate": "newData.getPriority() === null && newData.isNumber() && newData.val() === newData.parent().parent().parent().child('items/' + $id + '/meta/levelCount').val()" },
            "createdAt": { ".validate": "newData.getPriority() === null && newData.val() === newData.parent().parent().parent().child('items/' + $id + '/createdAt').val()" },
            "$other": { ".validate": false }
          }
        },
        "owners": {
          "$id": {
            ".read": "auth != null && data.val() === auth.uid",
            ".write": "auth != null && ((!data.exists() && newData.val() === auth.uid && !root.child('shared/v1/items/' + $id).exists() && newData.parent().parent().child('items/' + $id).exists()) || (data.val() === auth.uid && (newData.exists() || !newData.parent().parent().child('items/' + $id).exists())))",
            ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 128"
          }
        },
        "byOwner": {
          "$uid": {
            ".read": "auth != null && auth.uid === $uid",
            "$id": {
              ".write": "auth != null && ((!newData.exists() && auth.uid === $uid) || (newData.exists() && newData.parent().parent().parent().child('owners/' + $id).val() === $uid && (auth.uid === $uid || root.child('shared/v1/owners/' + $id).val() === auth.uid)))",
              ".validate": "newData.getPriority() === null && newData.hasChildren(['type', 'country', 'name', 'createdAt']) && newData.child('city').val() === newData.parent().parent().parent().child('items/' + $id + '/meta/city').val()",
              "type": { ".validate": "newData.getPriority() === null && newData.val() === newData.parent().parent().parent().parent().child('items/' + $id + '/type').val()" },
              "country": { ".validate": "newData.getPriority() === null && newData.val() === newData.parent().parent().parent().parent().child('items/' + $id + '/meta/country').val()" },
              "name": { ".validate": "newData.getPriority() === null && newData.val() === newData.parent().parent().parent().parent().child('items/' + $id + '/meta/name').val()" },
              "city": { ".validate": "newData.getPriority() === null && newData.isString()" },
              "createdAt": { ".validate": "newData.getPriority() === null && newData.val() === newData.parent().parent().parent().parent().child('items/' + $id + '/createdAt').val()" },
              "$other": { ".validate": false }
            }
          }
        },
        "rate": {
          "$uid": {
            ".write": "auth != null && auth.uid === $uid && newData.exists()",
            ".validate": "newData.getPriority() === null && newData.hasChildren(['at', 'id']) && newData.child('at').val() === now",
            "at": { ".validate": "newData.getPriority() === null" },
            "id": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 22" },
            "$other": { ".validate": false }
          }
        },
        "reports": {
          "$id": {
            "$uid": {
              ".write": "auth != null && auth.uid === $uid && newData.exists() && root.child('shared/v1/items/' + $id).exists() && (!data.exists() || data.child('at').val() < root.child('shared/v1/items/' + $id + '/createdAt').val())",
              ".validate": "newData.getPriority() === null && newData.hasChildren(['reason', 'at']) && newData.child('at').val() === now",
              "reason": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 500" },
              "at": { ".validate": "newData.getPriority() === null" },
              "$other": { ".validate": false }
            }
          }
        },
        "personReports": {
          "$id": {
            "$uid": {
              ".write": "auth != null && auth.uid === $uid && newData.exists() && root.child('shared/v1/items/' + $id).exists() && (!data.exists() || data.child('at').val() < root.child('shared/v1/items/' + $id + '/createdAt').val())",
              ".validate": "newData.getPriority() === null && newData.hasChildren(['by', 'reason', 'at']) && newData.child('at').val() === now",
              "by": { ".validate": "newData.getPriority() === null && newData.val() === root.child('shared/v1/items/' + $id + '/meta/by').val()" },
              "reason": { ".validate": "newData.getPriority() === null && newData.isString() && newData.val().length <= 500" },
              "at": { ".validate": "newData.getPriority() === null" },
              "$other": { ".validate": false }
            }
          }
        },
        "publishers": {
          "$uid": {
            ".read": "auth != null && auth.uid === $uid",
            ".write": "auth != null && auth.uid === $uid && ((!data.exists() && newData.exists() && !root.child('accountState/' + auth.uid).exists() && newData.parent().parent().child('publisherUids/' + newData.val()).val() === auth.uid) || (data.exists() && !newData.exists() && root.child('accountState/' + auth.uid).exists() && newData.parent().parent().child('publisherUids/' + data.val()).val() === 'retired'))",
            ".validate": "newData.getPriority() === null && newData.isString() && newData.val().matches(/^[A-Za-z0-9_-]{22}$/)"
          }
        },
        "publisherUids": {
          "$code": {
            ".write": "auth != null && ((!data.exists() && newData.val() === auth.uid && newData.parent().parent().child('publishers/' + auth.uid).val() === $code) || (data.val() === auth.uid && newData.val() === 'retired' && root.child('accountState/' + auth.uid).exists() && !newData.parent().parent().child('publishers/' + auth.uid).exists()))",
            ".validate": "newData.getPriority() === null && $code.matches(/^[A-Za-z0-9_-]{22}$/)"
          }
        },
        "terms": {
          "$uid": {
            ".write": "auth != null && auth.uid === $uid && newData.exists() !== root.child('accountState/' + auth.uid).exists()",
            ".validate": "newData.getPriority() === null && newData.hasChildren(['v', 'at']) && newData.child('at').val() === now",
            "v": { ".validate": "newData.getPriority() === null && newData.isNumber() && newData.val() === (root.child('config/sharing/termsVersion').exists() ? root.child('config/sharing/termsVersion').val() : 1)" },
            "at": { ".validate": "newData.getPriority() === null" },
            "$other": { ".validate": false }
          }
        }
      }
    }
  }
}
```

- **Sharer code** (gradingscale2#298, [`sharing-moderation.md`](sharing-moderation.md) §2): an item is accepted only with the writer's own code in `meta/by`, and `index` and `pending` must repeat it. `publishers/{uid}` and `publisherUids/{code}` are written only together and only once. After the deletion marker they go in one request: the first is removed, the second becomes `retired`, so no code is ever free again.
- **Accepted rules** (§3 there): an item needs `terms/{uid}/v` equal to `/config/sharing/termsVersion`, 1 while that is missing. The field has to be a whole **number**; with anything else the app counts sharing as switched off.
- **Person reports** (§4 there): `personReports/{shareId}/{uid}` needs the item, the code it carries now and the server time. Otherwise it follows the rules of an item report.
- **Banned uids** (gradingscale2#139): `/banned/{uid}` stops that uid from creating an item, and with it any new entry. Stop sharing and reports stay. No client reads or writes the list; Felix sets it in the console ("Ban a user" in `firebase/review/README.md` of `gradingscale2`). It is of little use against anonymous users, who get a new uid at will.
- **Immutable:** an item can only be created or deleted (by its owner), never changed. "Replace my earlier share" publishes new and deletes old.
- **Named fields only:** every node lists its fields, each with its own limit (§3), and `$other` refuses the rest. That also refuses `curated` from a client.
- **No priorities:** every `.validate` refuses an RTDB priority. It is stored beside a value, in any size, and `$other` does not see it.
- **An entry equals its item:** `index`, `pending` and `byOwner` show the item's country, name, city, subject and `createdAt`, and the counts if they have them. Not compared are the three search keys (rules cannot strip accents) and the counts against the payload (rules cannot read it).
- **The owner entry stays while the item exists.** The owner can hand it over, not delete it. This prevents an accident only: rules cannot tell whether the uid written there exists.
- **An item goes only with its entries:** it can be deleted only in a request that also removes its `index` and `pending` entries, and no item is created while such an entry exists under its id. Without the two clauses, an anonymous owner could delete an approved item and publish other content under the same id, which the search entry then showed without review (found in the review of S0, 2026-12-26).
- **Takedown** (admin): remove `items/{id}`, `index/{type}/{id}`, `pending/{id}`, `owners/{id}`, `byOwner/{uid}/{id}`, `reports/{id}` and `personReports/{id}` together; read the uid from `owners/{id}` first. An `index` or `pending` entry left behind blocks a new item under that id. Reports left behind are inherited by a later item under it. `owners` and `byOwner` left behind make a hand-over that includes them fail (§3).
- **Curated entries** are written only by Felix (console or Admin SDK, which bypass rules). Clients cannot set `curated`. They use the same id form and have a `createdAt` too, because reports compare with it. The app leaves out an entry without a readable `meta/by` (gradingscale2#298), so official entries would not show as described here: how they get a code is to be decided before any is written.

**Review before search** (Felix, 2026-12-26). What an anonymous user shares appears in search **only after Felix approves it**. What a signed-in user shares appears at once.

- A publish that needs review (anonymous) writes `pending/{shareId}` (the future search entry plus `type`) instead of `index/…`, with `listed: false`. The rules refuse an index entry or `listed: true` from these sessions.
- Clients cannot read `pending`. Felix reviews with a small Admin SDK script on his computer. The script shows `meta` **and** `payload` of the item, not only the pending entry: the entry says nothing about the content. **Approve:** if the item's `createdAt` is still the one shown, write `index/{type}/{id}` built from the item, set `items/{id}/listed: true`, delete `pending/{id}`. **Reject:** the takedown above. A script is enough; no moderator view in the app (Felix, 2026-12-26).
- The script is `firebase/review` in `gradingscale2`. While it decides, it holds `owners/{id}` at a value no uid equals, so the owner's changes, stop sharing included, are refused for that moment. An approved entry carries none of the three search keys: the app computes them itself.
- The script also lists items with `listed: false` and no `pending` entry: the rules do not require one, and the owner may delete it. Such an item is not in search.
- When it lists reports, it ignores those older than the item's `createdAt`: they are about an earlier item under that id.
- The app shows "Waiting for review" while its own item has no index entry, and drops it from "My shared items" if the item is gone.
- Until approval the item can be read only by someone who knows its id, which no screen hands out. Phase 2 links must not be offered for unapproved items.
- Handing shares over at sign-in does not approve them: they stay pending until Felix decides.

**An unconfirmed email address is not reviewed** (Q-S7; Felix, 2026-12-27). What an email account with an unconfirmed address shares goes straight into search, like every account share. Only shares made without an account are reviewed.

- No `/shared` rule reads `email_verified`, and the app publishes with the token it has.
- This is about sharing only: the address is still confirmed before **sync** starts (architecture §6.4).
- An address nobody has checked is therefore enough to share without review. What remains against abuse is listed under "Other limits".

**Before the deploy to the real instance:**

- Felix sets `/config/sharing/enabled` to `false`. A missing switch means "on", so publishing would otherwise be open to every client the moment the rules are there.
- The rules are published only with `node deployRules.mjs --env development|production` in `gradingscale2/firebase/review` (architecture §6.4, gradingscale2#374).
- The review script checks that the item is still the version it showed (`createdAt`): an id is free again after a full removal (gradingscale2#140).
- The test instance has the rules of before gradingscale2#298, without the ban clause, since 2026-12-27 with the switch off (architecture §6.4); only signed-out requests were tried there. That includes the Q-S7 change (deployed again after gradingscale2#214). String lengths, their type errors and priorities (`.priority`, `getPriority()`) are measured on the emulator only.

The list for `/accountState` and `/users` is in architecture §6.4 (owner gradingscale2#108).

**Other limits.** A limit per uid stops accidents, not an attacker, because anonymous users, and email accounts with an invented address, can be created at will. It protects the review queue and storage against anonymous users; it does not protect the search results against accounts:

- one item per 30 s and per uid, and only one item per request;
- no search, pending or owner entry without an item;
- payload at most 200,000 characters, short `meta` fields, nothing else stored (§3);
- `anonymousEnabled: false` stops anonymous publishing within seconds, `enabled: false` all of it (no switch stops accounts alone). A missing switch means "on". Stop sharing works while they are off;
- "Report" on every item; Felix removes it.

If the queue is flooded: publish through a Cloud Function (Blaze) that limits by address, and Firebase App Check (not yet checked whether it covers RTDB **REST** and the desktop app).

**Store requirements.** Apple's guideline 1.2 requires apps with user-generated content to filter objectionable material, offer reporting with timely reaction, be able to block abusive users, and publish contact information. This applies to sharing with or without sign-in. (No App Store release is planned while the Apple Developer membership is deferred, Felix 2026-12-27. Google Play has its own policy for user content, so the list below stays.) Needed before release: a basic word filter at publish (gradingscale2#139: English, German and Spanish, in the app only, so it stops honest mistakes and not a hand-made request), "Report" (#131), a `banned/{uid}` list in the rules (of little use against anonymous users), and a contact address in the app: **`gradingscaleapp@gmail.com`** (Felix, 2026-12-27; gradingscale2#141).

**Approved** (Felix, 2026-12-29, gradingscale2#298), built behind the release switch (gradingscale2#340, #346, #365 and the hide, report and block screens): sharing rules to accept, reporting and blocking people, see [`sharing-moderation.md`](sharing-moderation.md).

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

- Today: `countriesAndGrades` + `gradeScales/{country}_{name}`, which move to the EU instance per the canonical decision. Their read rules and the copy script (`firebase/review/catalogue.mjs` in `gradingscale2`) exist; the copy itself is pending (gradingscale2#125).
- Proposal: also copy each entry into `/shared/v1/items` with `curated: true` and show those first in search ("official"). That gives one search UI for both.
- The old nodes stay readable for installed app versions until they age out (Q-S5).

## 8. Facts the UX design needs (sharing)

- **Entry points:** "Share" on a grade scale and on a rubric (editor/detail overflow). "Search shared" inside the existing import flow, with tabs or filter for scales and rubrics. "My shared items" in account/settings.
- **Share form:**
  - Country (**required**, picker, pre-filled from the device locale).
  - City (optional).
  - Name (required, pre-filled, editable, at most 120 characters).
  - Subject (optional, rubrics). A rubric's own subject has no limit in the app, so a pre-filled one longer than 80 characters is cut or refused.
  - Optional "shared by" text (no author name by default).
  - Phase 2: "Public in search" / "Only people with the link".
  - Copy notice: "You're sharing a copy. Later changes to your rubric won't change the shared copy." Plus "Visible to everyone; don't include student names."
- **Not signed in → "Share"** shares right away. The form says once: "You're not signed in. It appears in search after a review, and you can only remove it from this installation." with an optional "Sign in".
- **Signed in, email address not confirmed → "Share"**: the same as any signed-in user. It appears in search at once, and the form says nothing about a review (Q-S7).
- **Search results:** name, city, subject, number of grades or criteria/levels, share date, "official" badge for curated items. Country filter first, then text filter.
- **Preview** (read-only rubric/scale) → "Import". After import: "Imported — you have your own copy", with a provenance line on the item ("Imported from a shared rubric · DE · München").
- Already imported → "You already have this" + "Open".
- **My shared items:** list with date, "Copy link" (phase 2), "Stop sharing" (confirm: "Colleagues keep the copies they already imported").
- **Report** on the preview.
- **Offline:** share/search/import show an offline state. Nothing is queued.
- **Errors:** rate limit ("Please wait a moment before sharing again"), too long to share (§3, checked before sending; leaving out the descriptors is the way out), app too old for this item, item no longer shared (link to a deleted share).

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
- **Q-S7** Decided (Felix, 2026-12-27): an email account with an unconfirmed address shares straight into search; only shares made without an account are reviewed (§4).

## Sources

- RTDB REST (multi-path PATCH, queries, server values): https://firebase.google.com/docs/reference/rest/database
- Firebase Dynamic Links FAQ (shutdown 11 Jan 2027, recommended alternatives): https://firebase.google.com/support/dynamic-links-faq
- App Links / Universal Links guide: https://firebase.google.com/support/guides/app-links-universal-links
