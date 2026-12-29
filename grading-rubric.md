# Grading rubric (Bewertungsraster) — feature specification

> **For agents and future sessions.** This document is the single source of truth for the *grading rubric* feature of GradingScale2. It describes what to build, the rules behind it, and where every decision is shown in the design. Read it fully before changing code or the design.
>
> - **Design export:** `grading-rubric/screens/` (one PNG per board) and `grading-rubric/canvas/` (the design source; see [§14](#14-how-to-read-the-design-source)).
> - **Live design (owner only):** https://claude.ai/artifact/RkkPWwnruJ4iLHyBHH5K1E (Claude Design canvas, version 129, 25 Nov 2026).
> - **Status:** UX and visual design done and walked through on phone and desktop. Not implemented yet. Open points are listed in [§13](#13-open-questions-and-not-yet-designed).
> - **Language of the UI copy in the design:** English placeholders. The app is localised as usual; the copy is the intended meaning, not final strings.

---

## Contents

1. [Goal](#1-goal)
2. [Glossary](#2-glossary)
3. [Scope](#3-scope)
4. [Domain model](#4-domain-model)
5. [Business rules](#5-business-rules)
6. [Calculation](#6-calculation)
7. [Screens and flows](#7-screens-and-flows)
8. [Platform conventions (phone vs desktop)](#8-platform-conventions-phone-vs-desktop)
9. [Error states and confirmations](#9-error-states-and-confirmations)
10. [Visual system, colours and dark mode](#10-visual-system-colours-and-dark-mode)
11. [Accessibility, large text and small screens](#11-accessibility-large-text-and-small-screens)
12. [Implementation notes for this codebase](#12-implementation-notes-for-this-codebase)
13. [Open questions and not yet designed](#13-open-questions-and-not-yet-designed)
14. [How to read the design source](#14-how-to-read-the-design-source)
15. [Board index](#15-board-index)

---

## 1. Goal

Teachers grade oral exams, presentations and projects with a **rubric**: a list of weighted criteria, each with a short description of what every grade looks like. Today they do this on paper or in spreadsheets and calculate the weighted result by hand.

The feature lets a teacher:

1. **Create a rubric** once: criteria (optionally split into sub-criteria), weights that always add up to 100 %, the grading scale it uses, and optional level descriptors ("what does a 2 look like for *Conjugation*?").
2. **Grade students** with it on a **phone** (in the classroom, one student at a time) or a **desktop** (at home, the whole rubric as a grid). Every tap/click saves immediately and the weighted final grade is calculated live.
3. **Edit** the rubric later, safely, even when it already has grades.

The origin is a real use case: language teachers evaluating spoken exams by *Vocabulary*, *Grammar* and *Execution*, with sub-criteria such as *Accents*, *Conjugation* and *Sentence structure*. The design uses exactly this example throughout.

Design principles that came out of the design reviews (keep them):

- **Error-proof weights.** Weights can never add up to anything but 100 %. There is no "your weights add up to 97 %" error because it cannot happen.
- **Low friction.** Validate as little as possible. Missing things are *marked*, never blocking.
- **Consistent everywhere.** The same component and the same behaviour in the wizard, the editor and on both platforms. Phone and desktop differ only where the form factor requires it (§8).
- **Teachers recognise criteria by colour fast.** Every criterion gets a clearly different colour in weight views (not shades of the theme colour).

## 2. Glossary

| Term | Meaning |
|---|---|
| **Rubric** | A named, reusable set of criteria + weights + levels + descriptors, bound to one grading scale. German: *Bewertungsraster*. |
| **Main criterion** | Top-level criterion, e.g. *Grammar 40 %*. |
| **Sub-criterion** | Child of a main criterion, e.g. *Conjugation 50 % (of Grammar)*. Max. **two levels** (main → sub). |
| **Leaf criterion** | A criterion that gets graded: every sub-criterion, and every main criterion **without** sub-criteria ("graded directly"). |
| **Weight** | Integer percentage of a criterion *relative to its siblings*. Siblings always sum to 100. |
| **Effective weight / share of the final grade** | `main.weight × sub.weight / 100` (e.g. Grammar 40 % × Conjugation 50 % = 20 % of the final grade). Shown everywhere a teacher needs to understand impact. |
| **Grading scale** | An existing `GradeScale` of the app (e.g. *German grades 1–6*, *Points 0–15*). Each `Grade` has a name and a lower-bound percentage. |
| **Level** | A column the teacher can pick for a criterion. Either **one per grade** (levels = the scale's grades, *linked to the scale*) or **custom levels** (e.g. 4 levels *Excellent / Good / Basic / Not yet* over a 16-grade scale). |
| **Descriptor** | Optional text per *leaf criterion × level*. Empty descriptors fall back to the grade/level name (shown in italics with "from the grade scale"). |
| **Evaluation** | One use of a rubric for a class/group, e.g. *Spanish oral exam · 9b*. Holds the students and their grades. |
| **Grade a student** | Picking one level (or an exact percentage) per leaf criterion for one student in an evaluation. |
| **In use** | A rubric that already has grades in at least one evaluation. Changes then affect existing grades (§9.2). |

## 3. Scope

**In scope (designed):**

- Create rubric wizard (5 steps), phone and desktop.
- Edit rubric, phone and desktop.
- Weights dialog / sheet with donut, sliders, number fields and locks.
- Share of the final grade (two-ring pie) as preview/sheet/dialog.
- Levels: one per grade, or custom levels with a grade preview.
- Level descriptors: list + per-criterion sheet on phone, table on desktop.
- Grade a student: phone cards + level sheet; desktop grid with swap axes; calculation; student switching.
- Undo, confirmations, error states, empty states.
- Dark mode, large-text and narrow-screen behaviour.

**Designed separately:** classes and students (reusable classes, students stored once, “Use for evaluation” picks a class) → [`classes-and-students.md`](classes-and-students.md).

**Out of scope here:** export of results (designed later: [`sync/ux.md`, "Export"](sync/ux.md)); printable reports (PDF) are not designed. **Not designed yet (see §13):** absent/excused students, system errors (save/sync/export failures), custom-level validation messages, custom levels in the editor.

## 4. Domain model

A proposal that fits the existing `entities` module (`de.felixlf.gradingscale2.entities.models`). Names are suggestions; the rules in §5–§6 are binding.

```kotlin
// Reuses the existing GradeScale / Grade (Grade.percentage = lower bound, 0.0..1.0).

@Serializable
data class Rubric(
    val id: String,
    val name: String,                 // may be blank: marked "Name missing", never blocks saving
    val subject: String? = null,      // optional, shown in summaries
    val gradeScaleId: String,         // the GradeScale the levels come from
    val levelMode: LevelMode,
    val criteria: PersistentList<Criterion>,   // main criteria, ordered
    val isDraft: Boolean = false,     // "Save as draft" from the wizard
)

@Serializable
data class Criterion(
    val id: String,
    val name: String,                 // may be blank → marked, not blocking
    val weight: Int,                  // 0..100, siblings sum to exactly 100
    val subCriteria: PersistentList<Criterion> = persistentListOf(), // depth ≤ 1 below main
)

@Serializable
sealed interface LevelMode {
    /** Levels are the scale's grades, best first. Linked to the scale (§5.4). */
    @Serializable data object OnePerGrade : LevelMode
    /** Own levels, best first; each starts at a percentage. The last one always starts at 0 %. */
    @Serializable data class Custom(val levels: PersistentList<CustomLevel>) : LevelMode
}

@Serializable
data class CustomLevel(val id: String, val name: String, val startPercent: Int)

@Serializable
data class Descriptor(
    val rubricId: String,
    val criterionId: String,          // leaf criterion
    val levelKey: String,             // grade uuid (OnePerGrade) or CustomLevel.id
    val text: String,                 // blank = not written (falls back to the level name)
)

@Serializable
data class Evaluation(
    val id: String,
    val rubricId: String,
    val name: String,                 // e.g. "Spanish oral exam"
    val groupName: String,            // e.g. "9b"
    val studentIds: PersistentList<String>,
)

@Serializable
data class CriterionGrade(
    val evaluationId: String,
    val studentId: String,
    val criterionId: String,          // leaf criterion
    val levelKey: String,             // chosen level
    val exactPercent: Double? = null, // optional exact value (phone sheet), 0.0..1.0
)
```

Notes:

- **Store choices, compute results.** Persist `CriterionGrade` rows only. Category subtotals, the final percentage and the final grade are always computed (§6), so weight changes recalculate automatically.
- **Deleting a criterion** deletes its `Descriptor` and `CriterionGrade` rows (after the confirmation in §9.2).
- **Ids of new criteria** must be distinguishable from criteria that already have grades (the design uses this to decide whether a delete needs confirmation). In code simply check for existing `CriterionGrade` rows.

## 5. Business rules

### 5.1 Structure

- A rubric has ≥ 1 main criterion. Max. depth: main → sub.
- A main criterion with no sub-criteria is **graded directly** (label "Graded directly").
- A rubric with no sub-criteria at all is just a tree where every main criterion is graded directly. There is **no separate "single-level" flow or wizard**.
- Criteria can be reordered by drag (handle) or with the keyboard (handle focused + ↑/↓). Sub-criteria can move between main criteria by drag.
- Add: "Add main criterion" (phone: "Add criterion") at the bottom; "Add sub-criterion" under each main criterion. New items get a default name ("New criterion", "New sub-criterion").

### 5.2 Weights — always exactly 100 %

All weights are **integers**. Siblings (the main criteria; the subs of one main criterion) **always** sum to 100. The UI never shows an "adds up to 97 %" state. Algorithms (reference implementation: `RubricTree.dc.html`, methods `scaledTo`, `fill`, `makeRoom`, `rebalance`):

- **`scaledTo(weights, target)`** — proportional scaling with the *largest-remainder method*: `raw = w × target / Σw`, floor everything, give the remaining units to the largest fractional parts. If all weights are 0, split `target` evenly (first ones get the extra units).
- **Add a criterion (`makeRoom`)** — the new one gets `round(100 / (n + 1))`; the existing ones are scaled to the rest. First child: 100.
- **Delete a criterion (`fill`)** — the remaining siblings are scaled back to 100 proportionally.
- **Change one weight (`rebalance`)** — the changed value is clamped to `0 … (100 − Σ locked others)`; the difference is shared **proportionally among the unlocked others** (via `scaledTo`). Locked weights never change.
- **Locks** — any weight can be locked (lock button per row). If **all other** weights are locked, the remaining one cannot change (its slider and field are disabled and it says why, §9.1).
- **Split evenly** — distributes `100 − Σ locked` evenly over the unlocked ones (largest remainder).
- **Where weights are changed:** only in the **weights dialog/sheet**, opened by tapping/clicking any weight button in the tree. It edits all siblings of one level at once ("Weights of the main criteria", "Weights inside Grammar"). Changes are applied with **Apply**; **Cancel** discards them.
- Weights dialog controls (all stay in sync): donut with draggable handles between adjacent unlocked segments; one slider per criterion (accent colour = criterion colour); a number field per criterion; lock toggle; "Split evenly". The donut centre shows the focused criterion's name and percentage.
- **Number field** (§9.1): accepts whole numbers only; invalid input shows the reason immediately and reverts after a 1.5 s debounce or on blur.

### 5.3 Effective weight and the two-ring pie

- Effective weight = `main.weight × sub.weight / 100`, shown with one decimal if needed (e.g. 33.3 %).
- **Share of the final grade** is visualised as a two-ring pie: inner ring = main criteria, outer ring = their sub-criteria (lighter tints of the parent's colour), plus a legend with names, notes ("2 sub-criteria", "graded directly", "60 % of Vocabulary") and percentages. Tapping/clicking a slice or a legend row highlights it (others fade to 22 % opacity) and shows it in the centre.
- Where: **phone** — a pie button next to "Total 100 %" at the bottom of the criteria list opens it as a bottom sheet (wizard step 2 and Edit rubric). Also inline on the wizard's Review step. **Desktop** — always visible as the preview panel next to the wizard; in Edit rubric the same pie button opens it as a dialog.

### 5.4 Levels and grading scale

- **One per grade** (default when the scale has ≤ 7 grades): levels = the scale's grades, best first; ranges come from the scale. This mode is *linked to the scale*.
- **Custom levels** (default when the scale has > 7 grades, e.g. *Points 0–15*): the teacher defines ≥ 2 levels, best first, each with a name and a start percentage. The last level always starts at 0 %. Level *i* covers `startᵢ … startᵢ₋₁ − 1` (the first goes up to 100 %).
  - Validation (inline, only on the start field): must start below the level above it, above the level below it, ≤ 100 %. Shown as a red field + note under the level.
  - The preview under each level lists the grades it fully covers ("80–100 % · 12–15 points") and **warns** (amber) when a level *splits* a grade ("splits grade 3 (67–80 %)").
  - Suggested presets: 3 levels (*Very good / Sufficient / Not yet*), 4 (*Excellent / Good / Basic / Not yet*, default), 5 (*Excellent / Good / Satisfactory / Basic / Not yet*), grouping the scale's grades as evenly as possible. Option to start empty.
  - Levels have a colour ramp (§10.3): level 1 strongest.
- **Descriptors cannot be written before the levels are defined.** That's why the wizard has *Levels* (step 3) before *Descriptors* (step 4), and step 2 has no descriptor entry.

**Changing the grading scale of an existing rubric:**

- Rubric **not in use**: allowed. Descriptors written for the old scale are **copied** to the new scale's levels by percentage: for each new level, take its midpoint and use the descriptor of the old level whose range contains it (e.g. 1–6 → 0–15 points: 15 and 14 points get grade 1's text, 13 and 12 get grade 2's, …). The old texts are kept, so switching back restores them. A snackbar says so, with **Undo**.
- Rubric **in use** and levels are *one per grade* (linked to the scale): **not possible**. The scale field is locked (lock icon) with the explanation "Locked: the levels come from this scale and grades already use them. To use another scale, duplicate the rubric." (§9.2)
- Rubric in use with **custom levels** (not linked to the scale): proposed — allow with a warning. Not designed yet (§13).

### 5.5 Descriptors

- Optional. Teachers may write all, some or none.
- **Empty descriptor → fallback:** grading shows the level/grade name in *italics* with the small note "from the grade scale" (e.g. *Poor* / *from the grade scale*). Board: *Phone · Choose a level · empty descriptors use the scale*.
- Progress is shown per criterion ("4 of 6 written", amber while incomplete) and as small bars, one per level (filled = written).
- Editing UI: **phone** — a list of all leaf criteria (grouped by main criterion) → tap one → a bottom sheet with one multi-line field per level, "Next criterion" and "Done". **Desktop** — a table (rows = leaf criteria, columns = levels) with a *View / Edit* toggle ("Edit descriptors" / "Done editing"); in edit mode every cell is a text area; Tab moves to the next cell; the focused row is highlighted.
- The Review step lists what's still empty ("2 descriptors are still empty · Sentence structure: grade 5, grade 6") with **Fill in**, which jumps to and focuses the first empty field. Saving is still allowed.

### 5.6 Grading interactions

- Every selection **saves immediately** ("Saved" indicator). No save button.
- **Phone:**
  - Each main criterion is a grey card; inside it, each leaf criterion is a white tappable card with name, chosen descriptor (or share of grade), grade badge and chevron. A main criterion without subs shows "Graded directly" and one inner card ("Choose a grade" until graded).
  - Tapping a card opens the **level sheet**: one option per level (number, descriptor or fallback, grade name + range), the current choice highlighted.
  - **Exact percentage**: a field under the options ("Or enter an exact percentage"), accepts `72,5` or `72.5`, previews the resulting grade ("= grade 3 · Satisfactory"), **Set** applies it. The card then shows "· 72.5 %". Counts exactly instead of the middle of a grade (§6).
  - **"Go to the next criterion after choosing"** checkbox (default **on**): after choosing, the sheet moves to the next *ungraded* criterion; when all are graded it closes. Off: the sheet closes after each choice. Remember the setting per user.
  - **Clear grade** (red text button in the sheet) when the criterion has a grade.
  - Header: student name (tap → student sheet with the class list and each student's status/grade), previous/next student arrows.
  - Bottom result bar: *PROVISIONAL / FINAL RESULT*, "3 of 6 graded · saved", percentage, grade; tap → **Calculation** sheet.
- **Desktop:**
  - A grid: rows = leaf criteria (grouped under main-criterion header rows with their subtotal), columns = levels (number, name, range). Each cell shows the descriptor (or the italic fallback). Click a cell to select it. Clicking the selected cell again does **not** clear it.
  - **Clear** (× Clear, neutral) under each graded criterion's name; with swapped axes, in the column header.
  - **Swap axes**: levels as rows, criteria as columns.
  - Many levels (e.g. 16): the grid scrolls sideways; the criterion column stays in place (sticky, with a shadow).
  - Header: exam title + class/rubric/scale, student dropdown ("Student · 1 of 6") with status per student, **Previous / Next student**, "Saved", a **result chip** (always visible: "FINAL RESULT 87.7 % · 2" or "PROVISIONAL · 5 of 6 graded · 2"), Swap axes, Export.
  - Group rows show "Subtotal Grade 2 · 90.0 %" when complete, "2 of 3 graded" (grey) when partial.
  - Below the grid: the calculation table and the result block.

## 6. Calculation

Reference implementation: `Main.dc.html` (`compute`, `cats`) and `PhoneGrading.dc.html`.

1. **Value of a graded leaf criterion** = the exact percentage if one was entered, otherwise the **middle of the chosen level's range**. Range of a grade = from its lower bound up to just below the next better grade's lower bound (best grade: up to 100 %). Example German scale: 1 = 92–100 → 96 %, 2 = 81–91 → 86 %, 3 = 67–80 → 73.5 %, 4 = 50–66 → 58 %, 5 = 30–49 → 39.5 %, 6 = 0–29 → 14.5 %. Custom levels: the middle of the level's range.
2. **Main criterion with subs** = `Σ sub.weight × value / 100` — shown as a subtotal only when **all** its subs are graded (otherwise "n of m graded").
3. **Final percentage** = `Σ effectiveWeight × value / Σ effectiveWeight` over the **graded** leaf criteria. While not all leaves are graded the result is labelled **PROVISIONAL**; when all are graded, **FINAL RESULT**.
4. **Final grade** = `gradeScale.gradeByPercentage(round(finalPercentage))` (existing method; note `GradeScale` works with 0.0–1.0).
5. Display: one decimal for percentages ("87.7 %"), points in the calculation table = `value × weight` of each main criterion ("× 30 % = 27.0").

Worked example (design data, *Lena Hoffmann*): Range grade 1 (96) and Word choice grade 2 (86) → Vocabulary = 0.6·96 + 0.4·86 = **92.0 %**. Accents exact 88 %, Conjugation grade 4 (58), Sentence structure exact 72.5 % → Grammar = 0.25·88 + 0.5·58 + 0.25·72.5 = **69.1 %**. Execution grade 1 = 96. Final = 0.3·92 + 0.4·69.125 + 0.3·96 = **84.0 % → grade 2 (Good)**.

> Decide and document in code: whether ranges are integer-percent based (as in the design) or continuous `[lower, nextLower)`; the midpoint changes slightly. Keep one rule for both platforms.

## 7. Screens and flows

Board numbers refer to [§15](#15-board-index) and `grading-rubric/screens/NN-*.png`.

### 7.1 Create a rubric (wizard)

Five steps: **1 Basics → 2 Criteria → 3 Levels → 4 Descriptors → 5 Review.**

- **Phone** (boards 11–19, 22–25): full-screen flow with a 5-segment progress bar, header (× Cancel, "New rubric", "Step 2 of 5 · Criteria"), bottom bar Back / Next (last step: **Save rubric**).
- **Desktop** (boards 20, 21, 26): left step navigation (done steps with ✓, current highlighted amber), content in the middle, **live preview panel** on the right (two-ring pie and legend; hidden on the Descriptors step to give the table full width), "Save as draft" in the header, Back / "Next: Levels" at the bottom.

Steps:

1. **Basics** — rubric name (marked if empty, never blocking), subject (optional), grading scale (phone: bottom sheet with the scales; desktop: dropdown; also "Create a new scale…").
2. **Criteria** — the shared criteria tree (§7.4) with weights; no descriptor entry here (levels don't exist yet). Phone: pie button next to "Total 100 %" opens the share-of-grade sheet (board 15).
3. **Levels** — segmented choice *One per grade / Custom levels* (§5.4). Custom: level rows (badge, name, start %, delete), "Add level", a stacked bar previewing how levels cover 0–100 %, and per-level coverage notes. Phone: one per grade with 16 levels shows a scrolling list (board 22).
4. **Descriptors** — phone: list + per-criterion sheet (boards 17, 18); desktop: editable table (board 21). Helper: "Empty ones are fine: grading then shows the scale's name."
5. **Review** — summary card (name, subject · scale, "3 main criteria · 6 criteria to grade", levels), the empty-descriptor notice with **Fill in**, the two-ring pie (phone) / weights table with share of grade (desktop). **Save rubric** shows "Rubric saved. You can now use it for an evaluation."

Leaving: × asks **"Leave without saving?"** — *Save as draft* (primary), *Keep editing*, *Discard* (red). Phone: bottom sheet; desktop: dialog. "Save as draft" in the desktop header confirms with a snackbar.

### 7.2 Edit rubric

- **Phone** (boards 27–30): one screen — rubric name, grading scale (field → bottom sheet), the criteria tree, then the **Edit descriptors** button (tonal, full width) that switches the card to the descriptor list (header "DESCRIPTORS", button becomes "Back to criteria and weights"). Tap a criterion → descriptor sheet with "Next criterion" / "Done". Footer: Duplicate, Use for evaluation.
- **Desktop** (boards 7, 9, 10): left column = name, scale dropdown, criteria tree (own implementation with "Click a weight to adjust all weights on the same level at once."); right = descriptor table with *Edit descriptors / Done editing*. Header: Duplicate, Use for an evaluation.
- In use (§9.2): info banner on top, locked scale, warning in the weights dialog, delete confirmation (boards 43–49).

### 7.3 Grade a student

- **Phone** (boards 1–5): cards per main criterion; level sheet (2), student sheet (3), calculation sheet (4); empty descriptor fallback (5). Rules in §5.6.
- **Desktop** (boards 6, 8): grid, swap axes, sticky result chip, 16 levels scrolling sideways. Rules in §5.6.

### 7.4 The criteria tree (shared component)

`RubricTree` (board 31) is used by the wizard (phone + desktop) and the phone editor; the desktop editor has a visually identical own implementation. Make it **one** Compose component with a phone/desktop layout.

- Card header: "CRITERIA", Expand all / Collapse all, help text ("Tap a weight to adjust all weights on the same level. They always add up to 100 %.").
- Main row (grey): drag handle, expand chevron, name field, weight button ("30 %" + small pie icon), delete. Sub rows (white, indented): handle, name, weight button, delete. Collapsed main rows show "3 sub-criteria".
- Per main criterion: "+ Add sub-criterion" row ("Graded directly" when it has none).
- Footer: "+ Add main criterion" (phone: "+ Add criterion"), "✓ Total 100 %", pie button (phone).
- Narrow screens / large text: the name field keeps a minimum width (phone 140 dp, desktop 160 dp); when there isn't room, the weight + delete group wraps to a second line, right-aligned (§11).
- Deleting shows a snackbar "“Grammar” deleted with 3 sub-criteria · **Undo**" (8 s). Criteria with grades ask first (§9.2).
- No per-row descriptor pencils (removed on purpose); descriptors are edited via the Edit descriptors button (phone) or the table (desktop).

## 8. Platform conventions (phone vs desktop)

| Concern | Phone | Desktop |
|---|---|---|
| Choosing from options (scale, student, level, …) | **Bottom sheet** | **Dropdown** / menu |
| Weights | Bottom sheet (donut 200 dp, stacked rows) | Centered dialog (donut 240 dp, sliders inline) |
| Descriptors | List → per-criterion sheet | Table with View/Edit toggle |
| Share of the final grade | Pie button → sheet; inline on Review | Permanent preview panel (wizard), dialog (editor) |
| Confirmations (leave, delete) | Bottom sheet, stacked full-width buttons, primary on top | Dialog, buttons in a row, destructive on the left |
| Grading | Cards + level sheet, one criterion at a time | Grid, everything visible |
| Result | Sticky bottom bar → calculation sheet | Sticky header chip + calculation table |
| Snackbars | Above the bottom bar, full width (16 dp margins) | Bottom-left, max. 560 dp |

## 9. Error states and confirmations

Principle: **prevent errors by design; validate as little as possible; when something is missing, mark it but never block.**

### 9.1 Weights

| Situation | Behaviour | Boards |
|---|---|---|
| Number field: not a whole number | Field turns red (2 dp error outline) and says why at once: "Only whole numbers from 0 to 75". After **1.5 s without typing** or on blur/Enter it **reverts to the previous value**; under it stays "Back to 50 %. …" (neutral colour) until the next interaction. | 41, 48 |
| Number field: above the maximum | Max. respects locks: "Max. 75 % · 25 % is locked" (or "Max. 100 %"). Same revert rule. | 41, 48 |
| Valid value typed | Applied after the same debounce (or blur/Enter); the unlocked others rebalance. | — |
| Only one weight unlocked | Its field and slider are disabled; note: "Only unlocked weight. Unlock another one to change it." | 42 |
| Sum ≠ 100 | Cannot happen (§5.2). | — |

### 9.2 Rubric in use (already has grades)

| Situation | Behaviour | Boards |
|---|---|---|
| Opening the editor | Info banner on top: "In use: 2 evaluations · 34 students graded — Changing weights or deleting criteria recalculates their grades. You are asked before anything changes." | 43, 47 |
| Changing weights | The weights dialog/sheet shows an amber warning above the buttons: "In use: applying recalculates the final grades of 34 students in 2 evaluations." Apply then recalculates (computed results, §4). | 44, 48 |
| Deleting a criterion **with grades** | Confirmation first: "Delete “Grammar”? Its 3 sub-criteria and the grades already given for them are deleted for 34 students in 2 evaluations. Their final grades are recalculated." Buttons: **Cancel** (primary) / **Delete and recalculate** (red). Phone: bottom sheet; desktop: dialog. After deleting, the Undo snackbar still appears. | 45, 49 |
| Deleting a criterion **without grades** (e.g. just added) | Deleted at once, Undo snackbar. | — |
| Changing the grading scale while levels are one per grade | **Not possible.** Scale field disabled with lock icon + "Locked: the levels come from this scale and grades already use them. To use another scale, duplicate the rubric." | 43, 47 |

The numbers (evaluations, students) come from the actual data.

### 9.3 Missing information (marked only)

| Situation | Behaviour | Boards |
|---|---|---|
| Rubric name empty | Field with red outline + placeholder "Name missing" (error colour). Next/Save stay enabled. | 46, 47 |
| Criterion name empty | Same in the tree; in lists and the descriptor table the name shows as "Name missing" in the error colour. | 46, 47 |
| Descriptors empty | Not an error. Progress "4 of 6 written" (amber), Review notice with **Fill in**, fallback when grading (§5.5). | 5, 19 |
| Exact percentage invalid (grading) | Red field, "Enter a number from 0 to 100", Set disabled. | 2 |
| Custom level start invalid | Red field + note ("Must start below 80 %"); Next disabled on the Levels step while invalid (the only structural block). | layout: 24 |

### 9.4 Undo and leaving

- Undo snackbars (8–9 s): deleting criteria, changing the scale.
- Leaving the wizard: confirmation (§7.1). Edits in the editor save immediately ("Saved").

## 10. Visual system, colours and dark mode

Material 3. Every colour in the design is a **colour role** token with a light and a dark value; they map 1:1 to `MaterialTheme.colorScheme` (custom roles where M3 has none). The design adds dark mode by switching the token values only.

### 10.1 Colour roles

| Token | M3 role / use | Light | Dark |
|---|---|---|---|
| `--c-bg` | background / surface | `#F9FAEF` | `#121410` |
| `--c-surface-low` | surfaceContainerLow (sheets, group rows) | `#F3F4E9` | `#1A1C16` |
| `--c-surface` | surfaceContainer (main-criterion cards, banners) | `#EEEFE3` | `#1E201A` |
| `--c-surface-highest` | surfaceContainerHighest (disabled, empty markers) | `#E2E3D8` | `#3A3D35` |
| `--c-card` | raised card / text-field fill (tappable items) | `#FFFFFF` | `#33362E` |
| `--c-text` | onSurface | `#1A1C16` | `#E2E3D8` |
| `--c-text-2` | onSurfaceVariant | `#44483D` | `#C5C8BA` |
| `--c-outline` | outline | `#75796C` | `#8F9285` |
| `--c-outline-2` | outlineVariant (dividers) | `#C5C8BA` | `#44483D` |
| `--c-primary` | primary | `#006A60` | `#84D5C9` |
| `--c-on-primary` | onPrimary | `#FFFFFF` | `#003731` |
| `--c-primary-container` | primaryContainer (selected) | `#A9EFE8` | `#005048` |
| `--c-on-primary-container` | onPrimaryContainer | `#00201D` | `#A0F2E5` |
| `--c-inverse-primary` | inversePrimary (snackbar action) | `#A9EFE8` | `#006A60` |
| `--c-tertiary-container` | tertiaryContainer (amber: current, tonal buttons, warnings) | `#FFEBCD` | `#5C4300` |
| `--c-on-tertiary-container` | onTertiaryContainer | `#2C1A00` | `#FFDEAB` |
| `--c-error` | error | `#BA1A1A` | `#FFB4AB` |
| `--c-warning` | custom: warning text (incomplete, splits a grade) | `#7E5700` | `#F5BD48` |
| `--c-inverse-surface` | inverseSurface (snackbar) | `#2F312A` | `#E2E3D8` |
| `--c-inverse-on-surface` | inverseOnSurface | `#F1F1E6` | `#2F312A` |
| `--c-tint-to` | custom: target for sub-criterion tints | `#FFFFFF` | `#E2E3D8` |

Usage rules:

- **Tappable cards are lighter than the container around them in both modes** (light: white card on grey; dark: `#33362E` card on `#1E201A`). The grading screen relies on this: grey card = main criterion, white/raised card inside = tap to grade.
- **Selected** = primary container (teal); **current / attention / tonal buttons** = tertiary container (amber); **errors** = error. Same meaning in both modes.
- Snackbars use the inverse surface; their action (Undo) uses inverse primary.

### 10.2 Criterion colours (categorical palette)

Used for criterion identity in the weights donut/sliders/legend and the share-of-grade pie. Assigned **by position among siblings, in fixed order** (1 = blue, 2 = orange, 3 = aqua, 4 = yellow, 5 = magenta, 6 = green, 7 = violet, 8 = red), never by rank. Checked for colour-vision deficiencies and contrast; every coloured mark is always accompanied by the criterion name and number, so colour is never the only carrier. More than 8 siblings: repeat (not expected in practice).

| # | Hue | Light | Dark |
|---|---|---|---|
| 1 | blue | `#257DE0` | `#338CED` |
| 2 | orange | `#F47230` | `#E76624` |
| 3 | aqua | `#00B894` | `#00A888` |
| 4 | yellow | `#F2A600` | `#D28E05` |
| 5 | magenta | `#EE7FAC` | `#E24D8B` |
| 6 | green | `#008A17` | `#0AAC23` |
| 7 | violet | `#6A4CE2` | `#9887EF` |
| 8 | red | `#EC4647` | `#EB6263` |

Sub-criteria slices in the outer pie ring are tints of their main criterion's colour: `mix(parentColour, tintTarget, t)` with `t` from 12 % to 62 % across the siblings (single sub: 30 %); tint target is white (light) / `#E2E3D8` (dark).

### 10.3 Level ramp (custom levels)

Level badges and the level preview bar use a sequential teal ramp, level 1 strongest. In dark mode level 1 is the *brightest*.

| Level | Light fill / text | Dark fill / text |
|---|---|---|
| 1 | `#00504A` / `#FFFFFF` | `#A0F2E5` / `#00201D` |
| 2 | `#006A60` / `#FFFFFF` | `#84D5C9` / `#00201D` |
| 3 | `#3B9B8F` / `#00201D` | `#4FA89C` / `#00201D` |
| 4 | `#7CC7BC` / `#00201D` | `#2A7A70` / `#E0FFF9` |
| 5 | `#B9E6DF` / `#00201D` | `#1D554E` / `#C8F5EE` |
| 6 | `#DFF3EF` / `#00201D` | `#173A36` / `#A0F2E5` |

### 10.4 Type, shape, sizes

- Display numbers and page titles (grade digits, "Edit rubric", sheet percentages) use a serif face (Georgia in the design); everything else the system sans (Roboto). Body 14–16 sp, captions 12 sp.
- Shapes: bottom sheets and dialogs 28 dp corners; cards 12–16 dp; buttons fully rounded (pill); text fields 4 dp.
- Touch targets ≥ 44 dp (48 dp for primary actions). Snackbar height ≥ 48 dp.

## 11. Accessibility, large text and small screens

Checked at 360 dp and 320 dp width and at Android font scale 130 % and 200 % (Android 14 non-linear scaling: large text grows less than small text). Rules:

- **Never fixed heights for anything with text.** Buttons, fields and chips use minimum heights and grow (`Modifier.heightIn(min = …)`), with vertical padding so wrapped labels don't touch the edges.
- **Rows wrap instead of squeezing** (`FlowRow`): criteria rows (name keeps ≥ 140 dp, controls move below), custom level rows (name ≥ 110 dp), weights rows (name and controls), calculation rows (weight/points move under the name), the grading result bar, the exact-percentage row (hint on its own line).
- **Number widths scale with text** (use `sp`-based widths, e.g. ≈ 3.4 em for weight fields).
- **Bottom sheets** never exceed the screen: max. height = screen − 24 dp, scroll inside; items don't shrink.
- **Descriptor fields are multi-line** and grow with their content.
- Long names wrap at word boundaries; don't truncate student names in headers.
- Semantics: weight buttons announce "Weight of Grammar: 40 %. Adjust weights"; grade cards announce state ("grade 2" / "not graded yet"); the pie has a text alternative listing all shares; invalid fields set `isError` + error description; status texts are live regions (snackbars, result chip, "Back to 50 %").
- Keyboard (desktop): Tab through descriptor cells; drag handles reorder with ↑/↓; Enter commits a weight number; Esc closes dialogs.

## 12. Implementation notes for this codebase

Architecture (actual modules, see `settings.gradle.kts`): `core:domain` (models + DAO interfaces), `core:usecases:api`/`impl` (use cases, repositories), `core:presentation` (UI model base, **Molecule**), `core:ui` (theme, shared components), `feature:*:api`/`impl` (one module pair per feature, e.g. `feature:weightedcalculator`), `data:persistance:db` (SQLDelight) and `data:persistance:wasmjs-storage` (web), `composeApp` (navigation, DI). Implementation tickets: [`grading-rubric/tickets/`](grading-rubric/tickets/README.md).

Suggested pieces:

- **core:domain:** `Rubric`, `Criterion`, `LevelMode`, `CustomLevel`, `Descriptor`, `Evaluation`, `CriterionGrade` (§4) + `RubricDao`, `EvaluationDao`, `CriterionGradeDao`.
- **Pure logic (unit-tested):** `WeightMath` with `scaledTo`, `fill`, `makeRoom`, `rebalance`, `splitEvenly` (§5.2); `RubricCalculator` with leaf value, subtotals, final percentage/grade (§6); `DescriptorMapper` for scale changes (§5.4); `CustomLevelValidator`.
- **core:usecases:** `UpsertRubricUseCase`, `DeleteCriterionUseCase` (returns affected grade count for the confirmation), `GetRubricUsageUseCase` (evaluations + graded students → banner, warnings, scale lock), `SetCriterionGradeUseCase`, `ClearCriterionGradeUseCase`, `GetEvaluationResultUseCase`.
- **feature:rubric:impl UI models** (Molecule, like `*UIModelWithEvents`/`*UIState` in `feature:weightedcalculator`): `RubricWizardUIModel`, `RubricEditorUIModel` (holds the weights-dialog draft state: weights, locks, focused index, edit text, note; debounce of 1.5 s for the number field), `GradeStudentUIModel` (auto-advance setting, exact percentage draft).
- **data:persistance:db (SQLDelight) + wasmjs-storage:** tables `rubric`, `criterion` (parent_id nullable, position, weight), `custom_level`, `descriptor`, `evaluation`, `evaluation_student`, `criterion_grade`. Recalculation is free because results are computed.
- **feature:rubric:impl composables:** one `CriteriaTree` (phone/desktop layout), `WeightsEditor` (sheet/dialog), `SharePie`, `DescriptorTable` / `DescriptorList`, `GradeCards` / `GradeGrid`, result bar/chip; adaptive switch by window size class.
- Existing helpers to reuse: `GradeScale.gradeByPercentage`, `sortedGrades`, the export formatters (`ExamTableDataBuilder`, TSV/Markdown/HTML formatters) for a future results export.
- Tests worth writing first: weights always sum to 100 after every operation (property test), locks never change, revert-after-debounce, calculation example in §6, descriptor mapping 1–6 → 0–15.

## 13. Open questions and not yet designed

- **Custom levels in the editor** and changing the scale of an in-use rubric with custom levels (proposal: allow with a warning).
- **Custom level validation copy** beyond the inline field errors.
- **System errors:** save failure ("Not saved · Retry"), offline/sync conflicts (if sync is added), export failure, rubric that can't be loaded.
- **Absent / excused students** (a state, not a grade).
- ~~Evaluations and student groups~~ → designed in [`classes-and-students.md`](classes-and-students.md).
- **Reports:** Excel export of results is designed in [`sync/ux.md`, "Export"](sync/ux.md); a printable PDF or Word report is not.
- **Range/midpoint rule** for continuous scales (§6 note).
- **Decimal weights:** design uses integers only.
- **Pie outer ring:** kept as tints of the parent colour (the alternative — fully distinct colours — loses the grouping).

## 14. How to read the design source

`grading-rubric/canvas/` is the export of a Claude Design canvas:

- `canvas.json` — board list (`boards`: file → title, position, size), notes (`notes`, incl. the yellow "Error states · the rules" and teal "Dark mode" notes).
- `*.dc.html` — one file per board or component. Each file is HTML with a template (`{{holes}}`, `<sc-for list=… as=…>`, `<sc-if value=…>`, `<dc-import name="Component" prop-name="…">` for nesting) and a `<script type="text/x-dc">` with `class Component extends DCLogic { renderVals() { … } }`. The JS is plain and readable: it is the **reference implementation** of every rule in this document (weights, calculation, validation, scale mapping). The files need the Claude Design runtime to render; use the PNGs to see them.
- Components (props in brackets):
  - `RubricWizard` — create flow (`layout` Phone/Desktop, `step`, `scale`, `levels` Auto/One per grade/Custom, `customStart`, `sheet`).
  - `RubricTree` — criteria tree + weights sheet/dialog + pie + delete confirm (`layout`, `allowSubs`, `weightsDialog`, `inUse`, `confirmDelete`, `pieButton`, `pieOpen`, `startView`, `descButton`).
  - `PhoneEditor` — phone Edit rubric (`open`: None/Weights/Descriptors list/Descriptors/error scenarios, `inUse`).
  - `DesktopEditor` — desktop Edit rubric (`weightsDialog`, `descriptors` View/Edit, `inUse`, `scenario`).
  - `PhoneGrading` — phone grading (`startWith` sheet, `rubric` Nested/Flat, `student`, `sheetFor`).
  - `Main` — desktop grading (`scale`, `rubric`, `axis`).
  - Wrapper boards (`Wizard*`, `Phone*`, `Desktop*`, `Dark*`, `Err*`) only import a component with props; `Dark*` boards wrap it in `class="theme-dark"`.
- Colour tokens are defined at the top of each component (`:root{--c-…}` light, `.theme-dark{--c-…}` dark).
- Sample data: rubric "Oral exam, year 9" (Spanish, class 9b, 6 students), criteria Vocabulary 30 % (Range 60 %, Word choice 40 %), Grammar 40 % (Accents 25 %, Conjugation 50 %, Sentence structure 25 %), Execution 30 %; scales *German grades 1–6* and *Points 0–15*.

## 15. Board index

All screenshots are in `grading-rubric/screens/`, numbered in canvas order (top to bottom, left to right).

| # | Section | Board | File | Renders | Screenshot |
|---|---|---|---|---|---|
| 1 | Grading · phone | Phone · Grade a student | `grading-rubric/canvas/PhoneGrading.dc.html` | component itself (default props) | [01-phone-grade-a-student.png](grading-rubric/screens/01-phone-grade-a-student.png) |
| 2 | Grading · phone | Phone · Choose a level (sheet) | `grading-rubric/canvas/PhoneLevel.dc.html` | `PhoneGrading` start-with="Grade sheet" | [02-phone-choose-a-level-sheet.png](grading-rubric/screens/02-phone-choose-a-level-sheet.png) |
| 3 | Grading · phone | Phone · Choose a student (sheet) | `grading-rubric/canvas/PhoneStudents.dc.html` | `PhoneGrading` start-with="Student sheet" | [03-phone-choose-a-student-sheet.png](grading-rubric/screens/03-phone-choose-a-student-sheet.png) |
| 4 | Grading · phone | Phone · Calculation (sheet) | `grading-rubric/canvas/PhoneResult.dc.html` | `PhoneGrading` start-with="Result sheet" student="Anna Becker" | [04-phone-calculation-sheet.png](grading-rubric/screens/04-phone-calculation-sheet.png) |
| 5 | Grading · phone | Phone · Choose a level · empty descriptors use the scale | `grading-rubric/canvas/PhoneLevelFallback.dc.html` | `PhoneGrading` start-with="Grade sheet" sheet-for="Sentence structure" | [05-phone-choose-a-level-empty-descriptors-use-the-scale.png](grading-rubric/screens/05-phone-choose-a-level-empty-descriptors-use-the-scale.png) |
| 6 | Desktop (grading + edit) | Desktop · Grade a student | `grading-rubric/canvas/Main.dc.html` | component itself (default props) | [06-desktop-grade-a-student.png](grading-rubric/screens/06-desktop-grade-a-student.png) |
| 7 | Desktop (grading + edit) | Desktop · Edit rubric | `grading-rubric/canvas/DesktopEditor.dc.html` | component itself (default props) | [07-desktop-edit-rubric.png](grading-rubric/screens/07-desktop-edit-rubric.png) |
| 8 | Desktop (grading + edit) | Desktop · Grade a student · 16 levels (scrolls) | `grading-rubric/canvas/DesktopManyLevels.dc.html` | `Main` scale="Points 0–15" | [08-desktop-grade-a-student-16-levels-scrolls.png](grading-rubric/screens/08-desktop-grade-a-student-16-levels-scrolls.png) |
| 9 | Desktop (grading + edit) | Desktop · Edit rubric · weights dialog (open) | `grading-rubric/canvas/DesktopWeights.dc.html` | `DesktopEditor` weights-dialog="Main criteria" | [09-desktop-edit-rubric-weights-dialog-open.png](grading-rubric/screens/09-desktop-edit-rubric-weights-dialog-open.png) |
| 10 | Desktop (grading + edit) | Desktop · Edit rubric · descriptors in edit mode | `grading-rubric/canvas/DesktopEditorDescEdit.dc.html` | `DesktopEditor` descriptors="Edit" | [10-desktop-edit-rubric-descriptors-in-edit-mode.png](grading-rubric/screens/10-desktop-edit-rubric-descriptors-in-edit-mode.png) |
| 11 | Create a rubric · phone | Phone · 1 Basics | `grading-rubric/canvas/RubricWizard.dc.html` | `RubricTree` cats="{{cats}}" on-change="{{setCats}}" on-edit="{{editLeaf}}" desc-button="{{noDescBtn}}" pie-button="{{L.phone}}" pie-open="{{treePie}}" layout="{{treeLayout}}" allow-subs="{{m}}" weights-dialog="{{treeDialog}}" · dark theme | [11-phone-1-basics.png](grading-rubric/screens/11-phone-1-basics.png) |
| 12 | Create a rubric · phone | Phone · 1 Basics · scale (sheet) | `grading-rubric/canvas/WizardMulti1Sheet.dc.html` | `RubricWizard` structure="With sub-criteria" step="Basics" sheet="Grading scale" | [12-phone-1-basics-scale-sheet.png](grading-rubric/screens/12-phone-1-basics-scale-sheet.png) |
| 13 | Create a rubric · phone | Phone · 2 Criteria | `grading-rubric/canvas/WizardMulti2.dc.html` | `RubricWizard` structure="With sub-criteria" step="Criteria" | [13-phone-2-criteria.png](grading-rubric/screens/13-phone-2-criteria.png) |
| 14 | Create a rubric · phone | Phone · 2 Criteria · weights (sheet) | `grading-rubric/canvas/WizardMulti3.dc.html` | `RubricWizard` structure="With sub-criteria" step="Criteria" tree-dialog="Grammar" | [14-phone-2-criteria-weights-sheet.png](grading-rubric/screens/14-phone-2-criteria-weights-sheet.png) |
| 15 | Create a rubric · phone | Phone · 2 Criteria · share of the grade (sheet) | `grading-rubric/canvas/WizardMulti2Pie.dc.html` | `RubricWizard` structure="With sub-criteria" step="Criteria" sheet="Share of grade" | [15-phone-2-criteria-share-of-the-grade-sheet.png](grading-rubric/screens/15-phone-2-criteria-share-of-the-grade-sheet.png) |
| 16 | Create a rubric · phone | Phone · 3 Levels | `grading-rubric/canvas/WizardLevels.dc.html` | `RubricWizard` structure="With sub-criteria" step="Levels" | [16-phone-3-levels.png](grading-rubric/screens/16-phone-3-levels.png) |
| 17 | Create a rubric · phone | Phone · 4 Descriptors (list) | `grading-rubric/canvas/WizardMulti4.dc.html` | `RubricWizard` structure="With sub-criteria" step="Descriptors" | [17-phone-4-descriptors-list.png](grading-rubric/screens/17-phone-4-descriptors-list.png) |
| 18 | Create a rubric · phone | Phone · 4 Descriptors · one criterion (sheet) | `grading-rubric/canvas/WizardMulti4Sheet.dc.html` | `RubricWizard` structure="With sub-criteria" step="Descriptors" sheet="Criterion" | [18-phone-4-descriptors-one-criterion-sheet.png](grading-rubric/screens/18-phone-4-descriptors-one-criterion-sheet.png) |
| 19 | Create a rubric · phone | Phone · 5 Review | `grading-rubric/canvas/WizardMulti5.dc.html` | `RubricWizard` structure="With sub-criteria" step="Review" | [19-phone-5-review.png](grading-rubric/screens/19-phone-5-review.png) |
| 20 | Create a rubric · desktop | Desktop · Create a rubric (opens at step 2) | `grading-rubric/canvas/WizardDesktopMulti.dc.html` | `RubricWizard` layout="Desktop" structure="With sub-criteria" step="Criteria" | [20-desktop-create-a-rubric-opens-at-step-2.png](grading-rubric/screens/20-desktop-create-a-rubric-opens-at-step-2.png) |
| 21 | Create a rubric · desktop | Desktop · Create a rubric · 4 Descriptors (grid) | `grading-rubric/canvas/WizardDesktopDesc.dc.html` | `RubricWizard` layout="Desktop" structure="With sub-criteria" step="Descriptors" | [21-desktop-create-a-rubric-4-descriptors-grid.png](grading-rubric/screens/21-desktop-create-a-rubric-4-descriptors-grid.png) |
| 22 | Levels | Phone · One per grade: 16 levels | `grading-rubric/canvas/WizardCustomGrade.dc.html` | `RubricWizard` structure="With sub-criteria" step="Levels" scale="Points 0–15" levels="One per grade" | [22-phone-one-per-grade-16-levels.png](grading-rubric/screens/22-phone-one-per-grade-16-levels.png) |
| 23 | Levels | Phone · Custom levels, start empty | `grading-rubric/canvas/WizardCustomEmpty.dc.html` | `RubricWizard` structure="With sub-criteria" step="Levels" scale="Points 0–15" levels="Custom" custom-start="Empty" | [23-phone-custom-levels-start-empty.png](grading-rubric/screens/23-phone-custom-levels-start-empty.png) |
| 24 | Levels | Phone · Custom levels, 4 suggested | `grading-rubric/canvas/WizardCustomLevels.dc.html` | `RubricWizard` structure="With sub-criteria" step="Levels" scale="Points 0–15" levels="Custom" | [24-phone-custom-levels-4-suggested.png](grading-rubric/screens/24-phone-custom-levels-4-suggested.png) |
| 25 | Levels | Phone · Descriptors per custom level | `grading-rubric/canvas/WizardCustomDesc.dc.html` | `RubricWizard` structure="With sub-criteria" step="Descriptors" scale="Points 0–15" levels="Custom" | [25-phone-descriptors-per-custom-level.png](grading-rubric/screens/25-phone-descriptors-per-custom-level.png) |
| 26 | Levels | Desktop · Custom levels with grade preview | `grading-rubric/canvas/WizardDesktopLevels.dc.html` | `RubricWizard` layout="Desktop" structure="With sub-criteria" step="Levels" scale="Points 0–15" levels="Custom" | [26-desktop-custom-levels-with-grade-preview.png](grading-rubric/screens/26-desktop-custom-levels-with-grade-preview.png) |
| 27 | Edit rubric · phone | Phone · Edit rubric | `grading-rubric/canvas/PhoneEditor.dc.html` | `RubricTree` layout="Phone" cats="{{cats}}" on-change="{{setCats}}" on-edit="{{openDesc}}" weights-dialog="{{treeDialog}}" in-use="{{inUse}}" confirm-delete="{{treeConfirm}}" desc-stats="{{descStats}}" start-view="{{treeView}}" · dark theme | [27-phone-edit-rubric.png](grading-rubric/screens/27-phone-edit-rubric.png) |
| 28 | Edit rubric · phone | Phone · Edit rubric · weights (sheet) | `grading-rubric/canvas/PhoneEditorWeights.dc.html` | `PhoneEditor` open="Weights" | [28-phone-edit-rubric-weights-sheet.png](grading-rubric/screens/28-phone-edit-rubric-weights-sheet.png) |
| 29 | Edit rubric · phone | Phone · Edit rubric · descriptors mode (list) | `grading-rubric/canvas/PhoneEditorDescList.dc.html` | `PhoneEditor` open="Descriptors list" | [29-phone-edit-rubric-descriptors-mode-list.png](grading-rubric/screens/29-phone-edit-rubric-descriptors-mode-list.png) |
| 30 | Edit rubric · phone | Phone · Edit rubric · descriptors of one criterion (sheet) | `grading-rubric/canvas/PhoneEditorDesc.dc.html` | `PhoneEditor` open="Descriptors" | [30-phone-edit-rubric-descriptors-of-one-criterion-sheet.png](grading-rubric/screens/30-phone-edit-rubric-descriptors-of-one-criterion-sheet.png) |
| 31 | Edit rubric · phone | Component · Criteria tree (used by the editor and the wizard) | `grading-rubric/canvas/RubricTree.dc.html` | component itself (default props) | [31-component-criteria-tree-used-by-the-editor-and-the-wizard.png](grading-rubric/screens/31-component-criteria-tree-used-by-the-editor-and-the-wizard.png) |
| 32 | Dark mode | Dark · Phone · Grade a student | `grading-rubric/canvas/DarkPhoneGrading.dc.html` | `PhoneGrading` · dark theme | [32-dark-phone-grade-a-student.png](grading-rubric/screens/32-dark-phone-grade-a-student.png) |
| 33 | Dark mode | Dark · Phone · Choose a level (sheet) | `grading-rubric/canvas/DarkPhoneLevel.dc.html` | `PhoneGrading` start-with="Grade sheet" · dark theme | [33-dark-phone-choose-a-level-sheet.png](grading-rubric/screens/33-dark-phone-choose-a-level-sheet.png) |
| 34 | Dark mode | Dark · Phone · Edit rubric | `grading-rubric/canvas/DarkPhoneEditor.dc.html` | `PhoneEditor` · dark theme | [34-dark-phone-edit-rubric.png](grading-rubric/screens/34-dark-phone-edit-rubric.png) |
| 35 | Dark mode | Dark · Phone · Edit rubric · weights (sheet) | `grading-rubric/canvas/DarkPhoneWeights.dc.html` | `PhoneEditor` open="Weights" · dark theme | [35-dark-phone-edit-rubric-weights-sheet.png](grading-rubric/screens/35-dark-phone-edit-rubric-weights-sheet.png) |
| 36 | Dark mode | Dark · Phone · 2 Criteria · share of the grade (sheet) | `grading-rubric/canvas/DarkWizardPie.dc.html` | `RubricWizard` structure="With sub-criteria" step="Criteria" sheet="Share of grade" · dark theme | [36-dark-phone-2-criteria-share-of-the-grade-sheet.png](grading-rubric/screens/36-dark-phone-2-criteria-share-of-the-grade-sheet.png) |
| 37 | Dark mode | Dark · Phone · 5 Review | `grading-rubric/canvas/DarkWizardReview.dc.html` | `RubricWizard` structure="With sub-criteria" step="Review" · dark theme | [37-dark-phone-5-review.png](grading-rubric/screens/37-dark-phone-5-review.png) |
| 38 | Dark mode | Dark · Desktop · Grade a student | `grading-rubric/canvas/DarkDesktopGrading.dc.html` | `Main` · dark theme | [38-dark-desktop-grade-a-student.png](grading-rubric/screens/38-dark-desktop-grade-a-student.png) |
| 39 | Dark mode | Dark · Desktop · Edit rubric | `grading-rubric/canvas/DarkDesktopEditor.dc.html` | `DesktopEditor` · dark theme | [39-dark-desktop-edit-rubric.png](grading-rubric/screens/39-dark-desktop-edit-rubric.png) |
| 40 | Dark mode | Dark · Desktop · Create a rubric (step 2) | `grading-rubric/canvas/DarkWizardDesktop.dc.html` | `RubricWizard` layout="Desktop" structure="With sub-criteria" step="Criteria" · dark theme | [40-dark-desktop-create-a-rubric-step-2.png](grading-rubric/screens/40-dark-desktop-create-a-rubric-step-2.png) |
| 41 | Error states | Phone · Weights · value too high | `grading-rubric/canvas/ErrPhoneTooHigh.dc.html` | `PhoneEditor` open="Weights · value too high" | [41-phone-weights-value-too-high.png](grading-rubric/screens/41-phone-weights-value-too-high.png) |
| 42 | Error states | Phone · Weights · only one unlocked | `grading-rubric/canvas/ErrPhoneOneUnlocked.dc.html` | `PhoneEditor` open="Weights · one unlocked" | [42-phone-weights-only-one-unlocked.png](grading-rubric/screens/42-phone-weights-only-one-unlocked.png) |
| 43 | Error states | Phone · Edit rubric · in use (scale locked) | `grading-rubric/canvas/ErrPhoneInUse.dc.html` | `PhoneEditor` in-use=true | [43-phone-edit-rubric-in-use-scale-locked.png](grading-rubric/screens/43-phone-edit-rubric-in-use-scale-locked.png) |
| 44 | Error states | Phone · In use · weights (warning) | `grading-rubric/canvas/ErrPhoneInUseWeights.dc.html` | `PhoneEditor` in-use=true open="Weights" | [44-phone-in-use-weights-warning.png](grading-rubric/screens/44-phone-in-use-weights-warning.png) |
| 45 | Error states | Phone · In use · delete a criterion (sheet) | `grading-rubric/canvas/ErrPhoneDelete.dc.html` | `PhoneEditor` in-use=true open="Delete Grammar" | [45-phone-in-use-delete-a-criterion-sheet.png](grading-rubric/screens/45-phone-in-use-delete-a-criterion-sheet.png) |
| 46 | Error states | Phone · Edit rubric · name missing (marked only) | `grading-rubric/canvas/ErrPhoneNameMissing.dc.html` | `PhoneEditor` open="Name missing" | [46-phone-edit-rubric-name-missing-marked-only.png](grading-rubric/screens/46-phone-edit-rubric-name-missing-marked-only.png) |
| 47 | Error states | Desktop · Edit rubric · in use (scale locked, name missing) | `grading-rubric/canvas/ErrDesktopInUse.dc.html` | `DesktopEditor` in-use=true scenario="Name missing" | [47-desktop-edit-rubric-in-use-scale-locked-name-missing.png](grading-rubric/screens/47-desktop-edit-rubric-in-use-scale-locked-name-missing.png) |
| 48 | Error states | Desktop · In use · weights (warning + value too high) | `grading-rubric/canvas/ErrDesktopWeights.dc.html` | `DesktopEditor` in-use=true weights-dialog="Grammar · value too high" | [48-desktop-in-use-weights-warning-value-too-high.png](grading-rubric/screens/48-desktop-in-use-weights-warning-value-too-high.png) |
| 49 | Error states | Desktop · In use · delete a criterion (dialog) | `grading-rubric/canvas/ErrDesktopDelete.dc.html` | `DesktopEditor` in-use=true scenario="Delete Grammar" | [49-desktop-in-use-delete-a-criterion-dialog.png](grading-rubric/screens/49-desktop-in-use-delete-a-criterion-dialog.png) |
