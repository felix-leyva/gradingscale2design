# 17 · Large text, small screens, accessibility pass

**Goal:** every rubric screen works for everyone.

## Scope
- Check all rubric screens at 320 dp and 360 dp width and font scale 130 % / 200 %:
  - no fixed heights on anything with text (`heightIn(min = …)`), rows wrap (`FlowRow`), sheets max. screen − 24 dp and scroll, nothing cut off or overlapping;
  - descriptor fields multi-line; names wrap at words.
- Semantics: weight buttons ("Weight of Grammar: 40 %. Adjust weights"), grade cards state, pie text alternative, `isError` + error text on invalid fields, live regions for snackbars / result / "Back to 50 %".
- Keyboard on desktop: Tab through descriptor cells, ↑/↓ reorder, Enter commits a weight, Esc closes dialogs.
- Dark mode check of every screen.

## Done when
- Screenshot tests or manual check list for each screen at the sizes above; issues fixed.

Refs: spec §11.
