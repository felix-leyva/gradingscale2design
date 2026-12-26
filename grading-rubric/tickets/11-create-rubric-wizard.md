# 11 · Create rubric wizard

**Goal:** create a rubric in 5 steps: Basics → Criteria → Levels → Descriptors → Review.

## Scope
- Phone: full-screen steps, progress bar, header (× Cancel, "Step 2 of 5 · Criteria"), bottom Back / Next ("Save rubric" on the last step).
- Desktop: left step navigation, content, right preview panel with the pie (hidden on Descriptors), "Save as draft" in the header.
- Steps: 1 name, subject (optional), grading scale (phone sheet / desktop dropdown) · 2 criteria tree (07) · 3 levels (12) · 4 descriptors (10) · 5 review: summary, "n descriptors are still empty" + **Fill in** (jumps to and focuses the first empty field), pie (09).
- Nothing blocks except invalid custom levels on step 3. Blank name = marked only.
- × → "Leave without saving?": Save as draft / Keep editing / Discard (phone sheet, desktop dialog). Save → snackbar "Rubric saved…".

## Done when
- A rubric created on phone and on desktop is stored (05) and opens in the editor (13).

Refs: spec §7.1. Screens: `../screens/11-…` to `21-…`.
