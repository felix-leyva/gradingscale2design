// localStorage in the shape the released web app writes it (KStore JSON), including a pre-classes (v1) evaluation
const scales = { gradeScales: [{ id: 'gs1', gradeScaleName: 'Spanish 0-10', totalPoints: 10.0, grades: [
  { namedGrade: 'A', percentage: 0.9, idOfGradeScale: 'gs1', nameOfScale: 'Spanish 0-10', uuid: 'g-a' },
  { namedGrade: 'B', percentage: 0.5, idOfGradeScale: 'gs1', nameOfScale: 'Spanish 0-10', uuid: 'g-b' }] }] };
const weighted = { weightedGrades: [{ percentage: 0.8, weight: 2.0, uuid: 'w1' }] };
const rubrics = {
  schemaVersion: 2,
  rubrics: [{ id: 'r1', name: 'Essay', gradeScaleId: 'gs1', criteria: [
    { id: 'c1', name: 'Content', weight: 0.6, subCriteria: [{ id: 'c1a', name: 'Facts', weight: 1.0 }] },
    { id: 'c2', name: 'Style', weight: 0.4 }],
    descriptors: [{ rubricId: 'r1', criterionId: 'c2', levelKey: 'g-a', text: 'Clear' }] }],
  evaluations: [
    { id: 'e1', rubricId: 'r1', name: 'Term 1', classId: 'k1', roster: [{ studentId: 's2' }, { studentId: 's1' }] },
    { id: 'e0', rubricId: 'r1', name: 'Old', groupName: '7B', students: [{ id: 'p1', name: 'Zoe' }] }],
  criterionGrades: [
    { evaluationId: 'e1', studentId: 's1', criterionId: 'c2', levelKey: 'g-a', exactPercent: 0.95 },
    { evaluationId: 'e0', studentId: 'p1', criterionId: 'c1a', levelKey: 'g-b' }],
  students: [{ id: 's1', name: 'Ana' }, { id: 's2', name: 'Ben' }],
  classes: [{ id: 'k1', name: '7A', studentIds: ['s2', 's1'] }],
};
module.exports = { seed: { grading_scale_grade_scales: JSON.stringify(scales), grading_scale_weighted_grades: JSON.stringify(weighted), grading_scale_rubrics: JSON.stringify(rubrics) }, rubrics };
