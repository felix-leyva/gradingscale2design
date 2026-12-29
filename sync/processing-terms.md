# Data processing terms for schools (draft)

> **Status:** draft of 2026-12-29 (gradingscale2#135). Not offered to anyone, not checked by a lawyer. Felix decided to offer terms a school can sign (`account-release-privacy.md` §7); this is the first text. German schools will need a German version. Text in [brackets] is filled in on signing. Felix's postal address is not written into this repository.
>
> **Must be true before these terms are offered:**
> - [ ] A script that deletes one account's synchronised data on written request (`account-release-privacy.md` §2 row 6).
> - [ ] A script that gives a school a copy of an account's data (not written, see `ux.md`, "Data portability").
> - [ ] A restore of one teacher rehearsed on a real instance (gradingscale2#117; `firebase/review/RESTORE.md` forbids real accounts until then).
> - [ ] Backups seen to expire after 30 days.
> - [ ] Two-step sign-in on every account of the operator that can reach the data.
> - [ ] The contact mailbox has a processing agreement, or §5 keeps pupil data out of it.
> - [ ] The 18+ sentence is in the app and the policy.

**Agreement under Art. 28 GDPR** between the school [name, address, represented by] (the **controller**) and Felix Leyva, [postal address], operator of the app Grading Scale, gradingscaleapp@gmail.com (the **processor**).

**Annex:** the email addresses of the teachers' accounts that this agreement covers, and the controller's contact for notices. The controller keeps it up to date in writing.

## 1. Subject, duration, purpose

The processor stores and synchronises data that the teachers of the annex enter in Grading Scale with their account, so that it is the same on their devices. The agreement runs until either side ends it by written notice.

Not covered, because the processor is the controller for it (see the privacy policy): the teacher's own account, crash statistics about the app, and publishing copies of grade scales and rubrics. Data that stays on a device without an account does not reach the processor, except for a fragment that an error report may contain (§4).

## 2. Data and people

| People | Data |
|---|---|
| Pupils | name, class membership, evaluations, choices per criterion, points, percentages and grades |
| Teachers | what they enter (grade scales, rubrics, class and evaluation names), an ID, name and type of each device, the time of each change |

No special categories of data (Art. 9) may be entered. The app has no field made for them; teachers must not write them into names or descriptions.

## 3. Instructions

The processor processes the data only to provide synchronisation, on the controller's documented instructions: this agreement, the teacher's use of the app, and written requests. Data goes to a third country only as §6 says, or where the law obliges the processor, who then tells the controller first unless the law forbids it. The processor tells the controller if an instruction seems to break data protection law.

## 4. Confidentiality and security (Art. 28(3)(b), 32)

Only the processor, and whoever the processor binds to confidentiality, may access the data, and only to answer a request, fix a fault or restore data.

- Encrypted in transit and at rest, not end to end.
- Each account can read and write only its own data; the server rules that enforce this are tested automatically.
- Stored in Belgium; a daily backup in the EU, kept 30 days.
- No advertising or analytics on this data. Pupil names and grades are not written to logs on purpose or to the sign-in service.
- The Android and desktop apps report errors to Sentry, with or without an account. A report can contain a fragment of the data the app was handling.

## 5. Help for the controller

The processor helps, as far as the processor can, to answer requests of pupils and parents (access, correction, deletion, copy) and with the duties of Art. 32 to 36, including an impact assessment (the risk note is the starting point). The processor reports a personal data breach to the controller without undue delay after learning of it, with what is known and what is being done.

Written requests must not contain pupil names or grades: name the teacher's account and describe the case.

## 6. Sub-processors

The controller agrees to these:

| Sub-processor | What | Where |
|---|---|---|
| Google (Firebase Realtime Database, and Cloud Storage for backups) | storage and backups | EU; access from other countries under Google's data processing terms (EU-US Data Privacy Framework or standard contractual clauses) |
| Sentry (Functional Software, Inc.) | only fragments of the controller's data in error reports, kept 30 to 90 days | EU (Germany); transfers under the same safeguards |

The sign-in service (Google Firebase Authentication) runs only in the United States. It holds the teacher's account, for which the processor is the controller, and no pupil data.

The processor passes the duties of this agreement on to the sub-processors through their data processing terms and stays liable to the controller for them (Art. 28(4)). A new or replaced sub-processor is announced to the controller in writing 30 days ahead; the controller may object and end the agreement.

## 7. End

When the agreement ends, the processor deletes the synchronised data of the accounts of the annex. If the controller asks within 30 days after the end for a copy, the processor first gives it that copy, over a secure channel and not by ordinary email, and then deletes the data. Without such a request, the processor deletes it when the 30 days are over. During the agreement the controller can ask for a copy or a deletion at any time. The processor confirms a deletion on request. A teacher can also delete the account in the app at any time.

Deleted data leaves the backups after 30 days and error reports expire after 30 to 90 days. Data on a teacher's own devices is not affected. Other records that remain are listed in the privacy policy.

## 8. Proof and checks

The processor gives the controller the information needed to show that Art. 28 is met, and allows audits, by the controller or someone it appoints, after agreeing a date.

[Place, date, signatures]
