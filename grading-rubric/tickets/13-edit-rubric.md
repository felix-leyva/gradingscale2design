# 13 · Edit rubric screen + rubric in use

**Goal:** edit an existing rubric safely.

## Scope
- Phone: one screen — name, grading scale field (sheet), criteria tree (07), "Edit descriptors" button switching to the descriptor list (10), pie button. Footer: Duplicate, Use for evaluation. Changes save immediately ("Saved").
- Desktop: left = name, scale dropdown, tree; right = descriptor table (10). Header: Duplicate, Use for an evaluation.
- Scale change (not in use): allowed; descriptors copied (04) + snackbar with Undo.
- **In use** (05 `GetRubricUsageUseCase`):
  - Banner "In use: 2 evaluations · 34 students graded …".
  - Weights editor shows the recalculation warning (08 `inUseWarning`).
  - Deleting a criterion with grades → confirmation "Delete “Grammar”? … Their final grades are recalculated." Cancel (primary) / Delete and recalculate (red). Phone sheet, desktop dialog. Undo still offered after.
  - Scale field locked when levels are one per grade: lock icon + "Locked: the levels come from this scale … duplicate the rubric."

## Done when
- Matches screens 7, 9, 10, 27–30 and 43–49.

Refs: spec §7.2, §9.2. Screens: `../screens/07-…`, `27-…` to `30-…`, `43-…` to `49-…`.
