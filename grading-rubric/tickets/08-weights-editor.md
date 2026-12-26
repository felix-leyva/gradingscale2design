# 08 · Weights editor (sheet / dialog)

**Goal:** edit all sibling weights at once, error-proof.

## Scope
- Phone: bottom sheet. Desktop: dialog. Title "Weights of the main criteria" / "Weights inside Grammar".
- Donut (criterion colours from 06) with draggable handles between unlocked neighbours; centre = focused criterion + %.
- Per criterion: colour swatch, name, slider, number field, lock toggle. "Split evenly", Cancel, Apply (changes only on Apply).
- All via `WeightMath` (03).
- Number field: whole numbers only; invalid → red + reason at once ("Max. 75 % · 25 % is locked", "Only whole numbers from 0 to 75"); after 1.5 s or on blur/Enter: valid → apply, invalid → revert to previous value and show "Back to 50 %. …".
- Only one unlocked weight → its field + slider disabled, note "Only unlocked weight. Unlock another one to change it."
- Optional `inUseWarning` text shown above the buttons (used by 13).

## Done when
- Matches screens 14, 28, 9, 41, 42; every interaction keeps 100 %; debounce/revert covered by UI-model tests.

Refs: spec §5.2, §9.1. Screens: `../screens/09-…`, `14-…`, `28-…`, `41-…`, `42-…`.
