const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const R = load(['src/Rules.gs']);

test('toDateKey는 서울 시간 기준 날짜 글자를 만든다', () => {
  assert.equal(R.toDateKey(new Date(2026, 9, 25, 23, 59)), '2026-10-25');
});
test('normalizeCell: 날짜 셀, 시각 셀, 숫자, 공백, 빈 값', () => {
  assert.equal(R.normalizeCell(new Date(2026, 7, 2)), '2026-08-02');
  assert.equal(R.normalizeCell(new Date(2026, 9, 25, 12, 31)), '2026-10-25 12:31');
  assert.equal(R.normalizeCell(27), '27');
  assert.equal(R.normalizeCell('  강현성 '), '강현성');
  assert.equal(R.normalizeCell(null), '');
});
test('isSundayKey', () => {
  assert.equal(R.isSundayKey('2026-10-25'), true);
  assert.equal(R.isSundayKey('2026-10-24'), false);
  assert.equal(R.isSundayKey('2026-02-29'), false);
  assert.equal(R.isSundayKey('2026-10-25 12:00'), false);
});
test('defaultSunday: 주일은 그날, 월~토는 지난 주일', () => {
  assert.equal(R.defaultSunday('2026-10-25'), '2026-10-25');
  assert.equal(R.defaultSunday('2026-10-24'), '2026-10-18');
  assert.equal(R.defaultSunday('2026-10-26'), '2026-10-25');
});
test('addWeeks와 sundaysBetween', () => {
  assert.equal(R.addWeeks('2026-12-27', 1), '2027-01-03');
  assert.equal(R.addWeeks('2026-01-04', -1), '2025-12-28');
  assert.deepEqual(plain(R.sundaysBetween('2026-10-04', '2026-10-25')),
    ['2026-10-04', '2026-10-11', '2026-10-18', '2026-10-25']);
  assert.deepEqual(plain(R.sundaysBetween('2026-10-01', '2026-10-11')), ['2026-10-04', '2026-10-11']);
  assert.deepEqual(plain(R.sundaysBetween('2026-11-01', '2026-10-25')), []);
});
