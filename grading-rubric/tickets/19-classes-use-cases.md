# 19 · Classes and students: use cases and name matching

**Goal:** everything the class screens need, as tested use cases.

## Scope
- Pure `StudentNameMatcher`: paste text (via `StudentNameParser`) + class + stored students → rows **New / Existing / Skipped**, each stored student matched at most once, “Different person” override per row. Quick-add suggestions (contains, case-insensitive, max 4, not in the class) and the Enter rule (spec §5.3).
- Use cases: classes with counts (students, evaluations), get class, create (empty / copy members of another class), rename, archive / restore, delete (refused while an evaluation uses it), add members (ids, new names), remove member, all students with their classes, student details (classes + evaluations with result), rename student, delete student (returns graded-evaluation count for the confirmation).
- Undo: every destructive use case can be reversed by the UI (return what is needed to restore, like the rubric's undo).

## Done when
- Unit tests for the matcher (new / existing / skipped / duplicates / override) and for every use case, incl. delete refusal and grade counts.

Depends on 18. Refs: [spec](../../classes-and-students.md) §5.
