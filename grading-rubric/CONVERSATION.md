# Design conversation — "Grading Rubric – Phone & Desktop"

Source: Claude Design canvas https://claude.ai/artifact/RkkPWwnruJ4iLHyBHH5K1E
Imported 2026-12-03 from the canvas's 20 comment threads (all resolved). Chronological.
Each entry: what was asked → what was decided/built. Board names refer to the `.dc.html` files in this folder.

---

## 2026-11-24

### Phone · Grade a student — weights must visibly add up (`PhoneGrading`)
- **Ask:** "30 + 40 is not 100%". Then: Vocabulary, Grammar and Execution should be *cards*, with sub-grades as cards inside; Execution is a higher level.
- **Decision:** outer card per top-level criterion (Vocabulary 30%, Grammar 40%, Execution 30%); sub-criteria are white cards inside, each with its own grade badge. A criterion without sub-criteria shows its weight next to its name.

### Category subtotal format (`PhoneGrading`, desktop grid)
- **Ask:** "92.0% · grade 1" confusing — grade first, then percentage. Unfinished category shouldn't look like a result.
- **Decision:** finished category reads **"Grade 1 · 92.0%"** (teal). Header shows nothing until all its criteria are graded. Progress visible via "–" badges and "x of 6 graded" in the footer. Calculation sheet lists unfinished categories in grey ("1 of 3 graded"). Same on desktop.

### Exact percentage input (`PhoneLevel`)
- **Ask:** allow typing a percentage instead of choosing a grade.
- **Decision:** below the levels: "Or enter an exact percentage" field + "Set". Live hint "= grade 3 · Satisfactory", dashed outline on matching level, accepts comma decimals. Exact value is used in the calculation instead of the range midpoint; shown on the card ("… · 72.5%"). Tapping a level clears it. Desktop grid could get a "%" field per row (not done).

### Housekeeping
- Removed stray pasted text ("pvpumpingsystem…", later "Y el otro") — canvas pastes clipboard onto selected board.
- Phone "Edit rubric" first removed (flow defined elsewhere), later reintroduced (see below).

### Desktop · Grade a student — many levels (`Main`, `DesktopManyLevels`)
- **Ask:** grid should scroll left/right when there are many levels.
- **Decision:** horizontal scroll with **frozen criterion column**, sticky category names, subtotal pinned right. >7 levels shows "16 levels · scroll sideways". Ideas noted: "Swap axes" (levels as rows); real fix is custom levels in the wizard (0–15 points → 4 columns).

### Desktop · Edit rubric — tree editing (`DesktopEditor`)
- Every main criterion ends with "Add sub-criterion to …" (incl. Execution → becomes a category, first sub starts at 100%).
- Delete icon on every main and sub-criterion (deleting main removes its subs).
- Names are editable inline; bottom button "Add main criterion".
- **Drag handle** (six-dot grip) on every row: reorder mains (with their subs) and subs; drop a sub on another category to move it. Keyboard: focus grip + arrows. On phone: long-press drag.
- **Expand/collapse chevron** on mains with subs; collapsed shows "3 sub-criteria" (red if weights off). "Expand all / Collapse all" in the header.

### Desktop · Grade a student — sticky top bar (`Main`)
- **Ask:** student row + Previous/Next + "Saved automatically" next to the exam name, always visible.
- **Decision:** single sticky top bar: exam name → student dropdown → Previous/Next → "Saved automatically"; Swap axes and Export far right; wraps on narrow windows.

### Weights editing — avoiding ≠100% (`DesktopEditor`, `DesktopWeights`) ★ key decision
- **Ask:** typed percentages are error-prone; research how others solve it; maybe a circular dialog.
- **Research:** Google Classroom (strict, must sum 100), Moodle natural weighting (auto-balance others proportionally), Trading 212 pies (sliders + reset to 100).
- **Decision (approved: "amazing and just how I want it"):**
  - Weight fields become buttons ("30%" + small pie icon) opening a **Weights dialog** for that level (main criteria, or subs of one category).
  - Left: **donut** with draggable handles between neighbours; centre shows selected criterion and %.
  - Right: per criterion a slider, exact number field, and **lock**. Changing one value redistributes the difference among unlocked others → total is always exactly 100%. Locked never moves; max = what's left.
  - "Split evenly" (respects locks), Cancel, Apply, Escape closes.
  - Adding a criterion takes a fair share, others shrink proportionally; deleting/moving rescales to 100%. No red "adds up to" warnings anymore.
  - Phone: same dialog as a bottom sheet (donut on top, rows below).

### Phone · Edit rubric — one screen like desktop's left side (`PhoneEditor`, `RubricTree`)
- **Decision:** name → grading scale (sheet) → criteria tree (grip, chevron, name, weight button, delete), "Add sub-criterion", "Add main criterion", "Total 100%". Weight tap opens the weights sheet.
- The tree became a **shared component** (`RubricTree`) used by the editor and the wizard. Wizard flow became **Basics → Criteria → Levels → Descriptors → Review**.

### Remove single-level variants
- **Ask:** drop "Simple rubric · no sub-criteria" and single-level wizard; everything uses the one tree.
- **Decision:** removed; a rubric without subs is simply one where you add none. Basics step lost the "Structure" choice. Review says "3 main criteria · 6 criteria to grade".

### Wizard step 4 Descriptors as a grid (`WizardDesktopDesc`)
- **Ask:** after Levels, show descriptors as a table; click a cell to edit.
- **Decision:** grid, one row per criterion (grouped by main), one column per level (badge, name, range). Fixed criterion column, horizontal scroll. Desktop: inline editable like a spreadsheet. (Phone grid later replaced by a list — see 11-25.)

## 2026-11-25

### Preview as a two-ring pie (`WizardDesktopMulti`, `WizardMulti2Pie`, `WizardMulti5`)
- **Ask:** pie with sub-separations, clear colours, two levels. Then: also on phone.
- **Decision:** inner ring = main criteria (Vocabulary blue, Grammar orange, Execution green); outer ring = sub-criteria in lighter shades of parent; criterion without subs fills both rings. Centre "Final grade · 100%", hover/tap shows "Conjugation · 20% of the final grade". Legend with exact numbers ("Range · 60% of Vocabulary · 18%"). Live updates.
- Desktop: side panel on Basics, Criteria, Review. Phone: "See the share of the final grade" button (amber, pie icon) at the end of step 2 opens a sheet; also inline at top of step 5 Review. Tap to highlight (no hover on phone).

### Empty descriptors are fine (`WizardDesktopDesc`, `PhoneLevelFallback`)
- **Rule:** teachers don't need to write every descriptor. Empty cell → grading shows the **grade scale's own name** in italics with "from the grade scale" (e.g. "Insufficient", "4 points"). Documented as a canvas note.

### Descriptor editing: table on desktop, list on phone ★ key decision
- **Ask:** designs were mixing descriptor editing; mobile needs a list, desktop a table with an edit mode.
- **Decision:**
  - Desktop · Edit rubric: right side is the descriptor table, **read-only by default** (empty cells show scale name). "Edit descriptors" (pencil, top right) toggles edit mode → "Done editing"; active row highlighted in table and tree. Wizard step 4 desktop: same table, always editable.
  - Phone: list grouped by main criterion; each row: share, "4 of 6 written", progress bar per grade, pencil. Tap → "Level descriptors" sheet (one field per grade, Done; wizard adds "Next criterion").
- Follow-up: per-row pencils dropped on phone; instead **one "Edit descriptors" button below the tree**. Lists every graded criterion (incl. mains without subs like Execution); categories with subs are headings only. In Edit rubric · phone it switches the card to the list in place ("Back to criteria and weights").
- Follow-up: **removed "Edit descriptors" from wizard step 2** — descriptors only after levels are defined (step 4). Edit rubric · phone keeps it.

### Distinct criterion colours (`PhoneEditorWeights`, `DesktopWeights`)
- **Ask:** colours shouldn't come from the theme; must be very different so teachers identify them fast.
- **Decision:** fixed order **blue, orange, green, yellow, pink, dark green, violet, red**, colour-blind safe; used for donut slice, square by the name, and slider. Mains match the two-ring pie. Inside a category, subs also get distinct colours. Open question: outer pie ring still uses lighter parent shades (grouping) vs. distinct colours. Tree rows stay theme-coloured.

### Grading cards: main vs tappable (`PhoneGrading`)
- **Ask:** card background too similar; must be clear it's tappable and that Execution is a main category.
- **Decision:** one rule across the screen: **grey card = main criterion, white card = tappable to grade**. Execution is a grey main card ("Execution 30%", "Graded directly") with one white tappable card inside ("Choose a grade" in teal → descriptor + "Grade 1 · Very good"). Every white card has a chevron (›) next to the grade badge.

---

## Canvas notes (from `canvas.json`)

- **Dark mode:** every colour is a Material 3 role (`--c-primary`, `--c-surface`, `--c-card`…) with light/dark values → maps 1:1 to `MaterialTheme.colorScheme`. Tappable cards lighter than surrounding card in dark. Criterion hues stepped for dark surface. Selected = teal container, amber = current/attention, red = errors.
- **Error states:**
  - Weights: invalid value turns field red with reason; after 1.5 s or on blur reverts to previous value, reason stays. Max respects locks ("Max. 75 % · 25 % is locked"). Only unlocked weight can't change ("Unlock another one to change it.").
  - Rubric in use: banner ("in use, 2 evaluations · 34 students"); weights dialog warns that final grades are recalculated; deleting a criterion with grades asks first (new criteria delete at once with Undo); scale locked while levels come from it — way out: duplicate the rubric.
  - Missing things (e.g. name): only marked (red outline, "Name missing"), never block Next or Save.
