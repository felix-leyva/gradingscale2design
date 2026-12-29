# Sharing: rules to accept, reporting and blocking people

> Status: **proposal, waiting for Felix**, 2026-12-29 ([gradingscale2#298](https://github.com/felix-leyva/gradingscale2/issues/298)). Nothing here is built, and nothing is built before Felix approves it.
> Builds on [`sharing.md`](sharing.md). Screens: [`screens/moderation/`](screens/moderation/).

## 1. What Google Play asks for

From the [User Generated Content policy](https://support.google.com/googleplay/android-developer/answer/9876937) and its [help page](https://support.google.com/googleplay/android-developer/answer/12923286), read on 2026-12-29. Shared items are publicly accessible user content, so the strictest of the three tiers applies.

| Google asks for | Today | What this proposal adds |
|---|---|---|
| Terms of use or user policy, accepted **before** creating or uploading; it cannot be skipped | Nothing | Sharing rules with an accept step (§3) |
| The terms define objectionable content and behaviour and forbid it | Nothing | The text in §3 |
| Ongoing moderation, action against content and users | Word filter (gradingscale2#139), review of anonymous shares before search, review script, `banned/{uid}` (gradingscale2#140) | Reports about people in the script, a ban command, a routine (§6) |
| In-app reporting of content **and users** | Content only (gradingscale2#131) | "Report this person" (§4) |
| In-app **blocking of users** | Nothing | "Block this person" (§5) |

Google suggests separate, clearly labelled actions for report and block; the screens follow that. No dated policy change was found on the two pages.

## 2. What "a person" is

A share shows at most an optional "Shared by" text, and the owner's uid is private. There is nothing stable to report or block, so a share needs a **sharer code**:

- A random 22-character code per identity (anonymous or account), stored with every share as `meta.by` and repeated in its search entry. It says nothing about the person: no name, no email, not the uid.
- One person's shares can then be seen to belong together, also without a name. That is new, and the price of blocking.
- The server makes sure nobody else can use it: `publishers/{uid} = code` (read and written only by that uid) and `publisherUids/{code} = uid` (created once, read only by the owner). An item is accepted only with the writer's own code. Without this, someone could publish rubbish under another teacher's code and get that teacher blocked.
- When anonymous shares are handed over to an account that has no code yet, the account takes over the code, so blocks keep working. An account that already has one keeps it, and the older shares keep theirs.
- Official catalogue entries have no code: they can be reported as content, not blocked.

No share exists on the real database yet, so every item has the code from the first day and nothing is migrated. **This is why it must be built before sharing is released.**

Options left out:

| Option | Why not |
|---|---|
| Publish the uid itself | Simplest, but it puts the account id in public data |
| Block by the "Shared by" text | Optional, not unique, anyone can type it |
| Hide single items only | Not blocking a user, so it does not meet the policy |

**Limit.** A new install, or a new account, has a new code, so a blocked person can return. This is true of every app that lets people post without identity checks. What stands against it: anonymous shares are still reviewed before search, and Felix can ban. Email accounts with an invented address appear without review (Q-S7, decided); this proposal does not change that.

## 3. Sharing rules: where and what

**Where.** A step before the share form, the first time a teacher presses "Share a copy…" on a device, and again when the rules change (screen 01, desktop 11). "Cancel" leaves without sharing. Afterwards the form says "By sharing you accept the sharing rules" with a link (02, 12). The rules can also be opened at any time from Import (06).

**Server.** The publish request also writes `terms/{uid} = { v, at }`, and the rules accept an item only with the current version. Nobody can publish without it, and there is a record of who accepted what and when. It goes when the account is deleted.

**Text** (in the app, translated to German and Spanish; short enough that no separate web page is needed, and it stays apart from the privacy policy as Google asks):

> **Sharing rules**
> - Everything you share is public. Others may copy and change it for free, and their copies stay after you stop sharing.
> - Share only what you wrote yourself or are allowed to pass on.
> - No names or details of students or other people.
> - No insults, hate, threats or harassment. Nothing sexual, violent or illegal. No advertising.
> - We remove what breaks these rules and can stop that person from sharing. You can report and block others.
> - Questions or complaints: gradingscaleapp@gmail.com

## 4. Reporting

On a shared item's preview, the flag (phone) or "Report or block" (desktop) opens three actions (03, 13):

1. **Report this rubric / grade scale**: the existing sheet (v2 31), unchanged.
2. **Report this person**: "Shares offensive things or spam", "Shares names of students or other people", "Something else" (04, 14). Stored as `personReports/{code}/{reporterUid} = { reason, shareId, at }`: one per reporter and person, a new one replaces it.
3. **Block this person**.

A report needs no account. The person reported is not told.

## 5. Blocking

- A question first (05, 15), then a message with "Undo" (06, 16).
- Everything with that code disappears from search, preview and, later, links. A line says how many items are hidden, so an empty list is not a mystery.
- Copies already imported stay: they belong to the teacher.
- **Blocked people** lists them with "Unblock", reachable from Import without an account (07, 17). A person without "Shared by" shows as "No name given", with the item they were blocked from.
- The list is stored **on the device only**. The server never learns who blocks whom. A teacher with two devices blocks on each; syncing the list with the account can come later without changing the server's share format.
- Blocking is not reporting: nothing is sent.

## 6. Moderation

- `review.mjs reports` also walks reports about people: it shows all their items, can take them all down and can ban the uid behind the code. A `ban` command replaces typing into the console.
- Reports reach nobody by themselves. A small script on Felix's computer would look once a day and show a desktop notification when something waits. It uses the key the review script already needs.
- The app promises no response time.

## 7. What is reused and what is new

**Reused:** the share form and its sheet/dialog container, the report sheet and its reason rows, the preview's flag, the contact line, the review script and its takedown, `banned/{uid}`, the word filter, the pre-review of anonymous shares.

**New:**

| Where | What |
|---|---|
| Server rules | `meta.by` and the two publisher nodes; `terms/{uid}` required to create an item; `personReports` |
| `core/domain`, `data/network` | Sharer code on items and entries; report a person; accept-rules version in the publish request; hand-over and account deletion handle the new nodes |
| Device database | A table of blocked codes (one migration) |
| `feature/sharing` | Rules step, the three-action menu, person report, block question |
| `feature/importer` | Hidden line, "Blocked people", "Sharing rules" link |
| `firebase/review` | Person reports, `ban`, the daily check |

Rough size: four tickets-sized pull requests (rules and server access; rules screen; report and block; review script).

## 8. Also before sharing is released (not code)

- Content rating questionnaire in Play Console: redo it (sharing adds user content). The agent prepares the answers, Felix sends them.
- Data safety form and privacy policy: add shared content, reports and the sharer code. The privacy policy is Felix's document.
- Deploying the rules to the real database is Felix's step, as before.

**Not checked:** duties under the EU Digital Services Act for hosting users' content (for example telling a sharer why something was removed), and Apple's rules beyond what `sharing.md` §4 already lists (iOS is unpublished). This is not legal advice.

## 9. Questions for Felix

1. **Sharer code** (§2): may one person's shares be linked by a random code, also shares without a name? *Recommendation: yes. Without it there is nothing to block.*
2. **Sharing rules** (§3): is this text right for you to publish as the operator of the app? *Recommendation: yes, as written.*
3. **Reports** (§6): will you look at them within a few days, with the daily notification on your computer? *Recommendation: yes. Google expects timely action.*
