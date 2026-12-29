# Pupil data in Grading Scale: short risk note (draft)

> **Status:** draft of 2026-12-29 (gradingscale2#135), for a school that wants to decide whether teachers may synchronise pupil data. Not offered to anyone yet. It is not an impact assessment under Art. 35; that is the school's duty. It goes with `processing-terms.md`.

## What happens

Without an account, names and grades stay on the teacher's device. With an account and synchronisation, classes, pupil names, rubrics, evaluations and grades are also stored in Google Firebase Realtime Database in Belgium, so that the teacher's devices show the same. Accounts are for people of 18 or older. Sharing publishes grade scales and rubrics only, never pupil lists or grades.

## Who can read it

The signed-in teacher. The operator can technically access it (the data is not encrypted end to end) and does so only to answer a request, fix a fault or restore data. Google hosts it under its data processing terms.

## How long

Until the teacher deletes it. A deleted item's content leaves the server at the next synchronisation; a marker with an internal ID stays until the account is deleted, and the marker of a class keeps the class name. Backups are kept 30 days.

## Risks and what limits them

| Risk | What limits it | What stays |
|---|---|---|
| Someone else reads a teacher's data | per-account server rules; password or Google sign-in | a weak or reused password; a device without a screen lock |
| Data leaves the EU | storage and backups in the EU | the provider is a US company; safeguards are contractual |
| Loss of data | copy on each device; daily backup | a restore is manual and goes back up to a day |
| Names appear in error reports | names are not put into reports on purpose | a fragment in an error message |
| Names appear in a shared item | the app asks not to write pupils' names; anyone can report a share | a teacher who writes one anyway |
| Sensitive data in free text | no field for comments about pupils | names of classes, evaluations and rubrics are free text |

## What the school should decide

- Whether teachers may process grades on the device they use (in some German states only with written approval, or not on a private device at all).
- Whether a service of a US provider with storage in the EU is acceptable.
- Whether initials or numbers must be used instead of names. The app works with them.
- That teachers use a screen lock and their own password, and delete classes' pupil data when it is no longer needed.
