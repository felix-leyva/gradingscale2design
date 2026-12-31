# Pupil data in Grading Scale: short risk note (draft)

> **Status:** draft of 2026-12-29 (gradingscale2#135), for a school that wants to decide whether teachers may synchronise pupil data. Not offered to anyone yet. It is not an impact assessment under Art. 35; that is the school's duty. It goes with `processing-terms.md`.

## What happens

Without an account, names and grades stay on the teacher's device, except for a fragment that an error report of the Android or desktop app may contain (with or without an account). With an account and synchronisation, classes, pupil names, rubrics, evaluations and grades are also stored in Google Firebase Realtime Database in Belgium, so that the teacher's devices show the same. Accounts will be for people of 18 or older (decided, not yet built). Sharing publishes grade scales and rubrics only, never pupil lists or grades. Sign-in runs only in the United States and handles the teacher's email address and IP address, no pupil data.

## Who can read it

The signed-in teacher. The operator can technically access it (the data is not encrypted end to end) and does so only to answer a request, fix a fault or restore data. Google hosts it under its data processing terms.

## How long

Until the teacher deletes it. A deleted item's content leaves the server at the next synchronisation; a marker with an internal ID stays until the account is deleted. Exception: the marker of a class keeps the class name, and that of a rubric keeps the text of the rubric. Backups are kept 30 days, error reports 30 to 90 days.

## Risks and what limits them

| Risk | What limits it | What stays |
|---|---|---|
| Someone else reads a teacher's data | per-account server rules; password or Google sign-in | a weak or reused password; a device without a screen lock |
| Data leaves the EU | pupil data is stored and backed up in the EU | the provider is a US company; safeguards are contractual; the teacher's sign-in data is in the US |
| Loss of data | copy on each device; daily backup | restoring one teacher is manual, goes back up to a day and is not yet rehearsed |
| Names appear in error reports | names are not put into reports on purpose | a fragment in an error message |
| Names appear in a shared item | the app asks not to write pupils' names; anyone can report a share | a teacher who writes one anyway |
| Sensitive data in free text | no field for comments about pupils | names of classes, evaluations and rubrics are free text |

## What the school should decide

- Whether teachers may process grades on the device they use (in some German states only with written approval, or not on a private device at all).
- Whether a service of a US provider with storage in the EU is acceptable.
- Whether initials or numbers must be used instead of names. The app works with them.
- That teachers use a screen lock and their own password, and delete pupils and evaluations that are no longer needed. Archiving a class does not delete its data.
