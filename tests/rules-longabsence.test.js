const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const R = load(['src/Rules.gs']);

const rec = (날짜, 상태, 예외) => ({ 날짜, 상태, 예외: 예외 || '' });
const W = ['2026-09-06', '2026-09-13', '2026-09-20', '2026-09-27', '2026-10-04', '2026-10-11', '2026-10-18'];

test('longAbsenceStreak: 제외 주와 기록 없는 주를 건너뛴다', () => {
  const rs = [rec(W[0], '출석'), rec(W[1], '결석'), rec(W[2], '결석'), rec(W[4], '결석'), rec(W[5], '결석'), rec(W[6], '결석')];
  assert.deepEqual(plain(R.longAbsenceStreak(rs, { [W[4]]: '수련회' }, W[0], W[6])), { 연속: 4, 마지막출석: W[0] });
});
test('longAbsenceStreak: 예외인정은 출석이라 끊긴다', () => {
  const rs = [rec(W[3], '결석'), rec(W[4], '출석', '예외'), rec(W[5], '결석'), rec(W[6], '결석')];
  assert.deepEqual(plain(R.longAbsenceStreak(rs, {}, W[0], W[6])), { 연속: 2, 마지막출석: W[4] });
});
test('markLongAbsent: 4주 이상만, 학생만, 그날은 빼고 센다', () => {
  const members = [{ 학생ID: 'S1', 이름: '가', 구분: '학생', 장기결석: false, 상태: '' }, { 학생ID: 'H1', 이름: '나', 구분: '담임교사', 장기결석: false, 상태: '' }];
  const att = ['S1', 'H1'].flatMap(id => W.slice(2, 6).map(d => ({ 날짜: d, 학생ID: id, 상태: '결석' })));
  const out = plain(R.markLongAbsent(members, att, {}, W[0], W[6], 4));
  assert.deepEqual(out.map(m => [m.학생ID, m.장기결석]), [['H1', false], ['S1', true]]);
  assert.equal(plain(R.markLongAbsent(members, att, {}, W[0], W[5], 4)).find(m => m.학생ID === 'S1').장기결석, false);
});
test('excludedMap_: 날짜 → 사유', () => {
  assert.deepEqual(plain(R.excludedMap_([{ 날짜: W[4], 사유: '수련회' }, { 날짜: W[5], 사유: '' }])), { [W[4]]: '수련회', [W[5]]: '' });
});

test('시작주일이 비어 있으면(설정 오류) 거꾸로 세지 않고 0으로 돌려준다', () => {
  const ctx = load(['src/Rules.gs']);
  assert.deepEqual(plain(ctx.longAbsenceStreak([{ 날짜: '2026-10-18', 상태: '결석' }], {}, '', '2026-10-18')), { 연속: 0, 마지막출석: '' });
  assert.deepEqual(plain(ctx.longAbsenceStreak([], {}, '2026-10-17', '2026-10-18')), { 연속: 0, 마지막출석: '' });
});
