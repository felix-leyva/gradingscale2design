# Classes and students — feature specification

Part of the grading rubric feature ([`grading-rubric.md`](grading-rubric.md)). Design: the rows **“Classes & students · phone / desktop / dark”** at the end of the canvas https://claude.ai/artifact/RkkPWwnruJ4iLHyBHH5K1E (boards 50–69, §11). Implementation tickets: **18–22** in [`grading-rubric/tickets/`](grading-rubric/tickets/README.md).

## Contents

1. [Goal](#1-goal)
2. [What changes](#2-what-changes)
3. [Glossary](#3-glossary)
4. [Domain model](#4-domain-model)
5. [Rules](#5-rules)
6. [Screens and flows](#6-screens-and-flows)
7. [Errors and confirmations](#7-errors-and-confirmations)
8. [Migration of existing data](#8-migration-of-existing-data)
9. [Implementation notes for this codebase](#9-implementation-notes-for-this-codebase)
10. [Open questions](#10-open-questions)
11. [Board index](#11-board-index)

---

## 1. Goal

A teacher sets up a class once and reuses it: for many evaluations, for next school year, and to build mixed groups (a “Spanish club” with students from 9a and 9b). **A student is stored once**, however many classes they are in. Adding students is quick in three ways: one by one with suggestions, by pasting a list, or by ticking them in other classes.

## 2. What changes

**Today** (code as of PR #43): `Evaluation` has a free-text `groupName` and its own `students` (`evaluation_student`, with the name). Students are typed per evaluation; the same child in two evaluations is two unrelated records, and there is no class to reuse.

**New:**

- `Student` is stored once (table `student`).
- `SchoolClass` = a name + its students (tables `school_class`, `class_student`).
- `Evaluation` points to a class (`class_id`). The free-text group field and the per-evaluation student editing go away; the evaluation's students follow its class (§5.5).
- New top-level destination **Classes**.

## 3. Glossary

| Term | Meaning |
|---|---|
| Student | A person, stored once. Only a name. |
| Class | A named group of students: “9b”, “Spanish club”. A student can be in many classes. |
| Archived class | Hidden from lists and pickers; its evaluations and grades are untouched. Can be restored. |
| Roster | The students of one evaluation: the class's students, plus anyone who has grades in it but has left the class since. |

## 4. Domain model

Proposed, in `core:domain` (`entities.models.rubric` or a new `entities.models.classes`):

```kotlin
@Serializable
data class Student(val id: String, val name: String)          // existing type, now a global entity

@Serializable
data class SchoolClass(
    val id: String,
    val name: String,                                         // blank allowed, marked "Name missing"
    val archived: Boolean = false,
    val studentIds: PersistentList<String>,                   // membership; shown A–Z by name
)

@Serializable
data class Evaluation(
    val id: String,
    val rubricId: String,
    val name: String,
    val classId: String,                                      // replaces groupName
    val students: PersistentList<RosterStudent>,              // the roster, §5.5
)

data class RosterStudent(val student: Student, val leftClass: Boolean)
```

Use the name `SchoolClass` (not `Class`).

## 5. Rules

### 5.1 Students

- Stored once. The name is the only field: one text, shown as typed; lists sort A–Z by that text (`localeCompare`, German collation, numeric).
- Two students may share a name (two “Anna”s are allowed).
- Renaming a student (All students › student, or a tap on the student in a class) renames them in every class and evaluation.
- **Delete student:** removes them from all classes and deletes their grades. With grades → confirmation first (§7); then an Undo snackbar. Without grades → just the Undo snackbar. Reachable from All students and from a class, with the same confirmation and Undo.
- A student in no class stays in **All students** (for example after being removed from their only class) and can be added to a class again. Deleting a student is also how pupil data is erased on request, archived classes included.

### 5.2 Classes

- **New class:** name + “Start empty” or “Copy the students of a class” (any class, archived included). Copying links the same student records; it never duplicates students. Typical use: next school year, copy 9b → 10b.
- **Rename** inline (“Class name” field, saves immediately, “Saved”). Blank → red outline + placeholder “Name missing”, not blocking.
- **Archive / Restore.** Archived classes are hidden from the Classes list (collapsed “Archived (n)”) and from “Use for evaluation”; they still appear in a student's evaluations and can be opened.
- **No Delete** (Felix, 2026-12-27, [gradingscale2#269](https://github.com/felix-leyva/gradingscale2/issues/269); replaces “delete an unused class”): a class can only be archived. The Undo right after **New class** still takes the new class back. The canvas boards still show “Delete class”.

### 5.3 Adding students to a class

Three ways, all from the class screen:

1. **Quick add** — the field “Add a student” at the end of the student list.
   - Typing suggests stored students who are not in this class yet (name contains the text, case-insensitive, at most 4), each with the classes they are in and an “Add” action. The last row is “Add “X” as a new student”.
   - **Enter:** if a stored student not in the class has exactly that name (trimmed, case-insensitive) → adds that student; otherwise creates a new student. If someone with that exact name is already in the class → hint “Already in 9b.” (warning colour), nothing added.
2. **Add students › Type or paste** — one name per line. Parse with the existing `StudentNameParser` (trimmed, blank lines dropped, commas are not separators, duplicates kept). Live preview, one row per name:
   - **New** — no stored student has that name → a new student is created.
   - **Existing** — a stored student who is not in this class has exactly that name → that student is reused. The row shows their classes and a “Different person?” action that turns the row into New (and back with “Same person”). Each stored student is matched at most once per paste.
   - **Skipped** — someone with that name is already in this class.
   - Summary line “4 names · 2 new · 1 existing · 1 skipped”. Button “Add N students” (N = new + existing), disabled at 0.
3. **Add students › Other classes** — search field + filter by class (phone: chips; desktop: a list with counts): All classes, then every other class, archived ones last. Students already in this class are hidden; a note says how many. With one class chosen, “Select all from 9a (n)”. Button “Add N students”.

After adding, the sheet/dialog closes and a snackbar says “3 students added to 9b.” with **Undo**.

### 5.4 Removing a student from a class

The × on the student's row removes the membership only. No confirmation: snackbar “Mia Koch removed from 9b. Their grades stay in the evaluations.” with **Undo**. Removing from a class never deletes grades.

### 5.5 Evaluations and classes

- **Use for evaluation** (from the rubric editor; phone sheet, desktop dialog): evaluation name + class (phone: one card per active class with student count and names; desktop: dropdown + the class's names below it) + **New class** (opens New class and comes back with it selected) → “Start grading”.
- **Roster** = the class's students ∪ students with at least one grade in this evaluation:
  - added to the class later → appears as “Not started”;
  - removed from the class, no grades → disappears from the evaluation;
  - removed from the class, with grades → stays, listed last under “No longer in 9b” in the student pickers (phone student sheet, desktop dropdown); their grades count as usual.
- Suggested implementation: keep `evaluation_student` as the materialized roster (grades reference it) with a `left_class` flag. Update it in the same transaction as the membership change: add to class → insert into every evaluation of that class; remove from class → delete the row if the student has no grades in that evaluation, else set `left_class = 1`. Adding them back clears the flag.
- Evaluations of an archived class stay fully usable.
- Changing the class of an existing evaluation is not offered (§10).

### 5.6 Validation (minimal, same as the rubric)

- Nothing blocks except “Add” with 0 students.
- Blank names (class, student, evaluation) are marked red with the placeholder “Name missing”.
- Blank lines in a paste are skipped silently.

## 6. Screens and flows

| | Phone | Desktop |
|---|---|---|
| Classes | List of class cards (name, “6 students · 2 evaluations”, names preview), “All students”, “Archived (n)”; footer “New class” | Left navigation: classes (selected = tertiary container), All students, Archived; header “New class” |
| Class | Header: name, counts, “Saved”, ⋮ (Copy to a new class, Archive). Class name field; Students card (initials avatar, “Also in …”, ×) with quick add, a tap on a student (not ×) opens the student sheet over the class; Evaluations card; footer “Add students” | Right pane: class name field, counts, buttons Copy to a new class / Archive / Add students; students table (Name, Also in, ×) with quick add, a tap on a student (not ×) opens the student in a dialog; Evaluations card |
| Add students | Bottom sheet; segmented “Type or paste” / “Other classes” | Dialog with the same tabs; two columns (names + preview; class filter + list) |
| New class | Bottom sheet; copy source = list | Dialog; copy source = dropdown |
| All students | Search + list (name, classes) → student sheet | Search + table + student panel on the right |
| Student | Name field, Classes chips (× to remove, “Add to a class”), Evaluations (% and grade), “Delete student” | Same; “Add to a class” is a dropdown. In All students the side panel, from a class a dialog |
| Use for evaluation | Sheet over the rubric editor | Dialog over the rubric editor |

**Student from a class** (Felix, 2026-12-31, [gradingscale2#403](https://github.com/felix-leyva/gradingscale2/issues/403)): a tap on a student in a class opens the same student view as All students, also in the “Edit class” window, which the student replaces until it is closed. Closing always comes back to the class. Boards 52 and 61 do not show this.

Platform rules are the rubric's (spec §8): phone = bottom sheets for choices, desktop = dropdowns and dialogs; same tokens, light and dark (spec §10); large text and 320 dp (spec §11).

Navigation: new `Destinations.Classes` (icon e.g. `Icons.Default.Groups`). A class is also reachable from “Use for evaluation” (New class) and from an evaluation (its class name links to the class).

## 7. Errors and confirmations

| Situation | Behaviour |
|---|---|
| Remove a student from a class | No confirmation; Undo snackbar; grades kept |
| Delete a student who has grades (from All students or from a class) | Confirmation (phone sheet / desktop dialog): “Delete Lena Hoffmann?” — “Lena Hoffmann is removed from 9b and Spanish club, and their grades in 2 evaluations are deleted. To keep the grades, only remove them from a class.” **Cancel** (primary) / **Delete student** (red). Cancel returns to the student. Then Undo snackbar |
| Get rid of a class | Archive it; there is no Delete |
| Pasted name already in the class | Row marked “Skipped” |
| Quick add: exact name already in the class | Hint “Already in 9b.”, nothing added |
| Blank name | Marked only (§5.6) |
| Add with 0 selected | Button disabled |

## 8. Migration of existing data

Database migration (SQLDelight) and the same logic for the wasmjs store. For each evaluation, oldest first:

1. **Class:** an existing class with the same trimmed group name (case-insensitive), else a new class with that name. A blank group name → a new class with a blank name per evaluation (marked “Name missing”, so the teacher names it).
2. **Students:** for each evaluation student in position order, reuse the first student of that class with exactly the same name who is not yet matched in this evaluation; else create a student and add them to the class.
3. Set `evaluation.class_id`. Rewrite `evaluation_student.student_id` and `criterion_grade.student_id` to the global student ids in the same transaction, so all grades survive.
4. Afterwards `evaluation.group_name` and `evaluation_student.name` are unused (drop them, or keep them read-only for one release).

Tests: two evaluations with group “9b” → one class; blank group → own class; duplicate names (“Anna”, “Anna”) stay two students; every grade is still there after migrating.

## 9. Implementation notes for this codebase

- **core:domain:** `SchoolClass`, global `Student`; `Evaluation.groupName` → `classId`. The student edits in `EvaluationEdit` (`AddStudents`, `RenameStudent`, `RemoveStudent`, `RestoreStudent`) move to a class editor (`SchoolClassEdit`: `Rename`, `AddStudents(ids)`, `AddNewStudents(names)`, `RemoveStudent`, `SetArchived`). Reuse `StudentNameParser`; add a pure `StudentNameMatcher` for the paste preview (New / Existing / Skipped) and the quick-add suggestions.
- **DAOs:** `SchoolClassDao`, `StudentDao` — SQLDelight and wasmjs store, like the existing rubric DAOs. Roster sync (§5.5) inside the DAO transaction.
- **Use cases (core:usecases):** classes with counts, get class, create (empty / copy), rename, archive/restore, delete (only the Undo of create; refuses if used), add/remove members, all students with their classes, rename/delete student (with grade count), student details (classes + evaluations), suggestions.
- **Feature:** a new module pair `feature:classes:api` / `impl` (Classes is its own destination), same pattern as `feature:rubric`. In `feature:rubric`: `EvaluationListCommand.Create(name, groupName)` → `Create(name, classId)`; the evaluation details screen's student editing becomes a read-only roster with an “Edit class” link; the grading student pickers get the “No longer in …” group.
- Strings in compose resources, `FormFactorPreviews`, light and dark, as in the rubric tickets.

## 10. Open questions

1. **Sort by last name?** Today A–Z by the name as typed. Option: a “Sort by last name” setting.
2. **Change an evaluation's class** after it was created? Not offered.
3. **More student fields** (number, email)? Not now.
4. **School year** as a field? Today it's part of the name (“8b · 2025/26”); “Copy to a new class” covers the yearly change.
5. **Import from a file** (CSV/Excel)? Paste covers it for now.

## 11. Board index

Boards are on the canvas and copied to `grading-rubric/canvas/`. Components: `PhoneClasses.dc.html` (prop `screen`) and `DesktopClasses.dc.html` (prop `view`); the other files are thin wrappers that set the prop. Their scripts hold the reference logic (paste matching, roster rules, snackbars).

| # | Board | Canvas file | Variant | Screen |
|---|---|---|---|---|
| 50 | Phone · Classes | `grading-rubric/canvas/PhoneClasses.dc.html` | `PhoneClasses` screen="Classes" | [50-phone-classes.png](grading-rubric/screens/50-phone-classes.png) |
| 51 | Phone · New class (sheet) | `grading-rubric/canvas/ClsPhoneNew.dc.html` | `PhoneClasses` screen="New class" | [51-phone-new-class-sheet.png](grading-rubric/screens/51-phone-new-class-sheet.png) |
| 52 | Phone · Class 9b | `grading-rubric/canvas/ClsPhoneClass.dc.html` | `PhoneClasses` screen="Class" | [52-phone-class-9b.png](grading-rubric/screens/52-phone-class-9b.png) |
| 53 | Phone · Class · add one student (suggestions) | `grading-rubric/canvas/ClsPhoneQuickAdd.dc.html` | `PhoneClasses` screen="Quick add" | [53-phone-class-add-one-student-suggestions.png](grading-rubric/screens/53-phone-class-add-one-student-suggestions.png) |
| 54 | Phone · Add students · type or paste (sheet) | `grading-rubric/canvas/ClsPhoneAddPaste.dc.html` | `PhoneClasses` screen="Add · type or paste" | [54-phone-add-students-type-or-paste-sheet.png](grading-rubric/screens/54-phone-add-students-type-or-paste-sheet.png) |
| 55 | Phone · Add students · from other classes (sheet) | `grading-rubric/canvas/ClsPhoneAddExisting.dc.html` | `PhoneClasses` screen="Add · from other classes" | [55-phone-add-students-from-other-classes-sheet.png](grading-rubric/screens/55-phone-add-students-from-other-classes-sheet.png) |
| 56 | Phone · Class · student removed (undo) | `grading-rubric/canvas/ClsPhoneRemoved.dc.html` | `PhoneClasses` screen="Removed (undo)" | [56-phone-class-student-removed-undo.png](grading-rubric/screens/56-phone-class-student-removed-undo.png) |
| 57 | Phone · Class · more actions (sheet) | `grading-rubric/canvas/ClsPhoneActions.dc.html` | `PhoneClasses` screen="Class actions" | [57-phone-class-more-actions-sheet.png](grading-rubric/screens/57-phone-class-more-actions-sheet.png) |
| 58 | Phone · All students | `grading-rubric/canvas/ClsPhoneAll.dc.html` | `PhoneClasses` screen="All students" | [58-phone-all-students.png](grading-rubric/screens/58-phone-all-students.png) |
| 59 | Phone · One student (sheet) | `grading-rubric/canvas/ClsPhoneStudent.dc.html` | `PhoneClasses` screen="Student" | [59-phone-one-student-sheet.png](grading-rubric/screens/59-phone-one-student-sheet.png) |
| 60 | Phone · Use for evaluation · choose a class (sheet) | `grading-rubric/canvas/ClsPhoneEval.dc.html` | over `PhoneEditor` `PhoneClasses` screen="Use for evaluation" | [60-phone-use-for-evaluation-choose-a-class-sheet.png](grading-rubric/screens/60-phone-use-for-evaluation-choose-a-class-sheet.png) |
| 61 | Desktop · Classes · class 9b | `grading-rubric/canvas/DesktopClasses.dc.html` | `DesktopClasses` view="Class" | [61-desktop-classes-class-9b.png](grading-rubric/screens/61-desktop-classes-class-9b.png) |
| 62 | Desktop · Add students · type or paste (dialog) | `grading-rubric/canvas/ClsDesktopAddPaste.dc.html` | `DesktopClasses` view="Add · type or paste" | [62-desktop-add-students-type-or-paste-dialog.png](grading-rubric/screens/62-desktop-add-students-type-or-paste-dialog.png) |
| 63 | Desktop · Add students · from other classes (dialog) | `grading-rubric/canvas/ClsDesktopAddExisting.dc.html` | `DesktopClasses` view="Add · from other classes" | [63-desktop-add-students-from-other-classes-dialog.png](grading-rubric/screens/63-desktop-add-students-from-other-classes-dialog.png) |
| 64 | Desktop · New class · copy the students of 9b (dialog) | `grading-rubric/canvas/ClsDesktopNew.dc.html` | `DesktopClasses` view="New class" | [64-desktop-new-class-copy-the-students-of-9b-dialog.png](grading-rubric/screens/64-desktop-new-class-copy-the-students-of-9b-dialog.png) |
| 65 | Desktop · All students · one student open | `grading-rubric/canvas/ClsDesktopAll.dc.html` | `DesktopClasses` view="All students" | [65-desktop-all-students-one-student-open.png](grading-rubric/screens/65-desktop-all-students-one-student-open.png) |
| 66 | Desktop · Use for an evaluation · choose a class (dialog) | `grading-rubric/canvas/ClsDesktopEval.dc.html` | over `DesktopEditor` `DesktopClasses` view="Use for an evaluation" | [66-desktop-use-for-an-evaluation-choose-a-class-dialog.png](grading-rubric/screens/66-desktop-use-for-an-evaluation-choose-a-class-dialog.png) |
| 67 | Dark · Phone · Class 9b | `grading-rubric/canvas/ClsDarkPhoneClass.dc.html` | `PhoneClasses` screen="Class" (dark) | [67-dark-phone-class-9b.png](grading-rubric/screens/67-dark-phone-class-9b.png) |
| 68 | Dark · Phone · Add students · type or paste (sheet) | `grading-rubric/canvas/ClsDarkPhoneAddPaste.dc.html` | `PhoneClasses` screen="Add · type or paste" (dark) | [68-dark-phone-add-students-type-or-paste-sheet.png](grading-rubric/screens/68-dark-phone-add-students-type-or-paste-sheet.png) |
| 69 | Dark · Desktop · Classes · class 9b | `grading-rubric/canvas/ClsDarkDesktopClass.dc.html` | `DesktopClasses` view="Class" (dark) | [69-dark-desktop-classes-class-9b.png](grading-rubric/screens/69-dark-desktop-classes-class-9b.png) |
