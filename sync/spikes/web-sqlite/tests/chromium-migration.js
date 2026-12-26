const { context, tab, call, timed, URL_ } = require('./lib');
const { seed, rubrics } = require('./seed');
const counts = "SELECT (SELECT COUNT(*) FROM grade_scale)||'/'||(SELECT COUNT(*) FROM grade)||'/'||(SELECT COUNT(*) FROM weighted_grade)||'/'||(SELECT COUNT(*) FROM rubric)||'/'||(SELECT COUNT(*) FROM criterion)||'/'||(SELECT COUNT(*) FROM descriptor)||'/'||(SELECT COUNT(*) FROM school_class)||'/'||(SELECT COUNT(*) FROM student)||'/'||(SELECT COUNT(*) FROM evaluation)||'/'||(SELECT COUNT(*) FROM evaluation_student)||'/'||(SELECT COUNT(*) FROM criterion_grade)";
async function run(label, data, tabs = 1) {
  const ctx = await context('t7' + label.replace(/\W/g, ''));
  const first = await ctx.newPage();
  await first.goto(URL_);
  await first.evaluate(d => { for (const [k, v] of Object.entries(d)) localStorage.setItem(k, v); }, data);
  await first.close();
  const pages = [];
  for (let i = 0; i < tabs; i++) pages.push(await tab(ctx, 'PauseOnHidden'));
  console.log(`\n== ${label}`);
  console.log('1st start:', (await Promise.all(pages.map(p => timed(p, 'migrate', '', 8000)))).join(' || '));
  const p = pages[0];
  console.log('2nd start:', await call(p, 'migrate', ''));
  console.log('scales/grades/weighted/rubrics/criteria/descriptors/classes/students/evaluations/roster/criterion grades:', await call(p, 'query', counts));
  console.log('keys left in localStorage:', await p.evaluate(() => Object.keys(localStorage).join(', ')));
  return { ctx, p };
}
(async () => {
  let { ctx, p } = await run('released data', seed);
  console.log('order kept (roster of e1):', await call(p, 'query', "SELECT group_concat(student_id) FROM (SELECT student_id FROM evaluation_student WHERE evaluation_id='e1' ORDER BY position)"));
  await ctx.close();
  // one grade that points at nothing: the KStore never checked foreign keys
  const bad = JSON.parse(seed.grading_scale_rubrics);
  bad.criterionGrades.push({ evaluationId: 'e1', studentId: 's1', criterionId: 'gone', levelKey: 'g-a' });
  ({ ctx, p } = await run('one orphan grade', { ...seed, grading_scale_rubrics: JSON.stringify(bad) }));
  await ctx.close();
  ({ ctx, p } = await run('corrupted rubric store', { ...seed, grading_scale_rubrics: '{"rubrics": [ {' }));
  await ctx.close();
})().catch(e => { console.log(e.message); process.exit(1); });
