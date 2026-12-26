# 15 · Grade a student — phone

**Goal:** grade one student at a time in the classroom.

## Scope
- Header: student name (tap → student sheet with status/grade per student), previous/next.
- Grey card per main criterion (name, weight, subtotal when complete); white tappable card per leaf (name, chosen descriptor or share, grade badge, chevron). Main criterion without subs: "Graded directly" + one inner card ("Choose a grade").
- Level sheet: options (number, descriptor or italic fallback "From the grade scale", grade + range), current highlighted; "Or enter an exact percentage" (accepts `72,5` / `72.5`, preview "= grade 3 · Satisfactory", Set); checkbox "Go to the next criterion after choosing" (default on, remembered); "Clear grade".
- Every choice saves immediately (05).
- Bottom result bar: PROVISIONAL / FINAL RESULT, "3 of 6 graded · saved", %, grade → Calculation sheet (criterion, result, weight, points, final).

## Done when
- Matches screens 1–5 (and 32–33 dark); results equal `RubricCalculator` (04).

Refs: spec §5.6, §6, §7.3. Screens: `../screens/01-…` to `05-…`.
