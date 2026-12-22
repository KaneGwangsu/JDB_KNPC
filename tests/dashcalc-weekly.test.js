const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const { makeData, testData: d } = require('./helpers/dash-data');
const C = load(['src/DashCalc.html']);
const data = makeData();
const P = id => data.roster.find(p => p.id === id);

test('dcMemberAt, dcClassAt, dcCell', () => {
  const m = P(d.cases.moved);
  assert.deepEqual(plain(C.dcMemberAt(m, '2026-09-13')), { cls: '1학년 2반' });
  assert.deepEqual(plain(C.dcMemberAt(m, '2026-09-20')), { cls: '1학년 3반' });
  assert.equal(C.dcMemberAt(m, '2026-08-23'), null);
  assert.equal(C.dcClassAt(m, '2026-09-13'), '1학년 2반');
  assert.equal(C.dcClassAt(m, '2026-09-20'), '1학년 3반');
  const s = P(d.cases.streak);
  assert.deepEqual(plain(C.dcCell(data, s, '2026-09-27')), { state: '-', excluded: false, exception: false });
  assert.deepEqual(plain(C.dcCell(data, s, '2026-10-04')), { state: 'x', excluded: true, exception: false });
  assert.deepEqual(plain(C.dcCell(data, s, '2026-08-30')), { state: 'o', excluded: false, exception: false });
  assert.equal(C.dcIsExcluded(data, '2026-10-04'), '테스트 수련회');
  assert.equal(C.dcIsExcluded(data, '2026-10-11'), null);
});
test('dcCell: 소속이 아니고 기록도 없으면 null', () => {
  const gone = Object.assign({}, P(d.cases.streak), { moves: [{ from: '2026-08-30', cls: '' }] });
  assert.deepEqual(plain(C.dcCell(data, gone, '2026-09-27')), { state: null, excluded: false, exception: false });
});
test('dcRange', () => {
  assert.equal(C.dcRange(data, { quick: '10w' }).weeks.length, 8);
  assert.deepEqual(plain(C.dcRange(data, { quick: null, start: '2026-10-20', end: '2026-09-10' }).weeks), ['2026-09-13', '2026-09-20', '2026-09-27', '2026-10-04', '2026-10-11', '2026-10-18']);
  assert.deepEqual(plain(C.dcRange(data, { quick: null, start: '2026-01-01', end: '2026-08-31' }).weeks), ['2026-08-30']);
  assert.equal(C.dcRange(data, { quick: null, start: '', end: '' }).quick, '10w');
  assert.equal(C.dcRange(data, { quick: 'year' }).weeks.length, 8);
  const many = Object.assign({}, data, { weeks: Array.from({ length: 30 }, (_, i) => 'w' + String(i).padStart(2, '0')) });
  assert.equal(C.dcRange(many, { quick: '10w' }).weeks[0], 'w20');
  assert.equal(C.dcRange(many, { quick: '26w' }).weeks.length, 26);
  assert.equal(C.dcWeekNo(data, '2026-10-18'), 8);
});
test('dcGroups', () => {
  const g = plain(C.dcGroups(data));
  assert.deepEqual(g.slice(0, 6).map(x => x.id), ['students', 'teachers', 'admin', 'g1', 'g2', 'g3']);
  assert.deepEqual(g.slice(0, 4).map(x => x.label), ['전체 학생', '전체 담임교사', '행정/찬양팀', '1학년 전체']);
  assert.ok(g.some(x => x.id === 'c:1학년 성경고사반' && x.kind === 'class'));
  assert.ok(!g.some(x => x.id === 'c:행정팀'));
});
test('dcWeeklyCounts: 묶음별 인원과 미입력, 제외', () => {
  const last = plain(C.dcWeeklyCounts(data, 'students', data.weeks)).pop();
  const studentsNow = data.roster.filter(p => p.role === '학생' && !p.removed).length;
  assert.equal(last.enrolled, studentsNow);
  assert.equal(last.present + last.absent + last.pending, last.enrolled);
  assert.ok(last.pending >= 8);
  assert.equal(plain(C.dcWeeklyCounts(data, 'teachers', data.weeks))[0].enrolled, 26);
  assert.equal(plain(C.dcWeeklyCounts(data, 'admin', data.weeks))[0].enrolled, 10);
  assert.equal(plain(C.dcWeeklyCounts(data, 'students', data.weeks))[5].excluded, '테스트 수련회');
  const g1 = plain(C.dcWeeklyCounts(data, 'g1', ['2026-10-18']))[0];
  const c11 = plain(C.dcWeeklyCounts(data, 'c:1학년 1반', ['2026-10-18']))[0];
  assert.ok(g1.enrolled > c11.enrolled && c11.enrolled >= 6);
});
test('dcWeeklyCounts: 반 이동 학생은 그 주 소속 반에서 센다', () => {
  const before = plain(C.dcWeeklyCounts(data, 'c:1학년 2반', ['2026-09-13']))[0];
  const after = plain(C.dcWeeklyCounts(data, 'c:1학년 2반', ['2026-09-20']))[0];
  assert.equal(before.enrolled - after.enrolled, 1);
});
test('dcWeeklyCounts: 명단에서 뺀 사람은 뺀 주일부터 재적에서 빠진다', () => {
  const key = 'c:' + P(d.cases.removed).cls;
  const w5 = plain(C.dcWeeklyCounts(data, key, ['2026-10-04']))[0];
  const w6 = plain(C.dcWeeklyCounts(data, key, ['2026-10-11']))[0];
  assert.equal(w5.enrolled - w6.enrolled, 1);
});
test('dcMonthlyAverages는 제외 주를 뺀다', () => {
  const rows = [{ week: '2026-09-27', present: 150, excluded: null }, { week: '2026-10-04', present: 40, excluded: '수련회' }, { week: '2026-10-11', present: 148, excluded: null }, { week: '2026-10-18', present: 141, excluded: null }];
  assert.deepEqual(plain(C.dcMonthlyAverages(rows)), [{ month: '2026-09', average: 150, weeks: 1 }, { month: '2026-10', average: 144.5, weeks: 2 }]);
});
