# Sharing: rules to accept, reporting and blocking

> Status: **approved by Felix**, 2026-12-29 ([gradingscale2#298](https://github.com/felix-leyva/gradingscale2/issues/298)). His three answers are in §9. Built behind the release switch: server part (gradingscale2#340), rules step (#346), review script (#365) and hide, report and block (#368).
> Builds on [`sharing.md`](sharing.md). Screens: [`screens/moderation/`](screens/moderation/), phone 00–07, desktop 10–17.

## 1. What Google Play asks for

From the [User Generated Content policy](https://support.google.com/googleplay/android-developer/answer/9876937) and its [help page](https://support.google.com/googleplay/android-developer/answer/12923286), read on 2026-12-29. Shared items are publicly accessible user content, so the strictest tier applies.

| Google asks for | Today | What this proposal adds |
|---|---|---|
| Terms of use or user policy, accepted **before** creating or uploading; it cannot be skipped | Nothing | Sharing rules with an accept step (§3) |
| "Guidelines on posting and consuming UGC before they actually engage" (help page) | Nothing | The same step before the first shared item is opened (§3) |
| The terms define objectionable content and behaviour and forbid it | Nothing | The text in §3 |
| Ongoing moderation, action against content and users | Word filter and `banned/{uid}` (gradingscale2#139), review of anonymous shares and review script (gradingscale2#140) | Reports about people, a ban command, a routine (§6) |
| In-app reporting of content **and users** | Content only (gradingscale2#131) | "Report this person" (§4) |
| In-app **blocking of users**; the help page says "report and block both users and content" | Nothing | "Block this person" and "Hide this rubric / grade scale" (§5) |

Google suggests separate, clearly labelled actions; the screens follow that. No dated policy change was found on the two pages.

## 2. What "a person" is

A share shows at most an optional "Shared by" text, and the owner's uid is private. There is nothing stable to report or block, so a share needs a **sharer code**:

- A random 22-character code per identity (anonymous or account), stored with every share as `meta.by` and repeated in its `pending` and `index` entries, which the rules require to equal the item's. It is not the uid and holds no name or email.
- **The price:** one person's shares can be seen to belong together. If a teacher fills in "Shared by" on only one of them, any reader learns who shared the others, past and future. This weakens "the author is shown only if filled in" (Q-S1); Felix accepted it (§9), and the sharing rules say it.
- Nobody else can use the code. `publishers/{uid} = code` is read and written only by that uid, and the rules accept it only together with `publisherUids/{code} = uid`. Both entries are created once: `publishers/{uid}` can be deleted, and the code retired, only after the deletion marker and only together in one request, so an account cannot swap its code to shed blocks. `publisherUids/{code}` can only be changed by its uid to `"retired"` (below), and is read by Felix only, through the script. An item is accepted only with the writer's own code. Without this, someone could publish rubbish under another teacher's code and get that teacher blocked.
- **Signing in does not move the code.** Anonymous shares handed over to an account keep their code; the account gets its own at its first publish. The device keeps its anonymous code.
- **Deleting the account** (after the deletion marker, before the login is removed, safe to repeat): in one request `publishers/{uid}` and `terms/{uid}` go and `publisherUids/{code}` is set to `"retired"`, which nobody can claim or change, so items left online cannot be imitated. Reports stay, as today.
- Official catalogue entries are published by us and have neither report nor block.

The real EU database still refuses everything, so no share exists there (check again before deploying). Every item can carry the code from the first day and nothing is migrated. **This is why it must be built before sharing is released.**

Options left out:

| Option | Why not |
|---|---|
| Publish the uid itself | Simpler, but it puts the account id in public data |
| Block by the "Shared by" text | Optional, not unique, anyone can type it |
| Hide single items only | Not blocking a user |

**Limit.** A code stands for one account or one installation, not for a human. A new install or a new account has a new code, and someone who shared before and after signing in has two. So a blocked person can reappear. What stands against it: anonymous shares are still reviewed before search, and Felix can ban. Email accounts with an invented address appear without review (Q-S7, decided); this proposal does not change that.

## 3. Sharing rules: where and what

**Where.** One step, shown once per device and again when the rules change (with the line "The rules have changed"):

- before the first shared item is opened (screens 00, 10), stored on the device only;
- before the first share (01, 11). "Cancel" leaves without sharing.

The share form keeps everything it has today (the note about students, the "not signed in" card, the contact line) and adds "By sharing you accept the sharing rules" with a link (02, 12). The rules can be read at any time from Import, then with "Close" only.

**Server.** The publish request also writes `terms/{uid} = { v, at }`. The current version is in `/config/sharing`, which the app already reads before publishing; the rules accept an item only with that version. An app that does not know the version says "Update the app to share" and publishes nothing; browsing goes on with the rules it knows.

**Text** (in the app, translated to German and Spanish, and apart from the privacy policy, as Google asks). The web page `https://gradingscale2.web.app/sharing-terms.html` ([gradingscale2#467](https://github.com/felix-leyva/gradingscale2/issues/467)) repeats it word for word and adds what the EU Digital Services Act asks for (§8). Below the rules, the link "How we check, and how to complain" leads there, in every window that shows them; the screens do not show it yet.

> **Sharing rules**
> - Everything you share is public. Others may copy it and change their copy, free of charge, for their teaching. Their copies stay after you stop sharing.
> - Your shares are linked by a random code, so that others can block you. A name under "Shared by" on one of them also says who shared the others.
> - Sharing needs you to be at least 18.
> - Share only what you wrote yourself or are allowed to pass on.
> - No names or details of students or other people.
> - No insults, hate, threats or harassment. Nothing sexual, violent or illegal. No advertising.
> - We remove what breaks these rules and can stop that person from sharing. You can report and block others.
> - Questions or complaints: gradingscaleapp@gmail.com

## 4. Reporting

On a shared item's preview, the flag (phone) or "Report or block" (desktop) opens four actions (03, 13): report the item, hide it, report the person, block the person. A person without "Shared by" shows as "No name given".

- **Report this rubric / grade scale:** the existing sheet (v2 31), unchanged.
- **Report this person** (04, 14): the same three reasons in the same order, names of people first. Stored as `personReports/{shareId}/{reporterUid} = { by, reason, at }`. The rules require that the item exists, `by` equals its code, `at` is the server time and `reason` is at most 500 characters. As with item reports, one per reporter and item. The code is stored in the report, so it survives when the owner stops sharing the item; only Felix's takedown or "dismiss" removes it.

A report needs no account. The person reported is not told.

Both report sheets also have the link "Report illegal content by email", below the contact line: it leads to the part of the web page (§3) that says what such an email needs. Reports from the app stay anonymous and get no answer; an email gets a receipt and a decision (gradingscale2#468). The screens do not show the link yet.

## 5. Hiding and blocking

- **Hide this rubric / grade scale** takes that one item out of search, with "Undo". No question.
- **Block this person** asks first (05, 15), then shows "Undo" (06, 16). Everything with that code disappears from search, preview and, later, links. It says "what was shared from the same account or installation", not more (§2, Limit).
- A line says how many items are hidden, so a short list is not a mystery. Copies already imported stay: they belong to the teacher.
- **Hidden and blocked** lists both, with "Unblock" or "Show", reachable from Import without an account (07, 17). Empty, it says "Nothing hidden or blocked".
- The list is stored **on the device only**, and kept at sign-out, account change and account deletion. The server never learns who blocks whom. A teacher with two devices blocks on each; syncing the list can come later without changing the share format.
- Hiding and blocking send nothing.

## 6. Moderation

- `review.mjs approve` copies `by` into the search entry (it builds the entry from a fixed field list today).
- `review.mjs reports` also walks reports about people. For a code it shows the items found in `index`, `pending` and the unlisted walk, and can take them all down. It also lists person reports whose item is gone.
- A new `ban` command bans both the current `owners/{id}` of those items and the uid behind the code: after a hand-over they differ. `owners` can hold any text, as the script's README warns. If the owner has already removed every item, only the uid behind the code can be banned; after an account deletion that code says `"retired"`, so there is nobody to ban and `ban` says so.
- A handled report is removed by the takedown or by "dismiss". A skipped one stays listed.
- Reports about a share stay on the server when the share is removed, because its sharer stops sharing it or deletes the account in the app. `list` and `reports` show them as reports about an earlier share (gone or replaced); `reports` offers only to dismiss them, and `takedown <shareId>` removes them too.
- **Noticing reports:** Google Cloud sends Felix an email when somebody reports something or shares without an account, at most one every two hours, and he then looks with the script (`firebase/report-mail` in `gradingscale2`, gradingscale2#473; switched on 2027-01-02). The email is an alert on a line of the log: what writes the line has no access to the database and no key. Faults of this chain are silent, so he also runs `review.mjs list` every three months without an email, with a calendar reminder. A daily automatic check with the script's key stays rejected: that key opens the **whole** project, including synced data under `/users`, and would have to stay readable unattended.
- The app promises no response time. The web page (§3) names no rhythm and no deadline: it says only that a person goes through the reports, and that an email about illegal content is confirmed and decided without undue delay.

## 7. What is reused and what is new

**Reused:** the share form and its sheet/dialog container, the report sheet and its reason rows, the preview's flag, the contact line, the review script and its takedown, `banned/{uid}`, the word filter, the review of anonymous shares.

**New:**

| Where | What |
|---|---|
| Server rules | `meta.by`, the two publisher nodes, `terms/{uid}` and its version, `personReports` |
| `core/domain`, `data/network` | Code on items and entries, person report, rules version in the publish request, account deletion |
| Device database | Hidden items and blocked codes (one migration); accepted rules version |
| `feature/sharing` | Rules step, four-action menu, person report, block question |
| `feature/importer` | Rules step before the first preview, hidden line, "Hidden and blocked", "Sharing rules" link |
| `firebase/review` | `by` on approval, person reports, `ban` |

Rough size: four pull requests (rules and server access; rules step; report, hide and block; review script).

## 8. Also before sharing is released (not code)

- Content rating questionnaire in Play Console: redo it (sharing adds user content). The agent prepares the answers, Felix sends them.
- Data safety form and privacy policy: shared content, reports, the sharer code and its link to the uid, the record of acceptance (uid, version, time). The privacy policy is Felix's document.
- Duties under the EU Digital Services Act for hosting users' content: checked, not legal advice. Outcome: a public page with the terms of sharing and sync, how we check, how anyone reports illegal content, how to object, and the contact (gradingscale2#467, `https://gradingscale2.web.app/sharing-terms.html`; its text lives only in `composeApp/src/accountWebResources/sharing-terms.html`), and the emails it promises: receipt, decision, and the reasons for a removal, a ban or a deleted account (gradingscale2#468). Publish the page only after Felix has approved its text, gradingscale2#468 is merged and both say the same. No legal representative is needed (Art. 13).
- Deploying the rules to the real database is Felix's step, as before.

Apple's rules beyond `sharing.md` §4 were not checked (iOS is unpublished).

## 9. Decisions (Felix, 2026-12-29)

He was asked the three questions with these recommendations and answered to do as recommended.

1. **Sharer code** (§2): one person's shares may be linked by a random code, although a name given once then covers all of them. Without it there is nothing to block.
2. **Sharing rules** (§3): the text is published as written, by Felix as the operator of the app, including free reuse "for their teaching".
3. **Reports** (§6): Felix looks at them by hand; the web page names no rhythm and no deadline. No automatic daily check with the script's key, so no key lies around for one. Since 2027-01-02 (Felix, gradingscale2#473) an email tells him about new reports and waiting shares, and without one he looks every three months (before: every two weeks, gradingscale2#467, and before that twice a week).

Decided later the same day (Felix, gradingscale2#135): sharing needs 18 years, also without an account. The rules in §3 say so; no birth date is asked. The rules version stays 1, because version 1 had not been released.
