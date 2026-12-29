# Privacy work before accounts are released (gradingscale2#135)

> **Status:** draft of 2026-12-29. Nothing here is published. Felix signs off each point; the console and account steps are his.

Version 2.0 has no accounts. This is what has to be true before a version with accounts, sync and sharing reaches Google Play.

## 1. Already there

- **Privacy policy** (the document linked from Play and from the app, dated 2026-12-27): it already covers sign-in (only the email, stored in the US), what is synchronised, storage in Belgium, 30 days of backups, pupils' data, sharing, reports about items, account deletion in the app and by email, and the legal basis.
- **Deletion inside the app** (gradingscale2#123).
- **Data safety form:** sent for 2.0 and 0.17 together. It says that no account can be created, so it must change.

## 2. Missing

| # | Point | Who | State |
|---|---|---|---|
| 1 | Web page to ask for account deletion | agent writes, Felix publishes the web app | text in §3 |
| 2 | Policy additions for the sharing rules (gradingscale2#298) | Felix edits his document | text in §4 |
| 3 | Data safety form for accounts | Felix sends it | answers in §5 |
| 4 | Test account for Play review | Felix (real project) | steps in §6 |
| 5 | "What is stored" on the sign-in screen opens the policy | agent | not built; the link has no target yet |
| 6 | Assessment for pupil data (DPIA) and data processing terms | Felix, with advice if needed | not drafted. Google's Firebase terms cover Auth and the database; the free Gmail that sends nothing yet but receives requests has no processing agreement |
| 7 | Minimum age for an account | Felix | open. The app is 13+; in Germany consent for online services starts at 16 (GDPR art. 8) |
| 8 | How installed apps learn of the change | Felix | proposal: the release notes and the new date of the policy; no popup, because an account is optional |

## 3. Web page: delete your account

Google Play asks for a web address where a person can ask for the deletion of their account without installing the app. The page must load, name the app or developer as the store listing does, make the request easy to find and say what is kept ([Play help](https://support.google.com/googleplay/android-developer/answer/13327111), read 2026-12-29). An email address for requests is one of the accepted ways.

Proposed address: `https://gradingscale2.web.app/delete-account.html`, a static page shipped with the web app. It is live only after Felix publishes the web app.

> # Delete your Grading Scale account
>
> Grading Scale is an app by felixlf.
>
> **Ask us to delete your account:** write to [gradingscaleapp@gmail.com](mailto:gradingscaleapp@gmail.com?subject=Delete%20my%20Grading%20Scale%20account) from the email address of your account. Say whether the grade scales and rubrics that you shared should be removed too. We answer within one month.
>
> **Or delete it yourself in the app:** open your account, choose "Delete account" and sign in again to confirm. You choose whether to stop sharing your shared items and whether to keep the data on your device.
>
> **What is deleted:** your account (email address and sign-in) and everything synchronised with it: grade scales, rubrics, classes, student names, evaluations and grades.
>
> **What remains for a time:** database backups for up to 30 days; Google's sign-in records for up to 180 days; a note that the account was deleted (its internal ID and the time); the time of your last publication; reports that you sent, until the reported item is handled; a retired random code that only marks that it cannot be used again; and items that you chose to keep shared, which we remove if you write to us.
>
> Data on your own devices stays until you delete it there.
>
> [Privacy policy](https://docs.google.com/document/d/1r_90vOw0WLOEutsSwYxe2cukSGP8iGjisfmhQCghCHo)

## 4. Additions to the privacy policy

In "Sharing with other teachers", after the two bullets about shares with and without an account:

> Your shares carry a random code, the same for all of them, so that others can report or block the person who shared them. The code does not contain your name or email address. If you fill in "Shared by" on one of them, readers can tell that the others are yours too.
>
> Before you open shared items or share for the first time, you accept the sharing rules. When you share, we store that your account or installation ID accepted them, which version and when.
>
> You can report a person as well as an item. We store the reason, the code of the reported person and the ID of the reporter. What you hide or block is stored only on your device.

In "Deleting your account", add to the records that remain: "reports that you sent, until we have handled them, and your retired sharer code, without your account ID".

## 5. Data safety form for the accounts release

Play's terms: "collected" is any data that leaves the device; a transfer to a service provider (Google, Sentry) or one that the user starts (publishing a share) is not "shared" ([Play help](https://support.google.com/googleplay/android-developer/answer/10787469), read 2026-12-29).

| Data type | Collected | Optional | Purpose | Why |
|---|---|---|---|---|
| Email address | yes, **new** | yes | Account management | sign-in |
| User IDs | yes, **new** | yes | Account management, App functionality | account ID, sharer code |
| Name | yes, **new** | yes | App functionality | "Shared by"; pupils' names that are synchronised |
| Other user-generated content | yes, **new** | yes | App functionality | scales, rubrics, classes, evaluations, grades, shared items, report texts |
| Device or other IDs | yes (already) | no | App functionality, Analytics | installation IDs; with sync also the device's name and type |
| Crash logs, diagnostics, app interactions | yes (already) | no | Analytics | Sentry |
| Approximate location | yes (already) | as now | as now | only version 0.17 uses it: it can go once 0.17 is no longer offered |

- Shared with third parties: no. Processed only in memory: no. Encrypted in transit: yes.
- Account creation: yes, with username and password, and with OAuth (Google).
- Delete account address: the page of §3. Users can also ask for data to be deleted: yes.

"Name" for pupils is the cautious reading: Play defines it as how users refer to themselves, and pupils are not users. Declaring it costs one line in the store listing.

The content rating questionnaire must be redone as well, because sharing adds user content (sharing-moderation §8).

## 6. Test account for Play review

In Play Console, "App content" > "App access". Felix:

1. Creates an account with email and password in the real project, in a release with accounts, and confirms the address. Reviewers cannot open a confirmation mail, and sync needs a confirmed address.
2. Adds invented data: one grade scale, one rubric, one class with invented pupils, one evaluation.
3. Enters address and password in Play Console, with the note that Google sign-in is not needed.

The password is kept only in Play Console and in Felix's password manager, never in a repository.
