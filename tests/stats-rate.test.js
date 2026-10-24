const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const S = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs']);
const d = plain(S.buildTestData('2026-10-18', 8, 20261024));
const ex = S.excludedMap(d.excluded);
const recs = id => d.attendance.filter(a => a.학생ID === id);

test('periodRange', () => {
  const r = (...a) => plain(S.periodRange(...a));
  assert.deepEqual(r('month', '2026-10-18', '2026-08-30'), { from: '2026-10-01', to: '2026-10-18' });
  assert.deepEqual(r('quarter', '2026-10-18', '2026-08-30'), { from: '2026-08-30', to: '2026-10-18' });
  assert.deepEqual(r('quarter', '2026-10-18', '2026-01-04'), { from: '2026-08-01', to: '2026-10-18' });
  assert.deepEqual(r('year', '2026-10-18', '2026-08-30'), { from: '2026-08-30', to: '2026-10-18' });
  assert.deepEqual(r('custom', '2026-10-18', '2026-08-30', '2026-09-01', '2026-09-30'), { from: '2026-09-01', to: '2026-09-30' });
  assert.deepEqual(r('custom', '2026-10-18', '2026-08-30', '2026-01-01', '2026-12-31'), { from: '2026-08-30', to: '2026-10-18' });
  assert.throws(() => S.periodRange('custom', '2026-10-18', '2026-08-30', '2026-10-01', '2026-09-01'), /기간을 다시 골라 주세요/);
  assert.throws(() => S.periodRange('custom', '2026-10-18', '2026-08-30', '어제', '2026-09-01'), /기간을 다시 골라 주세요/);
});
test('monthsBetween 연도 넘김', () => {
  assert.deepEqual(plain(S.monthsBetween('2026-08-30', '2026-10-18')), ['2026-08', '2026-09', '2026-10']);
  assert.deepEqual(plain(S.monthsBetween('2026-11-01', '2027-01-03')), ['2026-11', '2026-12', '2027-01']);
});
test('rateOf: 집계 제외 주와 기간 밖은 뺀다', () => {
  assert.deepEqual(plain(S.rateOf(recs(d.cases.streak), ex)), { 출석: 3, 결석: 3, rate: 50 });
  assert.deepEqual(plain(S.rateOf(recs(d.cases.promoteNo), ex)), { 출석: 2, 결석: 5, rate: 29 });
  assert.deepEqual(plain(S.rateOf(recs(d.cases.streak), ex, '2026-10-01', '2026-10-31')), { 출석: 0, 결석: 2, rate: 0 });
  assert.deepEqual(plain(S.rateOf([], ex)), { 출석: 0, 결석: 0, rate: null });
});
test('rateTable: 연간과 월별', () => {
  const people = d.students.filter(s => [d.cases.streak, d.cases.longAbsent].includes(s.학생ID));
  const rows = plain(S.rateTable({ people, attendance: d.attendance, excluded: ex, months: ['2026-10', '2026-09', '2026-08'], yearFrom: '2026-08-30', yearTo: '2026-10-18' }));
  const streak = rows.find(r => r.학생ID === d.cases.streak);
  assert.deepEqual([streak.연간, streak.월별], [50, [0, 67, 100]]);
  const la = rows.find(r => r.학생ID === d.cases.longAbsent);
  assert.deepEqual([la.상태, la.연간, la.월별], ['장기결석', 50, [null, 33, 100]]);
  assert.deepEqual(rows.map(r => r.학생ID), people.map(p => p.학생ID));
});
