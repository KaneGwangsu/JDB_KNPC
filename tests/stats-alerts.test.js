const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const S = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs']);
const d = plain(S.buildTestData('2026-10-18', 8, 20261024));
const ex = S.excludedMap(d.excluded);
const recs = id => d.attendance.filter(a => a.학생ID === id);
const base = { students: d.students, attendance: d.attendance, excluded: ex };

test('streakOf: 집계 제외 주와 기록 없는 주는 건너뛴다', () => {
  assert.deepEqual(plain(S.streakOf(recs(d.cases.streak), ex, '2026-08-30', '2026-10-18')), { 연속: 3, 마지막출석: '2026-09-13' });
  assert.deepEqual(plain(S.streakOf(recs(d.cases.promoteYes), ex, '2026-08-30', '2026-10-18')), { 연속: 4, 마지막출석: '2026-09-13' });
  assert.deepEqual(plain(S.streakOf(recs(d.cases.promoteNo), ex, '2026-08-30', '2026-10-18')), { 연속: 1, 마지막출석: '2026-10-11' });
  assert.deepEqual(plain(S.streakOf([{ 날짜: '2026-10-18', 학생ID: 'X', 상태: '결석' }], ex, '2026-08-30', '2026-10-18')), { 연속: 1, 마지막출석: '' });
});
test('streakAlerts: 재적 학생만, 기준 이상, 많은 순', () => {
  const list = plain(S.streakAlerts(Object.assign({ startSunday: '2026-08-30', endSunday: '2026-10-18', threshold: 3 }, base)));
  const ids = list.map(a => a.학생ID);
  assert.ok(ids.includes(d.cases.streak));
  assert.ok(ids.includes(d.cases.promoteYes));
  assert.ok(!ids.includes(d.cases.longAbsent));
  assert.ok(list.every(a => a.연속 >= 3 && a.학생ID.startsWith('S')));
  assert.ok(list.every((a, i) => i === 0 || list[i - 1].연속 >= a.연속));
  assert.deepEqual(list.find(a => a.학생ID === d.cases.streak), { 학생ID: d.cases.streak, 이름: d.students.find(s => s.학생ID === d.cases.streak).이름, 반: '2학년 1반', 연속: 3, 마지막출석: '2026-09-13' });
  assert.ok(!plain(S.streakAlerts(Object.assign({ startSunday: '2026-08-30', endSunday: '2026-10-18', threshold: 4 }, base))).some(a => a.학생ID === d.cases.streak));
});
test('promotionCandidates: 새친구반 출석 기준 이상, 집계 제외 주 출석은 세지 않는다', () => {
  const list = plain(S.promotionCandidates(Object.assign({ threshold: 3 }, base)));
  const yes = list.find(a => a.학생ID === d.cases.promoteYes);
  assert.equal(yes.출석, 3);
  assert.ok(!list.some(a => a.학생ID === d.cases.promoteNo));
  assert.ok(list.every(a => d.students.find(s => s.학생ID === a.학생ID).반 === '새친구반'));
  const moved = d.students.map(s => s.학생ID === d.cases.promoteYes ? Object.assign({}, s, { 반: '1학년 1반' }) : s);
  assert.ok(!plain(S.promotionCandidates({ students: moved, attendance: d.attendance, excluded: ex, threshold: 3 })).some(a => a.학생ID === d.cases.promoteYes));
});
