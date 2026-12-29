# Privacy work before accounts are released (gradingscale2#135)

> **Status:** draft of 2026-12-29. Nothing here is published. Felix signs off each point; the console and account steps are his.

Version 2.0 has no accounts. This is what has to be true before a version with accounts, sync and sharing reaches Google Play.

## 1. Already there

- **Privacy policy** (the document linked from Play and from the app, dated 2026-12-27): it already covers sign-in (only the email, stored in the US), what is synchronised, storage in Belgium, 30 days of backups, pupils' data, sharing, reports about items, account deletion in the app and by email, and the legal basis.
- **Deletion inside the app** (gradingscale2#123).
- **Data safety form:** sent for 2.0 and 0.17 together. It says that no account can be created, so it must change.

**One gap is already true for 2.0:** Sentry stores a city and a country, derived from the IP address, with the events of 2.0 (seen on 2026-12-29). The policy says that Sentry receives the IP address, not that a place is stored. The first addition of §4 closes this and need not wait for accounts. The Data safety form already declares approximate location.

## 2. Missing

| # | Point | Who | State |
|---|---|---|---|
| 1 | Web page to ask for account deletion | agent writes, Felix publishes the web app | text in §3 |
| 2 | Policy additions | Felix edits his document | text in §4 |
| 3 | Data safety form for accounts | Felix sends it | answers in §5 |
| 4 | Test account for Play review | Felix (real project) | steps in §6 |
| 5 | The policy link in the accounts release | agent | not built. The only link is on the old import screen, which a release with sharing does not show: the new import screen needs one, and so does "What is stored" on the sign-in screen |
| 6 | A way to carry out a deletion asked by email | agent writes, Felix runs | missing. Deleting the user in the Firebase console would leave the data, the sharer code, the accepted rules and the shares. It needs a script that follows the order of the app: marker, shares and code, data, login |
| 7 | Reports about items that are gone | agent | when a sharer stops sharing, the reports about the item stay, and the review script never removes them |
| 8 | Assessment for pupil data (DPIA) and data processing terms | Felix, with advice if needed | not drafted. Google's Firebase terms cover Auth and the database; the free Gmail that receives requests has no processing agreement |
| 9 | Minimum age for an account | Felix, legal advice | open. The app is 13+. The account rests on a contract (art. 6(1)(b) GDPR), so the question is from which age a teacher or student may enter into it |
| 10 | EU Digital Services Act duties for hosted content | agent checks, Felix decides | not checked yet (sharing-moderation §8) |
| 11 | How installed apps learn of the change | Felix | proposal: the release notes and the new date of the policy; no popup, because an account is optional |

## 3. Web page: delete your account

Google Play asks for a web address where a person can ask for the deletion of their account without installing the app. The page must load, name the app or developer as the store listing does, make the request easy to find and say what is kept ([Play help](https://support.google.com/googleplay/android-developer/answer/13327111), read 2026-12-29). An email address for requests is one of the accepted ways.

Proposed address: `https://gradingscale2.web.app/delete-account.html`, a static page shipped with the web app. It is live only after Felix publishes the web app. That address already answers today, with the app itself, so **check that the text below shows** before entering it in Play Console.

> # Delete your Grading Scale account
>
> Grading Scale is an app by felixlf.
>
> **Ask us to delete your account:** write to [gradingscaleapp@gmail.com](mailto:gradingscaleapp@gmail.com?subject=Delete%20my%20Grading%20Scale%20account) from the email address of your account. Say whether the grade scales and rubrics that you shared should be removed too. We answer within one month.
>
> **Or delete it yourself in the app:** open your account, choose "Delete account and online copy…" and sign in again to confirm. You choose whether to stop sharing your shared items and whether to keep the data on your device.
>
> **What is deleted:** your account (email address and sign-in) and everything synchronised with it: grade scales, rubrics, classes, student names, evaluations, grades, the names and types of your devices and the times of changes.
>
> **What remains:**
> - database backups, for up to 30 days;
> - Google's sign-in records, for up to 180 days;
> - a note that the account was deleted (its internal ID and the time);
> - the ID and time of your last publication;
> - your retired sharer code, a random text that nobody can use again;
> - items that you chose to keep shared, stored with your account ID and sharer code, until you ask us to remove them;
> - if we have stopped your account from publishing, that block;
> - what is stored under the anonymous ID of an installation rather than under your account: items shared without an account, reports that you sent, and the record that the sharing rules were accepted. Write to us to have it removed.
>
> Data on your own devices stays until you delete it there.
>
> [Privacy policy](https://docs.google.com/document/d/1r_90vOw0WLOEutsSwYxe2cukSGP8iGjisfmhQCghCHo)

## 4. Additions to the privacy policy

**Now, for 2.0** — in "Crash and diagnostic reports":

> From the IP address Sentry derives an approximate place (city and country), which it stores with the report.

This sentence goes, or changes, if Sentry is set to store no location and a new event shows that it does not.

**When gradingscale2#298 is complete** (today only the server part exists) — in "Sharing with other teachers", after the two bullets about shares with and without an account:

> Your shares carry a random code, the same for all of them, so that others can report or block the person who shared them. The code does not contain your name or email address. If you fill in "Shared by" on one of them, readers can tell that the others are yours too.
>
> Before you open shared items or share for the first time, you accept the sharing rules. When you share, we store that your account or installation ID accepted them, which version and when.
>
> You can report a person as well as an item. We store the item, the reason, the time, the code of the reported person and the anonymous ID of your installation. What you hide or block is stored only on your device.

**With accounts** — in "Deleting your account", add to the records that remain: "your retired sharer code; the items you keep shared, with your account ID and code; reports sent from your installation, stored under its anonymous ID; and, if we stopped your account from publishing, that block." The sentence "Reports are removed when we take the item down" stays true; reports about an item that its sharer withdrew need point 7 of §2.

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
| Approximate location | yes (already) | no | Analytics, App functionality | city and country that Sentry derives from the IP address; country (required) and city (optional) typed for a share. It stays also after 0.17 is gone |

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
