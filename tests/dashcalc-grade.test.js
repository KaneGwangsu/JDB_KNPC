const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const C = load(['src/DashCalc.html']);

// 주 10개, 학생 i는 앞에서부터 present[i]번 출석, 나머지 결석. total[i]가 있으면 그만큼만 기록.
function makeData(people) {
  const weeks = Array.from({ length: 10 }, (_, i) => '2026-09-' + String(i + 1).padStart(2, '0'));
  const roster = people.map((p, i) => {
    const row = { id: 'S' + i, name: p.name || 'n' + i, display: p.name || 'n' + i, role: p.role || '학생', grade: 1, cls: p.cls || '1학년 1반', removed: p.removed || '', moves: [] };
    const total = p.total === undefined ? 10 : p.total;
    for (let w = 0; w < total; w++) row[weeks[w]] = w < p.present ? 1 : 0;
    return row;
  });
  return { weeks, excluded: [], 최근주일: weeks[9], classes: [{ key: '1학년 1반', grade: 1, kind: '학생' }, { key: '행정팀', grade: null, kind: '행정교사' }], roster };
}

test('비율 방식: 출석률 순으로 20%씩, 같은 출석률은 같은 등급', () => {
  const data = makeData([10, 9, 8, 7, 6, 5, 4, 3, 2, 1].map(present => ({ present })));
  const rows = plain(C.dcGradeRows(data, { method: 'ratio', minWeeks: 0 }));
  assert.deepEqual(rows.map(r => r.grade), ['A', 'A', 'B', 'B', 'C', 'C', 'D', 'D', 'E', 'E']);
  assert.deepEqual(rows.map(r => r.rate), [100, 90, 80, 70, 60, 50, 40, 30, 20, 10]);
  const tie = plain(C.dcGradeRows(makeData([10, 9, 9, 9, 1].map(present => ({ present }))), { method: 'ratio' }));
  assert.deepEqual(tie.map(r => r.grade), ['A', 'B', 'B', 'B', 'E']);
});

test('점수 방식: 90/75/50/25 기준', () => {
  const data = makeData([10, 9, 8, 5, 3, 2].map(present => ({ present })));
  const rows = plain(C.dcGradeRows(data, { method: 'score', minWeeks: 0 }));
  assert.deepEqual(rows.map(r => [r.rate, r.grade]), [[100, 'A'], [90, 'A'], [80, 'B'], [50, 'C'], [30, 'D'], [20, 'E']]);
});

test('기록이 적거나 없으면 기록 적음, 교사와 뺀 학생은 빠진다', () => {
  const data = makeData([
    { present: 2, total: 2, name: '새친구' },
    { present: 0, total: 0, name: '기록없음' },
    { present: 5, name: '보통' },
    { present: 9, role: '행정교사', cls: '행정팀' },
    { present: 9, removed: '2026-09-05' },
  ]);
  const rows = plain(C.dcGradeRows(data, { method: 'ratio', minWeeks: 8 }));
  assert.deepEqual(rows.map(r => [r.person.name, r.grade]), [['보통', 'A'], ['새친구', '기록 적음'], ['기록없음', '기록 적음']]);
  assert.deepEqual(plain(C.dcGradeCounts(rows)), { A: 1, B: 0, C: 0, D: 0, E: 0, '기록 적음': 2 });
});

test('집계 제외 주는 세지 않는다', () => {
  const data = makeData([{ present: 1 }]);
  data.excluded = [{ week: data.weeks[0], reason: '수련회' }];
  const r = plain(C.dcGradeRows(data, { method: 'score' }))[0];
  assert.deepEqual([r.present, r.absent, r.rate], [0, 9, 0]);
});

test('dcGradeSheet: 열 이름 + 한 사람 한 줄', () => {
  const rows = C.dcGradeRows(makeData([{ present: 8, name: '가온' }, { present: 0, total: 0, name: '나래' }]), { method: 'score' });
  assert.deepEqual(plain(C.dcGradeSheet(rows)), [
    ['이름', '학년', '지금 반', '출석', '결석', '출석률(%)', '등급'],
    ['가온', '1학년', '1학년 1반', 8, 2, 80, 'B'],
    ['나래', '1학년', '1학년 1반', 0, 0, '', '기록 적음'],
  ]);
});
