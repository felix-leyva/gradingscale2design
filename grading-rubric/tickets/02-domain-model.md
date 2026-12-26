# 02 · Domain model and DAO interfaces

**Goal:** the rubric data types in `core:domain`.

## Scope
- Models (`entities.models.rubric`): `Rubric`, `Criterion` (max. 2 levels: main → sub), `LevelMode` (`OnePerGrade` | `Custom(levels)`), `CustomLevel`, `Descriptor`, `Evaluation`, `Student`, `CriterionGrade` — as proposed in spec §4. Serializable, immutable collections like the existing models.
- Rubric name and criterion names may be blank (allowed).
- `init` checks only for real invariants: weights 0..100, sibling weights sum to 100, depth ≤ 2, `exactPercent` in 0.0..1.0.
- DAO interfaces: `RubricDao`, `EvaluationDao`, `CriterionGradeDao` (Flow-based reads, suspend writes, like `WeightedGradeDao`).

## Done when
- Models + DAO interfaces compile; small tests for the invariants.

Refs: spec §2, §4.
