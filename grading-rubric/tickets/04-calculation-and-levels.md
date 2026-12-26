# 04 · Calculation and level rules

**Goal:** pure logic for results, levels and descriptors.

## Scope
`RubricCalculator`:
- Leaf value = exact percentage, else the middle of the chosen level's range.
- Main criterion subtotal (only when all its subs are graded; else "n of m graded").
- Final percentage over graded leaves with effective weights; `isFinal` when all leaves are graded; grade via `GradeScale.gradeByPercentage`.
- Effective weight = main × sub / 100.

`Levels`:
- Levels for a rubric: one per grade (from the `GradeScale`, best first) or custom levels; range of each level.
- Custom level validation (start below the level above, above the level below, ≤ 100, last = 0, ≥ 2 levels) and "splits grade X" detection.
- Presets: 3, 4 (default), 5 levels.

`DescriptorMapper`: copy descriptors to another scale by level midpoint (1–6 → 0–15 points).

Descriptor fallback: blank descriptor → level/grade name + flag `isFallback`.

## Done when
- Unit test with the worked example of spec §6 (Lena Hoffmann → 84.0 % → grade 2).
- Tests for provisional vs final, custom level validation, descriptor mapping.
- Decide and document the range/midpoint rule for continuous scales (spec §6 note).

Refs: spec §5.4, §5.5, §6.
