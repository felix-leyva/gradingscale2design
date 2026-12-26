# 06 · Colour roles, criterion palette, dark mode

**Goal:** the colours the rubric screens need, light and dark.

## Scope
- Use `MaterialTheme.colorScheme` roles everywhere (no hex in feature code). Check the existing `core:ui` theme covers the roles in spec §10.1; add what's missing as a small `RubricColors` extension (e.g. `warning`, raised card colour) with light/dark values.
- Criterion palette: 8 colours, light + dark steps (spec §10.2), assigned by position among siblings.
- Sub-criterion tint: mix parent colour toward white (light) / `#E2E3D8` (dark), 12 → 62 %.
- Level ramp for custom levels, light + dark (spec §10.3).
- Rule to respect in all UI tickets: tappable cards are lighter than their container in both modes.

## Done when
- A preview showing the palette, tints and ramp in light and dark.

Refs: spec §10. Screens: `../screens/32-…` to `40-…` (dark).
