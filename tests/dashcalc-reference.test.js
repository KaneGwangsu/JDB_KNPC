// reference 화면이 계산한 숫자와 같은지 맞춰 본다.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const { raw, fromReference } = require('./helpers/reference-data');
const C = load(['src/DashCalc.html']);
const data = fromReference(raw);

test('reference와 같은 전체 학생 주별 출석 인원', () => {
  const expected = data.weeks.map(w => raw.filter(r => r.role === '학생' && Number(r[w]) === 1).length);
  const rows = plain(C.dcWeeklyCounts(data, 'students', data.weeks));
  assert.deepEqual(rows.map(r => r.present), expected);
  assert.equal(rows[0].enrolled, raw.filter(r => r.role === '학생').length);
});
test('reference와 같은 3주 이상 연속 결석 목록', () => {
  const weeks = data.weeks;
  const expected = raw.filter(r => r.role === '학생').map(r => {
    let s = 0;
    for (let i = weeks.length - 1; i >= 0 && Number(r[weeks[i]]) === 0; i--) s++;
    return [r.name, s];
  }).filter(x => x[1] >= 3).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  const got = plain(C.dcStreaks(data)).map(x => [x.person.id, x.streak]).sort((a, b) => (a[0] < b[0] ? -1 : 1));
  assert.ok(expected.length > 0);
  assert.deepEqual(got, expected);
});
