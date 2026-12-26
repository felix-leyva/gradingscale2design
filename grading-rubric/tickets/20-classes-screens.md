# 20 · Classes screens (phone + desktop)

**Goal:** manage classes and students in a new **Classes** destination.

## Scope
- New module pair `feature:classes:api` / `impl` (pattern of `feature:rubric`), `Destinations.Classes`, Koin wiring.
- **Classes:** phone list of class cards + All students + Archived (n) + footer “New class”; desktop left navigation + header “New class”.
- **Class:** name field (saves immediately, “Name missing” mark), students list/table (initials, “Also in …”, × remove → Undo snackbar), **quick add** field with suggestions and the Enter rule, Evaluations card, actions Copy to a new class / Archive / Delete (disabled with reason when used). Footer/header “Add students” opens ticket 21.
- **New class:** phone sheet / desktop dialog: name, Start empty / Copy the students of a class (phone list, desktop dropdown); snackbar with Undo.
- **All students** + **student** sheet (phone) / side panel (desktop): rename, class chips (remove, add to a class), evaluations with % and grade, Delete student with confirmation when graded (spec §7).

## Done when
- Matches screens 50–53, 56–59, 61, 64, 65, 67, 69; light and dark; works at 320 dp and 200 % text.

Depends on 19. Refs: [spec](../../classes-and-students.md) §5.1–5.4, §6, §7. Screens: `../screens/50-…` to `69-…`.
