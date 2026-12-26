# 01 · Feature module and navigation

**Goal:** an empty `feature:rubric` that the app can navigate to.

## Scope
- Create `feature:rubric:api` and `feature:rubric:impl` like `feature:weightedcalculator` (plugin `kmp-compose-feature-impl`, namespace `…feature.rubric.impl`).
- `api`: screen entry `fun interface`s (start with `RubricListScreenEntry`; more are added by later tickets).
- `impl`: Koin module, placeholder screen "Rubrics" (list of rubrics comes in 05/11).
- Register in `settings.gradle.kts`, `composeApp` Koin and `Destinations` (new menu entry "Rubrics", icon e.g. `Icons.Default.Checklist`), `MainNavHost`.

## Done when
- The app shows a "Rubrics" destination on phone and desktop that opens the placeholder screen.

Refs: spec §12.
