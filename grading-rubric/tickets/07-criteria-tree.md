# 07 · Criteria tree component

**Goal:** one `CriteriaTree` composable used by the wizard and the editor (phone + desktop layout).

## Scope
- Main rows (grey) and sub rows (white, indented): drag handle, expand/collapse (main), name field, weight button ("30 %" + pie icon), delete.
- "Add sub-criterion" per main criterion ("Graded directly" when it has none); "Add main criterion" (phone: "Add criterion"); footer "✓ Total 100 %" + pie button (phone).
- Reorder by drag and keyboard (↑/↓ on the handle); move subs between mains.
- Add/delete use `WeightMath` (03). Delete → snackbar with **Undo**. If a `confirmDelete` callback says the criterion has grades, ask first (dialog/sheet is ticket 13).
- Blank name → red outline + placeholder "Name missing" (not blocking).
- Narrow/large text: name keeps a min. width, weight + delete wrap below (FlowRow).
- Tapping a weight opens the weights editor (08) for that level.

## Done when
- Matches screens 13, 27, 31; add, rename, reorder, delete + undo work; weights stay at 100 %.

Refs: spec §5.1, §7.4, §11. Screens: `../screens/13-…`, `27-…`, `31-…`, `46-…`.
