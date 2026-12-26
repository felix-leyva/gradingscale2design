# 05 · Persistence and use cases

**Goal:** store rubrics, evaluations and grades; expose them through use cases.

## Scope
- SQLDelight (`data:persistance:db`): tables `rubric`, `criterion` (parent_id nullable, position, weight), `custom_level`, `descriptor`, `evaluation`, `evaluation_student`, `criterion_grade`. Deleting a criterion deletes its descriptors and grades.
- DAO impls for SQLDelight **and** `wasmjs-storage` (same as the existing DAOs).
- Repositories + use cases (`core:usecases`):
  - `GetRubricsUseCase`, `GetRubricUseCase`, `UpsertRubricUseCase` (incl. draft flag), `DuplicateRubricUseCase`
  - `GetRubricUsageUseCase` → evaluations count + graded students (drives "in use")
  - `GetCriterionGradeCountUseCase` (for the delete confirmation)
  - `SetCriterionGradeUseCase`, `ClearCriterionGradeUseCase`, `GetEvaluationResultsUseCase` (uses 04)
- Results are always computed, never stored.

## Done when
- Round-trip tests (write → read) for a rubric with subs, custom levels and descriptors.
- Deleting a criterion removes its grades; changing weights changes computed results.

Refs: spec §4, §12.
