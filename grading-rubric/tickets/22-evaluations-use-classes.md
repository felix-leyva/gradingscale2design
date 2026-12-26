# 22 · Evaluations use classes

**Goal:** an evaluation is created for a class, and its students follow the class.

## Scope
- **Use for evaluation** (rubric editor): phone sheet with class cards, desktop dialog with a class dropdown; evaluation name; **New class** opens ticket 20's New class and returns with it selected; “Start grading”. `EvaluationListCommand.Create(name, groupName)` → `Create(name, classId)`.
- Remove the free-text group field and the per-evaluation student editing (`EvaluationEdit.AddStudents/RenameStudent/RemoveStudent/RestoreStudent`); the evaluation details show the roster read-only with an “Edit class” link.
- Grading: student pickers (phone student sheet, desktop dropdown) list the roster; students who left the class but have grades are listed last under “No longer in 9b”; new class members show “Not started”. Header/meta use the class name.

## Done when
- Matches screens 60 and 66; creating an evaluation for 9b shows 9b's students; adding a student to 9b later shows them as Not started; removing a graded student keeps their grades in the evaluation.

Depends on 18, 19, 20. Refs: [spec](../../classes-and-students.md) §5.5, §6.
