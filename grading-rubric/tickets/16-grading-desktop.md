# 16 · Grade a student — desktop

**Goal:** grade with the whole rubric visible.

## Scope
- Grid: rows = leaf criteria under main-criterion header rows (subtotal "Grade 2 · 90.0 %" or "2 of 3 graded"), columns = levels (number, name, range). Cells show descriptor or the italic fallback. Click selects (clicking the selected cell does nothing).
- "× Clear" under each graded criterion (column header when axes are swapped). "Swap axes".
- Many levels: horizontal scroll, sticky first column.
- Header: title + class/rubric/scale, student dropdown with status, Previous / Next student, "Saved", result chip (always visible), Swap axes, Export (placeholder, not designed).
- Calculation table + result block below the grid.

## Done when
- Matches screens 6, 8 (and 38 dark); results equal `RubricCalculator` (04).

Refs: spec §5.6, §6, §7.3. Screens: `../screens/06-…`, `08-…`.
