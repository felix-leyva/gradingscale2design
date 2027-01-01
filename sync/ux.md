# UX of accounts, sync and sharing

> Status: v1.0, 2026-12-26; text on account shares updated 2026-12-27 (`sharing.md` Q-S7). "Sync · v1" and v2 screens 01 to 43 are approved (Felix). "Export my data" (v2 44 to 56 and its links) was approved and then withdrawn on 2026-12-27; a narrower export was approved the same day ("Export" below). The step "Terms for students' data" was added on 2027-01-01 (gradingscale2#476); it is not on a canvas.
> Written against architecture v0.4. No tickets yet: they come after this review.

**Apple sign-in is deferred** (Felix, 2026-12-27; [README](README.md), "Decided"). Where a screen or a text here shows Apple, build it without Apple. The pictures stay as they are.

**Accounts keep only the email** (Felix, 2026-12-27; [README](README.md), "Decided"). Where a screen or a text here shows the teacher's name or says "name and email", build it with the email only. The pictures stay as they are.

## 1. Where the designs are

| Canvas | Holds | Status |
|---|---|---|
| [Grading Rubric – Phone & Desktop, page "Sync · v1"](https://claude.ai/artifact/RkkPWwnruJ4iLHyBHH5K1E#page-sync-v1) | 18 screens: sign-in, first sync, status, offline, expired sign-in, sign-out | **Approved without changes** (Felix, 2026-12-26) |
| [GradingScale – Accounts, sync and sharing](https://claude.ai/artifact/2nPFsMreRrcgFTKi2MEfJF) | 56 screens: what v1 does not cover, and new versions of v1 screens 02, 06 and 13 | **Approved** (Felix, 2026-12-26); the export screens are withdrawn |

Pictures of every screen are in [`screens/`](screens/), so tickets can link to one. If a picture and its canvas differ, the canvas is newer. **Where a v2 screen replaces a v1 screen, v2 counts.**

None of this is in the app's code yet.

## 2. Rules for all screens

1. **Local work is never blocked.** No sync state stops grading or editing.
2. **Sync never asks in the middle of work.** A question appears only when the teacher starts something: signing in, signing out, deleting the account. The one exception is "Your account was deleted" (v2 10).
3. **One notice, two places.** A snackbar if the affected thing is on screen, and an entry under *Account › What sync changed*. The entry stays until the teacher presses OK. Two kinds stay longer: grades set aside (section 7), and a failed upload, which has no OK (v2 14).
4. **Mark on the gear of the settings** (gradingscale2#446, replaces the badge on the account button): amber is "something to look at", red is "needs you" (update the app, address not confirmed, sign-in expired, account deleted). Nothing else is marked: synced, syncing, offline and paused are words in the row "Account and sync" of the settings. That only warnings are marked was chosen by the project coordinator on 2026-12-31 and is easy to change.
   - Where a screen of v1 or v2 draws the account button, the gear stands now, and the account is reached through it: gear, then "Account and sync" ([settings](../settings/README.md)).
5. **Name the thing and the device:** "Deleted on Windows" (section 7), not "conflict" or "error". Never use engine words such as syncable, revision or parked.
6. **No promise that is not true** (see section 5).
7. **Same behaviour, other container:** sheet on the phone, dialog or side panel on desktop and web.
8. **The teal header stays reserved for editing**, as in the current app.
9. Notices contain pupil names, so they stay on the device: not in logs, analytics, crash reports or "Send report".

## 3. Sync · v1 (approved)

| # | Screen | What it settles | Source |
|---|---|---|---|
| 01 | [phone signed out evaluations](screens/v1/01-phone-signed-out-evaluations.png) | Entry point: the account button in the title bar. No nagging | options §9 |
| 02 | [phone sign in sheet](screens/v1/02-phone-sign-in-sheet.png) | Google, Apple, email. **Texts replaced by v2 01** | options §9, §11 |
| 03 | [phone first sync account already has data](screens/v1/03-phone-first-sync-account-already-has-data.png) | Merge / use the account’s data / cancel, with counts per side | architecture §9 |
| 04 | [phone first sync setting up](screens/v1/04-phone-first-sync-setting-up.png) | Progress of the first sync | options §9 |
| 05 | [phone synced](screens/v1/05-phone-synced.png) | Badge on the account button | options §9 |
| 06 | [phone account and sync offline sheet](screens/v1/06-phone-account-and-sync-offline-sheet.png) | Pending changes. The account sheet itself is replaced by v2 06 | options §9 |
| 07 | [phone grading while offline](screens/v1/07-phone-grading-while-offline.png) | Grading is never blocked | options §9 |
| 08 | [phone editing change from another device](screens/v1/08-phone-editing-change-from-another-device.png) | Quiet note while a rubric is open; v2 17 covers a real merge. It names only the changed part (section 7) | architecture §7.3 |
| 09 | [phone sign in expired](screens/v1/09-phone-sign-in-expired.png) | Work continues, sign in again to sync | architecture §9, §13.1 |
| 10 | [phone sign out sheet](screens/v1/10-phone-sign-out-sheet.png) | Keep (preselected) or remove the data; see “Differences” below | architecture §9 |
| 11 | [desktop account panel synced](screens/v1/11-desktop-account-panel-synced.png) | Panel next to the navigation rail | options §9 |
| 12 | [desktop sign in dialog](screens/v1/12-desktop-sign-in-dialog.png) | Same choices as 02 | options §9 |
| 13 | [desktop finish signing in in the browser](screens/v1/13-desktop-finish-signing-in-in-the-browser.png) | **Replaced by v2 34**: the code was missing | architecture §13.4 |
| 14 | [desktop first sync account already has data](screens/v1/14-desktop-first-sync-account-already-has-data.png) | Same as 03 | architecture §9 |
| 15 | [desktop grading while offline](screens/v1/15-desktop-grading-while-offline.png) | Same as 07 | options §9 |
| 16 | [dark phone account and sync offline](screens/v1/16-dark-phone-account-and-sync-offline.png) | Dark version of 06 |  |
| 17 | [dark phone editing change from another device](screens/v1/17-dark-phone-editing-change-from-another-device.png) | Dark version of 08 |  |
| 18 | [dark desktop account panel](screens/v1/18-dark-desktop-account-panel.png) | Dark version of 11 |  |

## 4. v2 (approved)

### Accounts

| # | Screen | What it settles | Source |
|---|---|---|---|
| 01 | [phone sign in corrected texts](screens/v2/01-phone-sign-in-corrected-texts.png) | v1 02 with corrected texts, plus “My shared items” for teachers who are not signed in | options §9 |
| 02 | [phone continue with email](screens/v2/02-phone-continue-with-email.png) | Sign in with email and password | options §11 |
| 03 | [phone create an account](screens/v2/03-phone-create-an-account.png) | New email account | options §11 |
| 04 | [phone check your inbox](screens/v2/04-phone-check-your-inbox.png) | Sync starts after the address is confirmed (decided, section 8) | new |
| 05 | [phone this email already has an account](screens/v2/05-phone-this-email-already-has-an-account.png) | Same person, second provider: link instead of a second account | architecture §13.5 |
| 06 | [phone account and sync](screens/v2/06-phone-account-and-sync.png) | v1 sheet plus shared items, ways to sign in, delete account | architecture §13 |
| 07 | [phone ways to sign in](screens/v2/07-phone-ways-to-sign-in.png) | Add a provider; the last one cannot be removed | architecture §13.5 |
| 08 | [phone data of another account](screens/v2/08-phone-data-of-another-account.png) | Device holds the data of another uid; never merged | architecture §9 |
| 09 | [phone delete the account](screens/v2/09-phone-delete-the-account.png) | Counts, ask whether to stop sharing (preselected: yes), sign in again to confirm | architecture §13.3 |
| 10 | [phone account deleted on another device](screens/v2/10-phone-account-deleted-on-another-device.png) | Another device found the deletion marker | architecture §13.3 |

### Sync notices

| # | Screen | What it settles | Source |
|---|---|---|---|
| 11 | [phone new phone nothing here yet](screens/v2/11-phone-new-phone-nothing-here-yet.png) | OS backups are off, so a new phone starts empty | architecture §13.2, §15 |
| 12 | [phone new phone getting your data](screens/v2/12-phone-new-phone-getting-your-data.png) | Skeletons and progress | options §9 |
| 13 | [phone account with something to look at](screens/v2/13-phone-account-with-something-to-look-at.png) | Amber badge and one “Look” entry | architecture §7 |
| 14 | [phone what sync changed](screens/v2/14-phone-what-sync-changed.png) | List of `DISCARDED`, set aside, returned and `FAILED` items. OK does not remove grades set aside (section 7) | architecture §4.3, §7 |
| 15 | [phone grades set aside](screens/v2/15-phone-grades-set-aside.png) | Grades whose criterion was lost (`sync_parked`, `LOST_CRITERION`) | architecture §7.3, §7.4 |
| 16 | [phone class comes back](screens/v2/16-phone-class-comes-back.png) | Class in use comes back (not needed to build: classes are only archived, gradingscale2#269) | architecture §7.2 |
| 17 | [phone rubric combined while open](screens/v2/17-phone-rubric-combined-while-open.png) | Merge arrives while the rubric is open | architecture §5.3, §7.3 |
| 18 | [phone a level no longer exists](screens/v2/18-phone-a-level-no-longer-exists.png) | Grade points to a level that was removed; not counted until chosen again. A typed percentage is different (section 7) | architecture §7.2 |
| 19 | [phone update the app to keep syncing](screens/v2/19-phone-update-the-app-to-keep-syncing.png) | `minWriteSchema` / `minReadSchema`; local work continues | architecture §14 |

### Sharing and import

| # | Screen | What it settles | Source |
|---|---|---|---|
| 20 | [phone rubrics with a way to shared ones](screens/v2/20-phone-rubrics-with-a-way-to-shared-ones.png) | Way to shared rubrics from the list | sharing §8 |
| 21 | [phone share a grade scale menu](screens/v2/21-phone-share-a-grade-scale-menu.png) | “Share a copy…” in the scale menu | sharing §8 |
| 22 | [phone share a rubric form](screens/v2/22-phone-share-a-rubric-form.png) | Country required, the rest optional | sharing §8 |
| 23 | [phone share not signed in](screens/v2/23-phone-share-not-signed-in.png) | Sharing works without an account (Felix, 2026-12-26); the screen says it is reviewed before it appears in search, and who can stop it | sharing §8 |
| 24 | [phone share offline](screens/v2/24-phone-share-offline.png) | Never queued | sharing §8 |
| 25 | [phone shared](screens/v2/25-phone-shared.png) | Where others find it | sharing §8 |
| 43 | [phone shared without an account](screens/v2/43-phone-shared-without-an-account.png) | Waiting for review; follows 23 (account shares use 25) | sharing §4 |
| 26 | [phone import grade scales](screens/v2/26-phone-import-grade-scales.png) | Curated and shared scales | sharing §7, §8 |
| 27 | [phone import rubrics](screens/v2/27-phone-import-rubrics.png) | Country first, then text | sharing §8 |
| 28 | [phone preview of a shared rubric](screens/v2/28-phone-preview-of-a-shared-rubric.png) | Read-only preview; says if the scale is already there | sharing §5, §8 |
| 29 | [phone imported your own copy](screens/v2/29-phone-imported-your-own-copy.png) | Own copy, with where it came from | sharing §5, §8 |
| 30 | [phone you already have this](screens/v2/30-phone-you-already-have-this.png) | Open mine, or import again | sharing §8 |
| 31 | [phone report a shared item](screens/v2/31-phone-report-a-shared-item.png) | Three reasons; personal data first | sharing §8 |
| 32 | [phone my shared items](screens/v2/32-phone-my-shared-items.png) | List with “Stop”; says that imported copies stay; marks items that wait for review | sharing §8 |
| 33 | [phone stop sharing](screens/v2/33-phone-stop-sharing.png) | Imported copies stay | sharing §8 |

### Desktop, web and dark

| # | Screen | What it settles | Source |
|---|---|---|---|
| 34 | [desktop finish in the browser with a code](screens/v2/34-desktop-finish-in-the-browser-with-a-code.png) | Replaces v1 13: code in the app | architecture §13.4 |
| 35 | [browser sign in page for the computer app](screens/v2/35-browser-sign-in-page-for-the-computer-app.png) | Same code in the browser, explicit yes | architecture §13.4 |
| 36 | [desktop what sync changed panel](screens/v2/36-desktop-what-sync-changed-panel.png) | Desktop version of 14 | architecture §7 |
| 37 | [desktop share a rubric dialog](screens/v2/37-desktop-share-a-rubric-dialog.png) | Desktop version of 22 | sharing §8 |
| 38 | [desktop import with preview](screens/v2/38-desktop-import-with-preview.png) | List and preview side by side | sharing §8 |
| 39 | [dark phone what sync changed](screens/v2/39-dark-phone-what-sync-changed.png) | Dark version of 14 |  |
| 40 | [dark phone share a rubric](screens/v2/40-dark-phone-share-a-rubric.png) | Dark version of 22 |  |
| 41 | [dark phone preview](screens/v2/41-dark-phone-preview.png) | Dark version of 28 |  |
| 42 | [dark desktop import with preview](screens/v2/42-dark-desktop-import-with-preview.png) | Dark version of 38 |  |

"options" is [`sync-options.md`](sync-options.md), "architecture" is [`sync-engine-architecture.md`](sync-engine-architecture.md), "sharing" is [`sharing.md`](sharing.md).

## Export (approved)

Approved by Felix on 2026-12-27. Ticket [gradingscale2#134](https://github.com/felix-leyva/gradingscale2/issues/134). Canvas: [GradingScale – Export evaluations and grade table](https://claude.ai/artifact/EZga2pWKQGvLqgehd9yCkM) (private). It ships **after 2.0**, which has no export.

Felix tried the full export the same day and decided against it: a teacher does not need the whole app as files, and sync will carry data between devices. **"Export my data", its JSON file and v2 screens 44 to 56 are withdrawn**; the "Export my data" link on v2 01, 06, 13 and 47 is not built.

| # | Phone | What it settles |
|---|---|---|
| E1 | [phone inside the evaluation](screens/export/01-phone-inside-the-evaluation.png) | Download button next to the pencil |
| E2 | [phone export one evaluation](screens/export/02-phone-export-one-evaluation.png) | Sheet for that evaluation: "Criteria" chip, table, save or copy |
| E3 | [phone class menu](screens/export/03-phone-class-menu.png) | "Export grades" in the class ⋮ menu |
| E4 | [phone choose evaluations](screens/export/04-phone-choose-evaluations.png) | Class export, step 1 |
| E5 | [phone save the class file](screens/export/05-phone-save-the-class-file.png) | Class export, step 2 |
| E6 | [phone grade table](screens/export/06-phone-grade-table.png) | "Export Exam Table" also saves a file |

| # | Desktop | What it settles |
|---|---|---|
| E11 | [desktop inside the evaluation](screens/export/11-desktop-inside-the-evaluation.png) | The grading screen's "Export" button |
| E12 | [desktop export one evaluation](screens/export/12-desktop-export-one-evaluation.png) | Dialog for that evaluation |
| E13 | [desktop class page](screens/export/13-desktop-class-page.png) | "Export grades" on the class page |
| E14 | [desktop choose evaluations](screens/export/14-desktop-choose-evaluations.png) | Class export, step 1 |
| E15 | [desktop save the class file](screens/export/15-desktop-save-the-class-file.png) | Class export, step 2 |
| E16 | [desktop grade table](screens/export/16-desktop-grade-table.png) | "Export Exam Table" dialog with the file button |

Rules:

- **One evaluation** is exported only from inside that evaluation, never from the Evaluations list. One row per student: one column per criterion (the "Criteria" chip, on at first, leaves them out), then percentage and grade. Unfinished students keep the criteria already graded; percentage and grade stay empty (in a class file both cells are empty).
- **A class**: step 1 lists its evaluations with all of them ticked, a count, "Select all", "Deselect all" and a scrolling list, without a table preview. "Continue" needs at least one (author default). Step 2 saves or copies, and "Back" returns. One row per student, two columns per chosen evaluation: grade and percentage.
- **Percentages are always in the file** for one evaluation and for a class, with no switch. The grade table keeps its "Include percentage" chip, which also applies to its file.
- **Grade table by points**: the existing "Export Exam Table" dialog gets a file button. Its other options and buttons stay.
- Each export is **one** Excel file (`.xlsx`, which OpenOffice and LibreOffice also open) or "Copy for Word / Docs". The button reads "Save Excel file (.xlsx)".
  - Changed by Felix on 2026-12-29 ([gradingscale2#319](https://github.com/felix-leyva/gradingscale2/issues/319)); it was a CSV file before. CSV has no cell types, so a grade such as `2+` had to be written as `'2+`.
  - In the file, names and grades such as `2+` or `3-` are text, kept as typed. Percentages, points and plain numeric grades (`2`, `1,3`) are numbers, so they can be calculated with and follow the device's decimal separator. A range ("Show as range", for points and percentages) holds two numbers and stays text.
- Felix decided that classes will only be archived, not deleted (ticket [gradingscale2#269](https://github.com/felix-leyva/gradingscale2/issues/269)). An archived class can still have evaluations, so its export stays.
- **Later, not now:** a printable PDF or Word file with the rubric. Rubric export and import is left to sync.

The pictures were drawn for CSV and still name it on the file button. They show the layout; colours, type and spacing are the app's (the desktop grade list behind E16 is a sketch, and E6 and E16 leave out the existing "Highest grade first" chip, which stays).

**Data portability.** While data stays on the device (2.0), class data never reaches Felix, so there is nothing to hand over. Once accounts sync, a teacher may ask for a copy of their account data (GDPR art. 15 and 20, answered within one month). This is answered without a button: the privacy policy names a contact address, and a script on Felix's computer exports one account (`firebase/review/account.mjs copy` in `gradingscale2`). Deleting an account does not depend on export. Until sync ships, classes and grades have no backup.

## Terms for students' data (before the first synchronisation)

Decided by Felix on 2027-01-01 ([gradingscale2#476](https://github.com/felix-leyva/gradingscale2/issues/476)): the terms for students' data are accepted in the app before the first synchronisation, and the version and the time are stored with the account. There is no picture and no canvas screen: Felix sees renders of the built screen before it is merged.

- **Where:** a step of the first-sync window (v1 03, v2 08), never over another window.
- **Title** "Students' data" (the longer heading of the web page broke inside a word at 200 % text). **Text** "Before your data is synchronised for the first time, please read and accept the terms for students' data." **Link** "Terms for students' data", which opens `https://gradingscale2.web.app/student-data-terms.html#<language>`. **Button** "Accept and synchronise". **Link** "Not now". No checkbox.
- **When:** after signing in (for email accounts after the address is confirmed), when the account has not accepted the current version. Nothing is uploaded, downloaded or replaced before. A second device of an account that has accepted is not asked, and neither is a device that resumes the same account.
- **Order:** where both sides have data, the terms come first, then the question of v1 03. Where the device holds another account's data, v2 08 comes first (default "Go back"); after "Replace" the terms of the signed-in account are shown, and the data is replaced only once they are accepted.
- **Offline:** "Nothing was changed" with "Try again".
- **Account panel:** while the terms wait, a card "To synchronise, read and accept the terms for students' data. Your data is safe on this device." with the button "Read the terms", and no "Sync now"; cards for an expired sign-in, the email address and a deletion go first. A row "Terms for students' data" is always there and opens the page.
- **"Not now"** (also back and a tap outside): **proposed, not decided.** Recommended: stay signed in without sync, and ask again at the next start and from the account panel. The other choice is to sign out, which would leave somebody who never accepts without "Delete account" in the app.

## 5. Texts of v1 that must change

| v1 says | Why it is wrong | v2 |
|---|---|---|
| Sync continues also when you close the app | The engine runs only while the app is open | "within seconds while the app is open" |
| Only you can see them | Data is not encrypted for the teacher alone | removed |
| (nothing about where the sign-in is stored) | Firebase Auth may store the email address in the US | said on the sign-in screen |
| (desktop sign-in without a code) | The hand-off needs a code to compare (review M7) | v2 34 and 35 |
| (sign-out, "remove from this phone") nothing about the weighted calculator | The calculator is not synced, so it does not come back | The sheet says so before the teacher confirms, and "remove" deletes it. "Keep a copy" stays preselected and keeps it (project coordinator, 2026-12-27; can still change before accounts ship) |

## 6. Differences with the other documents

Felix approved the screens on 2026-12-26, so these two choices hold. Architecture §9 was updated to match them (PR 1, merged).

| Topic | Earlier draft of architecture §9 | Approved |
|---|---|---|
| Sign out: preselected choice | remove the data | **keep** it (v1 10) |
| Device with another account's data | remove it by default | **Go back** is the default (v2 08), so that changes that were never synced are not lost |

Also approved: "Also stop sharing" is ticked by default when the account is deleted (v2 09).

## 7. What the machinery must add

- **Name and kind per device** (`meta/devices/{deviceId}`), with the time it was last seen. It has its place in architecture §6.1. By default an app writes the model or system ("Pixel 8", "Windows", "Firefox"), never a name a person gave the device, to avoid identifying anyone (gradingscale2#119; decided by the project coordinator, 2026-12-27, and easy to change). This differs from the approved screens, which show "Felix's laptop" or "Felix's Pixel 8" (for example v1 11, v2 06, v2 14); the pictures stay as they are. A teacher reads "Deleted on Windows", and two Windows computers look the same. Letting the teacher name a device later needs no change to the server rules. Needed by v1 11, v2 06 and every notice that names a device.
  Notices find the device through the row's `by` field, which already holds the device id. If the name is missing, the text falls back to "on another device".
- **A list of notices** that survives a restart and has a "seen" mark. `DISCARDED` syncables and `sync_parked` cover part of it; "class is back" and "rubric combined" have no row today.
- **Grades set aside stay in the list after OK** (gradingscale2#122). OK, and "OK to all", only take away the mark that something is new, so these entries no longer count for the badge and the "things to look at" line (v2 13). The entry stays, quieter, until the teacher deletes the grades ("Delete these 2 grades…", v2 15), because no other screen shows them. This changes the approved screens v2 14, 36 and 39, which say "OK removes an entry; nothing else changes": the sentence needs this exception. Decided by Felix, 2026-12-27; the pictures stay as they are.
- **A typed percentage keeps counting when its level is gone** (gradingscale2#122). A grade given as an exact percentage still counts and shows the level that percentage has in the new scale. Only a grade given by choosing a level stops counting until the teacher chooses again (v2 18). Decided by Felix, 2026-12-29.
- **The quiet note names only the changed part** (gradingscale2#122): name, subject, levels, criteria or descriptors, for example "Updated from Windows: criteria", and highlights no field. This differs from the approved screen v1 08, which says "weights of Grammar" and colours the field; v2 17 already names only the part. Decided by Felix, 2026-12-29; the pictures stay as they are.
- **Grades whose level went away have their own entry** (gradingscale2#310). When a change from another device takes levels away from a rubric and stored grades are left without one, the list says: "The levels of “Oral” were changed on Windows" / "3 grades have no level any more. Choose them again in grading." Its only action is "OK". It goes by itself once no such grade is left, and it shares a line with "rubric combined" for the same rubric. The approved screens do not draw it; it follows v2 14. Wording chosen by the project coordinator, 2026-12-29: it is **provisional**, Felix has not confirmed it, and it is easy to change.
- **A deleted grade scale has its own entry** (gradingscale2#321). When another device deletes the grade scale of a rubric that has evaluations, the list says "The grade scale of “Oral” was deleted on Windows". The text depends on whether the rubric can take another scale: "Its evaluations show no results until you choose another scale for the rubric or, if the rubric offers it, restore the old one." or, with one level per grade and grades given, "Its evaluations show no results for now. Their grades are kept. Open the rubric to restore the scale, or duplicate the rubric to use another one." Both changed when the rubric editor began to offer "Restore the scale" (gradingscale2#328). It does not always offer it to a rubric with its own levels, because such a rubric keeps no copy of the scale. Its only action is "OK", and it goes by itself once the rubric has another scale or the scale is back. The approved screens do not draw it; it follows v2 14. Wording chosen by the project coordinator, 2026-12-29: it is **provisional**, Felix has not confirmed it, and it is easy to change.
- **A rubric that is back has its own entry** (gradingscale2#407), on its own line. The title is "“Oral exam” is back", or "A rubric is back" without a name. The text depends on where the rubric was deleted. "It was deleted on this device, but “Reading test” on Windows uses it." when the deletion had not been sent yet. "It was deleted on Windows, but “Reading test” on this device uses it." on the device that keeps the rubric. "It was deleted, but “Reading test” on Windows uses it." when the device does not know who deleted it: on the device that deleted it, once the deletion was sent, and on a third device. Without a device name it says "another device". Its actions are "Open rubric" and "OK". German and Spanish texts exist. Nobody is told about a rubric that was already deleted before a restore of the account, and the device that deleted is not told when the rubric and the evaluation arrive in two different pulls. The approved screens do not draw it; it follows v2 16, where a class is back. The sentence "It was deleted, but …" was chosen by the project coordinator, 2026-12-31: it is **provisional** until Felix confirms it, and it is easy to change.
- **The set-aside texts name no device as the cause** (gradingscale2#122). The engine also sets grades aside when the criterion was removed on this device and a newer grade arrives, or split into subcriteria, or when the evaluation got another rubric (gradingscale2#427; the list then names the old rubric), and a criterion can come back later while the grades do not. The list and the screen therefore say "could no longer be graded", the screen adds "because the rubric was changed on this or another device", and the advice reads "To use them again, enter them again. If the rubric has no criterion for them, add one first." This differs from the approved screens v2 14 and 15. Wording chosen in gradingscale2#122, 2026-12-29. The reason said "the criteria were changed" until gradingscale2#427; the project coordinator chose "the rubric was changed" on 2026-12-31, because it is true in both cases. Felix has not confirmed either, and they are easy to change.
- **Account deletion asks whether to stop sharing** (architecture §13.3). The screen preselects yes, because items left online cannot be removed in the app afterwards.
- **Confirmed email** as a condition to start sync (decided, section 8).
- **Counts for the delete and first-sync screens**, from the local tables.

## 8. Decided (Felix, 2026-12-26)

1. **The email address is confirmed before sync starts.** A typing mistake would otherwise put pupil data in an account that the teacher cannot recover.
2. **"Grade Importer" becomes "Import"**, because it now holds rubrics too.
3. **Descriptors can be left out when sharing** (Q-S6). They are included unless the teacher turns them off.
4. **The author is shown only if the teacher fills in "Shared by"** (Q-S1).

5. **Sharing does not need an account** (Felix, 2026-12-26). This replaces "Share needs an account". Syncing still needs one.

What follows from 5 (`sharing.md` v0.2):

- The share belongs to an anonymous identity. Only that installation can remove it. The form says so once, with an optional "Sign in" (v2 23).
- "My shared items" and "Report" work without signing in.
- On sign-in the app hands the anonymous shares over to the account. They stay pending until reviewed.
- **An anonymous share appears in search only after Felix approves it** (Felix, 2026-12-26). Account shares appear at once, also with an unconfirmed email address (Felix, 2026-12-27; `sharing.md` Q-S7). Approval is a script; there is no moderator screen. A rejected item disappears from "My shared items".
- The limits against spam are weak without an account.

## Contact address

The app's contact address is `gradingscaleapp@gmail.com` (Felix, 2026-12-27). The screens v2 31 and 32 still draw `contact@example.com`.

## 9. Checked and not checked

- Checked: all 56 v2 screens rendered in a browser at their drawn size, with no cut or overflowing content.
- Not checked: 320 dp width, 200 % text size, measured contrast, screen readers, translated texts (German and Spanish are longer). These belong in the "done when" of the UI tickets.
- Not drawn: "Forgot password" steps, share errors (too many shares, item no longer shared, app too old for an item), offline state of Import, dark versions of the remaining screens.
- Not drawn, and needed before release for Apple guideline 1.2 (`sharing.md` §4): a published contact address in the app, and the message when the word filter rejects a share. The contact address should not be Felix's personal email.
