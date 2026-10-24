const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const S = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs']);
const d = plain(S.buildTestData('2026-10-18', 8, 20261024));
const W = ['2026-08-30', '2026-09-06', '2026-09-13', '2026-09-20', '2026-09-27', '2026-10-04', '2026-10-11', '2026-10-18'];
const classKeys = d.classes.filter(c => c.구분 === '학생').map(c => c.반);
const weekly = plain(S.weeklyCounts({ students: d.students, history: d.history, attendance: d.attendance, excluded: S.excludedMap(d.excluded), sundays: W, classKeys }));
const cell = (date, 반) => weekly.find(w => w.날짜 === date).classes.find(c => c.반 === 반);
const roster = (반, date) => S.rosterAt({ students: d.students, history: d.history, attendance: d.attendance }, 반, date).length;

test('주마다, 반마다 기록 수와 미입력', () => {
  assert.deepEqual(weekly.map(w => w.날짜), W);
  assert.equal(weekly[5].excluded, '테스트 수련회');
  assert.equal(weekly[7].excluded, null);
  assert.deepEqual(weekly[0].classes.map(c => c.반), classKeys);
  assert.deepEqual(cell(W[7], d.cases.emptyClass), { 반: d.cases.emptyClass, 출석: 0, 결석: 0, 미입력: roster(d.cases.emptyClass, W[7]) });
  assert.equal(cell(W[7], d.cases.partialClass).미입력, 2);
  for (const w of [W[0], W[7]]) {
    for (const 반 of ['1학년 1반', '2학년 1반', '새친구반']) {
      const recs = d.attendance.filter(a => a.날짜 === w && a.반 === 반);
      const c = cell(w, 반);
      assert.deepEqual([c.출석, c.결석], [recs.filter(a => a.상태 === '출석').length, recs.filter(a => a.상태 === '결석').length]);
      assert.equal(c.출석 + c.결석 + c.미입력, roster(반, w));
    }
  }
});
test('반 이동 학생은 그 주 반으로 센다', () => {
  const recW3 = d.attendance.find(a => a.학생ID === d.cases.moved && a.날짜 === W[2]);
  const recW4 = d.attendance.find(a => a.학생ID === d.cases.moved && a.날짜 === W[3]);
  assert.equal(recW3.반, '1학년 2반');
  assert.equal(recW4.반, '1학년 3반');
  assert.equal(cell(W[2], '1학년 2반').출석 + cell(W[2], '1학년 2반').결석, d.attendance.filter(a => a.날짜 === W[2] && a.반 === '1학년 2반').length);
});
test('total은 반들의 합', () => {
  for (const w of weekly) {
    const sum = k => w.classes.reduce((n, c) => n + c[k], 0);
    assert.deepEqual(w.total, { 출석: sum('출석'), 결석: sum('결석'), 미입력: sum('미입력') });
  }
});
test('monthlyAverages: 집계 제외 주는 빼고 평균', () => {
  const m = plain(S.monthlyAverages(weekly));
  assert.deepEqual(m.map(x => [x.월, x.주일수]), [['2026-08', 1], ['2026-09', 4], ['2026-10', 2]]);
  const oct = (weekly[6].total.출석 + weekly[7].total.출석) / 2;
  assert.equal(m[2].평균, Math.round(oct * 10) / 10);
});
