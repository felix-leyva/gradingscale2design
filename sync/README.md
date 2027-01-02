# Sync, accounts and sharing: start here

> Entry point for any Claude session, project thread or agent working on sync in GradingScale2. Read this file first, then the documents in the order below.
> Last updated 2027-01-01: no agreement for schools; the terms for students' data are accepted before the first synchronisation (gradingscale2#476).

## What this is about

GradingScale2 (Kotlin Multiplatform: Android, iOS, desktop JVM, web/wasmJs) gets:
- **accounts** (Google, email; Apple deferred, see "Decided");
- **automatic multi-device sync** that works **fully offline** and catches up later;
- **public sharing** of grade scales and rubrics as copies.

Code: GitHub `felix-leyva/gradingscale2` (branch `main`). Specs and designs: this repository, `felix-leyva/gradingscale2design` (folder `features/` on Felix's computer).

## Read in this order

| # | Document | What it holds | Status |
|---|---|---|---|
| 1 | [`sync-options.md`](sync-options.md) | Options compared, **decisions (§0.1)**, recommended architecture, auth per platform, rules sketch, risks, **§9 Facts the UX design needs**, research on desktop sign-in (§11) and web SQLite (§12) | canonical, 2026-12-25 |
| 2 | [`sync-engine-architecture.md`](sync-engine-architecture.md) | The engine mechanism: syncables, lifecycle, worker, applier, deletes, local-only mode, migrations (§14), backups (§15), where each review finding went (§17). Current diagrams are at its end; the artifact https://claude.ai/artifact/Y4rnyiZwmEQpnw16CKWxwt still shows v0.3 | draft v0.5, 2026-12-26: review incorporated, blocking questions decided (§12), spike S0 results (§11.2) |
| 3 | [`sync-review-2026-12-26.md`](sync-review-2026-12-26.md) | Independent review: 6 blockers, 12 major findings, what to test in the spike, the proposed changes for v0.4 | **binding**: its blockers come before any ticket |
| 4 | [`sharing.md`](sharing.md) | Sharing grade scales and rubrics as public copies: model, RTDB layout, rules, import, links (phase 2), UX facts, tickets SH1–SH9 | draft v0.7, 2026-12-27 |
| 5 | [`ux.md`](ux.md) | Screens for accounts, sync notices, sharing and import: both canvases, pictures, rules, source of each screen, what the machinery must add | v1.0, 2026-12-26: screens approved; "Export my data" withdrawn and a narrower export approved on 2026-12-27 |
| 6 | [`sharing-moderation.md`](sharing-moderation.md) | Sharing rules to accept, reporting and blocking people (Google Play, gradingscale2#298), with screens | **approved** by Felix, 2026-12-29: see "Decided" |
| 7 | [`account-release-privacy.md`](account-release-privacy.md) | What the privacy side needs before accounts are released: deletion web page, policy additions, Data safety answers, test account (gradingscale2#135) | **draft**, 2027-01-01: age, students' data terms and location decided (see "Decided"); the rest not signed off |
| 8 | [`pupil-data-risk-note.md`](pupil-data-risk-note.md), [`processing-terms.md`](processing-terms.md) | A short risk note about pupil data; the draft of terms that a school could sign (gradingscale2#135) | risk note: **draft**, not checked by a lawyer. School terms: **superseded**, not offered (2027-01-01) |
| – | [`archive/`](archive/) | An earlier alternative analysis from a parallel session | reference only, **not** canonical |

The UX is on two canvases: [Sync · v1](https://claude.ai/artifact/RkkPWwnruJ4iLHyBHH5K1E#page-sync-v1) (approved) and [Accounts, sync and sharing](https://claude.ai/artifact/2nPFsMreRrcgFTKi2MEfJF) (approved). [`ux.md`](ux.md) says which screen counts where they overlap.

## Decided (do not reopen without Felix)

- **Backend:** Firebase Realtime Database through **REST** + **own sync engine** on the local database. Firebase Authentication. Blaze plan.
- **EU:** user data, and the public catalogue, in a new RTDB instance in **`europe-west1`** in the same Firebase project. The old US instance is retired once the catalogue has been copied, but stays readable for a while for installed apps.
- **Who reads the catalogue in the EU** (Felix, 2027-01-01, [gradingscale2#125](https://github.com/felix-leyva/gradingscale2/issues/125)): signed-in sessions only, the app's anonymous session included; a request without a session is refused. Felix's words were about the grade scales; the example rubrics already require a session. The grade scales in the old US instance stay readable without signing in, as the released app needs.
- **Auth data in the US is acceptable**. It holds only the teacher account; pupil data never goes there. An EU-only stack, client-side encryption or a paid tier only if the app grows or schools require it.
- **Providers:** Google and email (Felix, 2026-12-27; replaces "Google, Apple, email"). On desktop, Google goes through the web app's sign-in page (`sync-options.md` §11, hardening in review M7).
- **Accounts keep only the email** (Felix, 2026-12-27, [gradingscale2#279](https://github.com/felix-leyva/gradingscale2/issues/279)): no name or picture of the teacher, also not from Google. Android therefore opens Google's page in a browser tab instead of using Credential Manager, which always sends both (replaces Credential Manager in the Android row of `sync-options.md` §6). **How** (Felix, 2026-12-31): Firebase's own Google page brings the picture even when only the email is asked for, so the app asks Google by itself (`openid email`), checks the token and gives Firebase only that. A real sign-in on a test page with the same scripts left neither name nor picture in the account or in its Google entry; the web app and Android have not been tried against real Google yet.
- **Sign in with Apple is deferred** (Felix, 2026-12-27): it needs a paid Apple Developer membership, which Felix does not want for now. Without it the app cannot be published on the App Store either, so iOS stays unpublished. Android, web and desktop can still be released; on macOS the desktop app cannot be notarized without the membership, so users see a security warning. What these documents say about Apple stays as the plan for later: skip it until Felix takes the membership.
- **Engine:** Felix's "syncables" model with **merge on write** (variant B). The UI keeps reading the local tables reactively (SQLDelight `Flow`s). The server nudges via an SSE stream, the engine fetches the changes, and the DB notifies the UI. Polling is only a fallback (Felix, 2026-12-26): every 10 minutes as a safety net, and every 30 seconds in the foreground only where the stream does not work.
- **Web storage** moves from `localStorage` to **persistent SQLite** (OPFS), the same SQLDelight code as the other platforms.
- **Anonymous users are not a sync identity.** They read the public catalogue and can share publicly (Felix, 2026-12-26). Local data is adopted by the account that signs in.
- **On merge, deduplicate only exact copies**: identical grade scales, and items imported from the same share.
- **Sharing:** grade scales and rubrics only, as **immutable copies**. Country required, city optional. Sharing, search and import work without signing in (Felix, 2026-12-26; replaces "share needs an account"). What is shared without an account appears in search only after Felix approves it. Every share has a UUID from day one, so links can come in phase 2.
- **Delete against edit** (Felix, 2026-12-26): delete wins, with a notice. Exceptions: a class (architecture §7.2) and, since 2026-12-31, a rubric (below) that has an evaluation on another device comes back.
- **Classes are archived, never deleted** (Felix, 2026-12-27, [gradingscale2#269](https://github.com/felix-leyva/gradingscale2/issues/269)). Pupil data is erased with “Delete student”. The exception above (a class comes back) can then hardly happen from the app; the engine keeps it as a safety net.
- **A rubric with evaluations cannot be deleted** (Felix, 2026-12-31, [gradingscale2#399](https://github.com/felix-leyva/gradingscale2/issues/399)): the teacher deletes its evaluations first, one by one. With accounts, a rubric that was deleted while another device had an evaluation with it **comes back**, like a class, with the evaluation and its grades ([gradingscale2#407](https://github.com/felix-leyva/gradingscale2/issues/407), built).
- **Same rubric edited offline on two devices** (Felix, 2026-12-26): merged by part. If both changed the criteria, the later sync wins, and grades that lose their criterion are set aside with a notice (architecture §7.3).
- **Grades set aside after OK** (Felix, 2026-12-27, [gradingscale2#122](https://github.com/felix-leyva/gradingscale2/issues/122)): in “What sync changed”, OK only takes away the mark that something is new; the entry stays until the teacher deletes the grades ([`ux.md`](ux.md) §7). This changes one sentence of the approved screens v2 14, 36 and 39.
- **Typed percentages and removed levels** (Felix, 2026-12-29, [gradingscale2#122](https://github.com/felix-leyva/gradingscale2/issues/122)): a grade typed as an exact percentage keeps counting when its level is gone; a grade given by choosing a level does not, until it is chosen again ([`ux.md`](ux.md) §7).
- **Note in an open rubric** (Felix, 2026-12-29, gradingscale2#122): it names only the changed part and highlights no field, unlike the approved screen v1 08 ([`ux.md`](ux.md) §7).
- **Text of a removed criterion** (Felix, 2026-12-30, [gradingscale2#382](https://github.com/felix-leyva/gradingscale2/issues/382)): a level text that was reworded, and whose criterion was then removed, can return in the old wording when the later change of a device that never received the rewording brings the criterion back, if the editor was closed in between or opened only after the rewording. This limit is accepted: texts of removed criteria are not stored or synced.
- **OS backups** (Felix, 2026-12-26): app data is excluded from Android and iOS backups now, before sync ships. Until accounts exist, a new phone starts empty. Ticket [gradingscale2#91](https://github.com/felix-leyva/gradingscale2/issues/91).
- **UI "Sync · v1"** (Felix, 2026-12-26): approved without changes.
- **UI v2** (Felix, 2026-12-26): the text corrections and new screens in [`ux.md`](ux.md) are approved ("Export my data", added later, was withdrawn on 2026-12-27), including "Go back" as the default for another account's data and "stop sharing" ticked when deleting the account. The contact address in them is a placeholder; the real one is in `ux.md`, "Contact address".
- **Export** (Felix, 2026-12-27): no export of the whole app. Grades of one evaluation or of a class with chosen evaluations, percentages always included, and the grade table by points, as an Excel file (`.xlsx`, since 2026-12-29; CSV before) or copied. After 2.0 ([`ux.md`](ux.md), "Export").
- **Email accounts** (Felix, 2026-12-26): the address is confirmed before sync starts.
- **"Grade Importer" is renamed "Import"** (Felix, 2026-12-26), because it also holds shared rubrics.
- **Sharing, descriptors (Q-S6)** (Felix, 2026-12-26): included by default; the teacher can leave them out.
- **Sharing, author (Q-S1)** (Felix, 2026-12-26): shown only if the teacher fills in "Shared by".
- **Sharing, unconfirmed email (Q-S7)** (Felix, 2026-12-27): what an email account with an unconfirmed address shares appears in search at once, without review. Sync still waits for the confirmed address.
- **Sharing, rules and blocking** (Felix, 2026-12-29, [gradingscale2#298](https://github.com/felix-leyva/gradingscale2/issues/298), [`sharing-moderation.md`](sharing-moderation.md)): the rules are accepted before shared items are opened or shared, with the text in §3; every share carries a random code per sharer, so that a person can be reported and blocked, although this links that person's shares; Felix looks at reports by hand, when an email tells him about one and every three months without one (Felix, 2027-01-02, [gradingscale2#473](https://github.com/felix-leyva/gradingscale2/issues/473); before: every two weeks).
- **Minimum age** (Felix, 2026-12-29, [gradingscale2#135](https://github.com/felix-leyva/gradingscale2/issues/135)): an account needs 18 years, and so does sharing, also without an account. The app itself stays 13+ and works without an account ([`account-release-privacy.md`](account-release-privacy.md) §7).
- **No agreement for schools** (Felix, 2027-01-01, [gradingscale2#476](https://github.com/felix-leyva/gradingscale2/issues/476)): the app is not offered to schools, and whoever uses it is responsible for the data they enter. Replaces "data processing terms that a school can sign" (Felix, 2026-12-29, gradingscale2#135). The short risk note stays, and so does no paid assessment by a consultant ([`account-release-privacy.md`](account-release-privacy.md) §7).
- **Terms for students' data** (Felix, 2027-01-01, gradingscale2#476): they are accepted in the app **before the first synchronisation**; the version and the time are stored with the account ([`ux.md`](ux.md), "Terms for students' data"; architecture §6.1 and §9). The terms name no person. Their wording is approved; its only copy is `composeApp/src/accountWebResources/student-data-terms.html` in `gradingscale2`.
- **Who the app is for** (Felix, 2027-01-01): everyone who grades, not only teachers. Where these documents say "teacher", read the person who grades.
- **Approximate location in crash reports** (Felix, 2026-12-29): Sentry keeps storing it, the privacy policy says so, and it stays in the Data safety form.

## Current state and the next steps (in this order)

The design is **not ready for implementation tickets yet** (review verdict). Order of work:

1. **Done (2026-12-26):** `sync-engine-architecture.md` is v0.4, with the review's changes: key encoding, ack/nonce confirmation + UNKNOWN state, never-stuck applier, rubric structure as one unit + reconcile pass, full-field writes, change capture by triggers, no tombstone compaction, auth hardening.
2. **Done (2026-12-26): spike S0, verdict go** for the rev-in-rules scheme. Results, and what is still unmeasured, in the architecture §11.2.
3. **Done (2026-12-26):** spike web SQLite, results in [`spike-web-sqlite.md`](spike-web-sqlite.md): OPFS driver in `Single` mode, one open tab, sqlite-wasm 3.54.1 (3.53.0 corrupts); Safari still untested.
4. **Local migrations** before any sync: deterministic ids for seeded scales (B2), synced sort keys (M11), `source_share_id`.
5. Only then: **write tickets** in `features/sync/tickets/`, in the same format as `../grading-rubric/tickets/`. Small, ordered, each with "what" and "done when", the "how" linked to the spec.
6. Implementation, ticket by ticket. Sharing (SH1–SH9) can ship before full sync because it only needs accounts + REST.

## Open questions for Felix

- From `sync-options.md` §10:
  - **Q3** sync opt-in and local-only forever?
  - **Q4** quiet "changed on another device" note? (Partly answered: it names only the changed part, see "Decided".)
  - **Q8** sync calculator data and preferences?
  - (Q1, Q2, Q5, Q6, Q7, Q9, Q10 are decided above.)
- From `sync-engine-architecture.md` §16:
  - **Q-C** keep confirmed syncables 24 h?
  - **Q-D** per-row "not synced" badges?
- From [`spike-web-sqlite.md`](spike-web-sqlite.md):
  - **Web, one tab** (§5): accept that only one tab of the web app works at a time? Recommended: yes.
  - **Web, no storage** (§6): where the browser cannot store data (for example a Firefox private window), show a message and stop? Recommended: yes.
- From the review:
  - Provider linking UX (M8).
- **Device names** (gradingscale2#119): the model or system only (current default, `ux.md` §7), or may the teacher name a device?
- From `sharing.md` §10:
  - **Q-S2** link-only shares?
  - **Q-S3** link domain?
  - **Q-S4** moderation?
  - **Q-S5** mirror the curated catalogue?
  - (Q-S1, Q-S6 and Q-S7 are decided above.)

## Rules for sessions and agents working here

- **Language:** documents in English; talk to Felix in Spanish.
- **One writer per document.** Before editing a doc here, check its "Status" line and the file's modification time. Never overwrite a newer version from another session. Add a new file or ask instead.
- **Decisions** go into the "Decided" list above and into the doc's decisions section, with date and "(Felix)".
- **Code repo (`gradingscale2`):**
  - Work on a branch `claude/<ticket-id>-<short-name>`, one PR per ticket. Never push to `main`, never merge.
  - Felix reviews and merges.
  - Done means CI is green (`./gradlew jvmTest testAndroidHostTest assembleDebug`, `.github/workflows/gradle.yml`), plus the ticket's own "done when".
- **Respect the code's hard rules:**
  - SQLite 3.18 syntax only (no UPSERT, window functions, DROP/RENAME COLUMN).
  - Never `INSERT OR REPLACE` on parent tables (cascades wipe rosters and grades).
  - Business rules stay inside DAO transactions.
- **Tests:**
  - Engine logic is tested in `commonTest` with fakes.
  - SQL DAO tests go in `jvmTest`.
  - RTDB rules are tested against the emulator.
- **Privacy:** pupil names and grades never go to logs, analytics, crash reports or the Auth service.
