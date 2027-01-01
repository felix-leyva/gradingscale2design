# Privacy work before accounts are released (gradingscale2#135)

> **Status:** draft of 2026-12-29, changed 2027-01-01 (gradingscale2#476). Felix decided the minimum age, the students' data terms (§7; no agreement for schools) and that Sentry keeps the approximate location; he signs off the other points one by one. Of all this, only the location sentence is published. The console and account steps are his.

Version 2.0 has no accounts. This is what has to be true before a version with accounts, sync and sharing reaches Google Play.

## 1. Already there

- **Privacy policy** (the document linked from Play and from the app, dated 2026-12-27): it already covers sign-in (only the email, stored in the US), what is synchronised, storage in Belgium, 30 days of backups, pupils' data, sharing, reports about items, account deletion in the app and by email, and the legal basis.
- **Deletion inside the app** (gradingscale2#123).
- **Data safety form:** sent for 2.0 and 0.17 together. It says that no account can be created, so it must change.

**Location, already true for 2.0:** Sentry stores an approximate location, derived from the IP address, with the events of 2.0. The public policy says so (country, region and city; read 2026-12-29), and the Data safety form declares approximate location.

## 2. Missing

| # | Point | Who | State |
|---|---|---|---|
| 1 | Web page to ask for account deletion | agent writes, Felix publishes the web app | text in §3 |
| 2 | Policy additions | Felix edits his document | text in §4 |
| 3 | Data safety form for accounts | Felix sends it | answers in §5 |
| 4 | Test account for Play review | Felix (real project) | steps in §6 |
| 5 | The policy link in the accounts release | agent | not built. The only link is on the old import screen, which a release with sharing does not show: the new import screen needs one, and so does "What is stored" on the sign-in screen |
| 6 | A way to carry out a deletion asked by email | agent writes, Felix runs | built: `firebase/review/account.mjs` in `gradingscale2` deletes one account and everything stored for it, and writes a copy of it (its `README.md`). Deleting the user in the Firebase console would leave the data, the sharer code, the accepted rules and the shares |
| 7 | Reports about items that are gone | agent | done in gradingscale2#365: they stay after a sharer stops sharing, and the review script lists and dismisses them |
| 8 | Terms for students' data, accepted in the app before the first synchronisation, and a short risk note | agent drafts and builds, Felix approves | decided (§7): no agreement for schools. Wording approved 2027-01-01; page `/student-data-terms.html` and the screen are gradingscale2#476, being built. Risk note: `pupil-data-risk-note.md`, draft. Google's Firebase terms cover Auth and the database; the free Gmail that receives requests has no processing agreement (row 16) |
| 9 | Say that accounts and sharing need 18 years | agent, Felix edits the policy | decided (§7); the sharing rules say it (gradingscale2#368), the sign-in screen not yet |
| 10 | EU Digital Services Act duties for hosted content | agent checks, Felix decides | checked (sharing-moderation §8). The page `/sharing-terms.html` is built (gradingscale2#467), Felix still reads and approves its text; the emails it promises are gradingscale2#468. No legal representative is needed (Art. 13) |
| 11 | How installed apps learn of the change | Felix | proposal: the release notes and the new date of the policy; no popup, because an account is optional |
| 12 | New database rules for rubrics that come back (gradingscale2#407) and for the accepted terms (gradingscale2#476), and a check of the policy | Felix | open. Run `node deployRules.mjs --env development` before the device walk and `--env production` before an app with accounts is released, each only with Felix's yes: with the old rules the server refuses the deletion of a rubric, and the acceptance of the terms, so that a new account cannot synchronise. Check the public privacy policy for a sentence that says deleted things leave the server at once: a deleted rubric keeps its text |
| 13 | Close the test address of the Google sign-in (gradingscale2#279) | Felix, or an agent with his yes | **done 2027-01-01**: `http://localhost:8099/google-return.html` is removed from the redirect addresses of the web OAuth client of `gradingscale-9380c`, and Google refuses it now. Left unchanged: `localhost` in that client's JavaScript origins and in Firebase's allowed domains. Adding the address again needs Felix's yes each time, and it is removed the same day |
| 14 | Publish the web app before Android and desktop builds with accounts (gradingscale2#279) | Felix | open. Build it with `-Pgradingscale.accountFeatures=true` and the whole web config of project `gradingscale-9380c` (the published `firebase-config.js` still names project `gradingscale2`), plus `googleClientId`, the same client as `default_web_client_id`. After publishing, check that `https://gradingscale2.web.app/google-return.html`, `/desktop-signin`, `/sharing-terms.html`, `/student-data-terms.html` and `/delete-account.html` show their own pages and not the app: that site answers every missing page with the app. Without the first one the tab shows the web app and Google's answer never reaches the Android app. Then build with `GRADINGSCALE_WEB_APP_URL=https://gradingscale2.web.app` |
| 15 | What the policy says about signing in with Google | Felix | open, text in §4. Publish it with the accounts release, after the real sign-in check has passed |
| 16 | Keep what the students' data terms promise (moved from `processing-terms.md`) | Felix, agent | open. Backups seen to expire after 30 days (daily backups are on since 2027-01-01). A restore of one teacher: rehearsed on the development database on 2026-12-31, but `firebase/review/RESTORE.md` still forbids restoring a real account until the release that copes with it is in use. The contact mailbox has no processing agreement, so no student data may be sent there. Two-step sign-in on every account of the operator that can reach the data |

## 3. Web page: delete your account

Google Play asks for a web address where a person can ask for the deletion of their account without installing the app. The page must load, name the app or developer as the store listing does, make the request easy to find and say what is kept ([Play help](https://support.google.com/googleplay/android-developer/answer/13327111), read 2026-12-29). An email address for requests is one of the accepted ways.

Proposed address: `https://gradingscale2.web.app/delete-account.html`, a static page shipped with the web app. It is live only after Felix publishes the web app. That address already answers today, with the app itself, so **check that the text below shows** before entering it in Play Console.

> # Delete your Grading Scale account
>
> Grading Scale is an app by felixlf.
>
> **Ask us to delete your account:** write to [gradingscaleapp@gmail.com](mailto:gradingscaleapp@gmail.com?subject=Delete%20my%20Grading%20Scale%20account) from the email address of your account. Say whether the grade scales and rubrics that you shared should be removed too. We answer within one month.
>
> **Or delete it yourself in the app:** open the settings (the gear), then "Account and sync", choose "Delete account and online copy…" and sign in again to confirm. You choose whether to stop sharing your shared items and whether to keep the data on your device.
>
> **What is deleted:** your account (email address and sign-in) and everything synchronised with it: grade scales, rubrics, classes, student names, evaluations, grades, the names and types of your devices and the times of changes, and the record that you accepted the terms for students' data.
>
> **What remains:**
> - database backups, for up to 30 days;
> - Google's sign-in records, for up to 180 days;
> - a note that the account was deleted (its internal ID and the time);
> - the ID and time of your last publication;
> - your retired sharer code, a random text that nobody can use again;
> - items that you chose to keep shared, stored with your account ID and sharer code, until you ask us to remove them;
> - if we have stopped your account from publishing, that block;
> - reports that others made about items you shared, or about you as their sharer, until we have dealt with them;
> - what is stored under the anonymous ID of an installation rather than under your account: items shared without an account, reports that you sent, and the record that the sharing rules were accepted. To have it removed, write to us and say which item you shared or reported, and roughly when.
>
> Data on your own devices stays until you delete it there.
>
> [Privacy policy](https://docs.google.com/document/d/1r_90vOw0WLOEutsSwYxe2cukSGP8iGjisfmhQCghCHo)

## 4. Additions to the privacy policy

**Now, for 2.0** — done: the policy says that Sentry works out an approximate location (country, region and city) from the IP address and stores it with crash and error reports.

**When gradingscale2#298 is complete** (gradingscale2#368 is its last part) — in "Sharing with other teachers", after the two bullets about shares with and without an account:

> Your shares carry a random code, the same for all of them, so that others can report or block the person who shared them. The code does not contain your name or email address. If you fill in "Shared by" on one of them, readers can tell that the others are yours too.
>
> Before you open shared items or share for the first time, you accept the sharing rules. When you share, we store that your account or installation ID accepted them, which version and when.
>
> You can report a person as well as an item. We store the item, the reason, the time, the code of the reported person and the anonymous ID of your installation. What you hide or block is stored only on your device.

**With accounts** — where the policy speaks of signing in (proposal, Felix has not decided the wording):

> If you sign in with Google, the app asks Google only for your email address. Your account holds this address and an identification number from Google, not your name or picture. Google itself knows that you signed in to this app.

**With accounts** — after the sentence that the app is meant for people aged 13 and over:

> An account needs you to be at least 18. So does sharing a grade scale or rubric, also without an account.

**With accounts** — where the policy speaks of synchronisation (proposal, gradingscale2#476):

> Before your data is synchronised for the first time, you accept the terms for students' data. We store with your account that you accepted them, which version and when. It is deleted with your account.

And in "Deleting your account", add to the records that remain: "your retired sharer code; the items you keep shared, with your account ID and code; reports sent from your installation and the record that it accepted the sharing rules, stored under its anonymous ID; reports that others made about items you shared or about you, until we have dealt with them; and, if we stopped your account from publishing, that block." Where the policy says to choose "Delete account", use the app's label "Delete account and online copy…". The sentence "Reports are removed when we take the item down" stays true; reports about an item that its sharer withdrew stay until the review script dismisses them (point 7 of §2, built in gradingscale2#365).

## 5. Data safety form for the accounts release

Play's terms: "collected" is any data that leaves the device; a transfer to a service provider (Google, Sentry) or one that the user starts (publishing a share) is not "shared" ([Play help](https://support.google.com/googleplay/android-developer/answer/10787469), read 2026-12-29).

| Data type | Collected | Optional | Purpose | Why |
|---|---|---|---|---|
| Email address | yes, **new** | yes | Account management | sign-in |
| User IDs | yes, **new** | yes | Account management, App functionality, Fraud prevention and security | account ID, sharer code, limits, blocks and reports |
| Name | yes, **new** | yes | App functionality | "Shared by"; pupils' names that are synchronised |
| Other user-generated content | yes, **new** | yes | App functionality | scales, rubrics, classes, evaluations, grades, shared items, report reasons (one of three fixed values) |
| Device or other IDs | yes (already) | no | App functionality, Analytics, Fraud prevention and security | installation IDs; with sync also the device's model or system (never a name the user gave it) and its type |
| Crash logs, diagnostics, app interactions | yes (already) | no | Analytics | Sentry |
| Approximate location | yes (already) | no | Analytics, App functionality | country, region and city that Sentry derives from the IP address; country (required) and city (optional) typed for a share. It stays also after 0.17 is gone |

- Shared with third parties: no. Processed only in memory: no. Encrypted in transit: yes.
- Account creation: yes, with username and password, and with OAuth (Google).
- Delete account address: the page of §3. Users can also ask for data to be deleted: yes.

"Name" for pupils is the cautious reading: Play defines it as how users refer to themselves, and pupils are not users. Declaring it costs one line in the store listing.

The content rating questionnaire must be redone as well, because sharing adds user content (sharing-moderation §8).

## 6. Test account for Play review

In Play Console, "App content" > "App access". Felix:

1. Creates an account with email and password in the real project, in a release with accounts, and confirms the address. Reviewers cannot open a confirmation mail, and sync needs a confirmed address.
2. Adds invented data: one grade scale, one rubric, one class with invented pupils, one evaluation.
3. Accepts the terms for students' data and waits until the data is synchronised. The acceptance is stored with the account, so the reviewer's device is not asked.
4. Enters address and password in Play Console, with the note that Google sign-in is not needed.

The password is kept only in Play Console and in Felix's password manager, never in a repository.

## 7. Minimum age and pupil data

**Decided** (Felix, 2026-12-29): 18 or older for an account, and the same age for sharing.

**Decided** (Felix, 2027-01-01, gradingscale2#476; replaces "processing terms that a school can sign", 2026-12-29):

- The app is not offered to schools, and no agreement for a school is prepared. Whoever uses it is responsible for the data they enter.
- The app is for everyone who grades, not only teachers.
- Before the first synchronisation the app shows the terms for students' data and asks to accept them; the version and the time are stored with the account. The terms name no person.
- The short risk note stays, and there is no paid assessment by a consultant.

Not legal advice. A short check by a lawyer or data protection adviser before the accounts release is worth it.

### Minimum age for an account

The app stays 13+ and works without an account. Germany's age of consent for online services (16, art. 8 GDPR) applies to consent; an account rests on a contract, and a minor needs a parent's permission for any contract that is not purely to their advantage (§107 BGB, [summary](https://www.evz.de/en/internet-shopping/contracts-minors), read 2026-12-29).

| Option | For | Against |
|---|---|---|
| **A. 18 or older (chosen)** | no parental permission to think about; accounts serve teachers | students under 18 cannot sync their own grades |
| B. 16 or older, under 18 with a parent's permission | older students can sync | the permission cannot be checked |
| C. 13 or older with a parent's permission | same age as the app | most legal exposure |

One sentence on the sign-in screen and in the policy; no birth date is asked.

**Sharing** works without an account, so the account age alone does not cover it. The sharing rules therefore get the same age sentence (gradingscale2#298 builds it).

### Assessment and terms for pupil data

**Who is responsible.** For a teacher employed at a school, the school is normally the controller of pupil data (in North Rhine-Westphalia, the school head); a self-employed teacher is the controller themselves. Felix processes the data for them (sync-options.md, R5).

**What Felix needs as processor.** An agreement with each controller (art. 28(3); electronic form is enough, art. 28(9)) that also authorises Google as sub-processor and passes the duties on to it (art. 28(2) and (4)); security measures (art. 32); a record of processing (art. 30(2)). The impact assessment for pupil data is the controller's duty (art. 35) and the processor helps (art. 28(3)(f)). The free Gmail has no processing agreement (§2 row 16): tell users to send no pupil data there, or move the mailbox.

**What Felix needs as controller**, for accounts, sharing and reports, and for students who sync their own grades: a record (art. 30(1)) and a short written check of whether art. 35 applies to him.

**Rules for schools come on top.** In North Rhine-Westphalia a teacher needs the school head's written approval before storing pupil data on a private device, and cloud services need a processing agreement ([state media advice](https://www.medienberatung.schulministerium.nrw.de/de/themen/datenschutz_1/anwendung/fragen_zur_dienstlichen_verarbeitung_personenbezogener_daten_auf_privaten_endgeraeten.html), read 2026-12-29). Other states were not checked. Some schools will refuse a Google-hosted service whatever the terms say (R5).

| Option | For | Against |
|---|---|---|
| A. Processing terms plus a short risk note (chosen 2026-12-29, replaced 2027-01-01) | meets art. 28 once the school has agreed; gives it something to approve | a text to write and check; a step before the first sync (a UI ticket) |
| B. Only tell teachers that they need their school's approval | no work | the agreement of art. 28 is still missing |
| C. A formal assessment by a consultant before the release | strongest | costs money and time |

For A, the main part would have been a document that a school can sign. What is built instead (2027-01-01) is the acceptance in the app: it covers people who are responsible for the data themselves, such as self-employed teachers, and **probably does not bind a school**. Where a school is the controller, the agreement of art. 28 with it is therefore probably missing; the terms ask for the school's permission before an account is created, which does not replace that agreement. The risk note says what is stored, where, for how long, who can read it and how it is deleted.
