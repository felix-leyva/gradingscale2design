# 21 · Add students (sheet / dialog)

**Goal:** add many students at once, without ever storing someone twice.

## Scope
- Phone bottom sheet, desktop dialog; segmented “Type or paste” / “Other classes”.
- **Type or paste:** multi-line field (one name per line), live preview from `StudentNameMatcher` with badges New / Existing / Skipped, “Different person?” / “Same person” per row, summary line, “Add N students” (disabled at 0). Desktop: field and preview side by side.
- **Other classes:** search, class filter (phone chips, desktop list with counts; archived last), students already in the class hidden with a note, “Select all from 9a (n)”, checkboxes, “Add N students”.
- After adding: close, snackbar “N students added to 9b.” with Undo.

## Done when
- Matches screens 54, 55, 62, 63, 68; UI-model tests for the preview and the selection.

Depends on 19, 20. Refs: [spec](../../classes-and-students.md) §5.3.
