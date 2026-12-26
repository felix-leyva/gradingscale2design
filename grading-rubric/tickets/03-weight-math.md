# 03 · Weight math

**Goal:** pure functions that keep sibling weights at exactly 100 %.

## Scope
`WeightMath` (commonMain, no dependencies), integers only:
- `scaledTo(weights, target)` — proportional, largest-remainder rounding; all zeros → split evenly.
- `fill(weights)` — after deleting: scale back to 100.
- `makeRoom(weights)` — after adding: new item gets `round(100 / (n + 1))`, others scaled to the rest.
- `rebalance(weights, locks, index, value)` — clamp to `0 … 100 − Σ locked others`, share the difference proportionally among unlocked others; locked never change.
- `splitEvenly(weights, locks)`.
- `maxFor(weights, locks, index)` and `canChange(locks, index)` (false when all others are locked).

## Done when
- Property tests: after every operation the sum is 100, all values ≥ 0, locked values unchanged.
- Example tests from the design (e.g. 25/50/25 with Accents locked, Conjugation → 60 gives 25/60/15).

Refs: spec §5.2. Reference JS: `../canvas/RubricTree.dc.html` (`scaledTo`, `fill`, `makeRoom`, `rebalance`).
