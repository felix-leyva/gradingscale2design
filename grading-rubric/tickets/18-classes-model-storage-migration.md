# 18 · Classes and students: model, storage, migration

**Goal:** students are stored once, classes group them, and every evaluation points to a class. Existing data keeps all its grades.

## Scope
- `core:domain`: global `Student`, `SchoolClass` (name, archived, studentIds), `Evaluation.classId` replacing `groupName`, roster with `leftClass` (spec §4, §5.5).
- SQLDelight (`data:persistance:db`): tables `student`, `school_class`, `class_student`; `evaluation.class_id`; `evaluation_student.left_class`. Same in `wasmjs-storage`.
- DAOs `StudentDao`, `SchoolClassDao` (Flow reads, suspend writes).
- **Roster sync** in the same transaction as a membership change: added to a class → added to every evaluation of that class; removed → row deleted if no grades in that evaluation, else `left_class = 1` (spec §5.5).
- **Migration** of existing evaluations: one class per group name, students matched by exact name inside that class, grade rows rewritten to the global ids (spec §8).

## Done when
- Migration tests: two evaluations with group “9b” → one class; blank group → its own class; two “Anna”s stay two students; every grade survives.
- Roster sync tests (add, remove without grades, remove with grades, add back).
- Round-trip tests for both persistence implementations.

Refs: [spec](../../classes-and-students.md) §2, §4, §5.5, §8.
