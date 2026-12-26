# Grading rubric — implementation tickets

Small, ordered tickets to implement the grading rubric feature. Each ticket says **what** to build and **when it's done**; the **how** and every rule are in the spec: [`../../grading-rubric.md`](../../grading-rubric.md). Screens: [`../screens/`](../screens/). Design source (reference JS for the rules): [`../canvas/`](../canvas/).

## Order and dependencies

| # | Ticket | Depends on | Size |
|---|---|---|---|
| 01 | [Feature module and navigation](01-feature-module-and-navigation.md) | — | S |
| 02 | [Domain model and DAO interfaces](02-domain-model.md) | — | S |
| 03 | [Weight math](03-weight-math.md) | — | S |
| 04 | [Calculation and level rules](04-calculation-and-levels.md) | 02 | M |
| 05 | [Persistence and use cases](05-persistence-and-use-cases.md) | 02 | M |
| 06 | [Colour roles, criterion palette, dark mode](06-theme-tokens.md) | — | S |
| 07 | [Criteria tree component](07-criteria-tree.md) | 03, 06 | M |
| 08 | [Weights editor (sheet / dialog)](08-weights-editor.md) | 03, 06 | M |
| 09 | [Share-of-grade pie](09-share-of-grade-pie.md) | 06 | S |
| 10 | [Descriptor editing](10-descriptor-editing.md) | 04, 06 | M |
| 11 | [Create rubric wizard](11-create-rubric-wizard.md) | 05, 07, 08, 09, 10, 12 | L |
| 12 | [Levels step (one per grade / custom)](12-levels-step.md) | 04 | M |
| 13 | [Edit rubric screen + rubric in use](13-edit-rubric.md) | 05, 07, 08, 09, 10 | M |
| 14 | [Evaluations and students (minimal)](14-evaluations-minimal.md) | 05 | M |
| 15 | [Grade a student — phone](15-grading-phone.md) | 04, 05, 14 | L |
| 16 | [Grade a student — desktop](16-grading-desktop.md) | 04, 05, 14 | L |
| 17 | [Large text, small screens, accessibility pass](17-accessibility-pass.md) | 07–16 | S |
| 18 | [Classes and students: model, storage, migration](18-classes-model-storage-migration.md) | — | L |
| 19 | [Classes and students: use cases and name matching](19-classes-use-cases.md) | 18 | M |
| 20 | [Classes screens (phone + desktop)](20-classes-screens.md) | 19 | L |
| 21 | [Add students (sheet / dialog)](21-add-students-sheet.md) | 19, 20 | M |
| 22 | [Evaluations use classes](22-evaluations-use-classes.md) | 18, 19, 20 | M |

01, 02, 03 and 06 can start in parallel. Pure logic (03, 04) first: everything else builds on it.

**18–22 (classes and students)** come after the rubric is in place; their spec is [`../../classes-and-students.md`](../../classes-and-students.md). 18 first (it migrates existing evaluations), then 19, then 20–22.

## Where code goes (existing structure)

- `core:domain` — models + DAO interfaces (`de.felixlf.gradingscale2.entities.models`, `…entities.daos`).
- `core:usecases:api` / `impl` — use case interfaces, implementations and repositories.
- `data:persistance:db` — SQLDelight (`src/commonMain/sqldelight/de/felixlf/gradingscale2/*.sq`) + DAO impls; `data:persistance:wasmjs-storage` — store-based DAO impls for web.
- `feature:rubric:api` / `impl` — new feature module, same pattern as `feature:weightedcalculator` (screen entry `fun interface` in api; `*UIModelWithEvents`, `*Command`, `*Event`, `*UIState`, `*ViewModelWithEvents`, Koin module, Compose screens in impl).
- `core:ui` — theme (`theme/Color.kt`, `Theme.kt`) and shared UI components.
- `composeApp` — `navigation/Destinations.kt`, `MainNavHost.kt`, Koin wiring.

## Definition of done (every ticket)

- Builds for all existing targets; `commonTest` tests pass.
- Follows the existing patterns (Molecule UI models, Koin, compose resources for strings — no hard-coded user-facing text).
- UI tickets: phone and desktop layouts, light and dark, previews with `FormFactorPreviews`; matches the referenced screens.
- No validation that blocks the user unless the spec says so (spec §9: "mark, don't block").

## Not ticketed (not designed yet)

Results export (CSV/Excel/PDF), absent/excused students, system errors (save/sync/export failure), custom levels in the editor. See spec §13.
