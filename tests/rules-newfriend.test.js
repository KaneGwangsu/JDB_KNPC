const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const R = load(['src/Rules.gs']);

const grade4 = { 반: '1학년 4반', 학년: '1학년', 구분: '학생' };
const anyGrade = { 반: '새친구반', 학년: '', 구분: '학생' };
const ok = { cls: grade4, dateKey: '2026-10-18', name: '새봄', grade: '', startSunday: '2026-08-30', today: '2026-10-24' };
const check = (over) => plain(R.validateNewFriend(Object.assign({}, ok, over)));

test('validateNewFriend: 정상이면 오류가 없다', () => {
  assert.deepEqual(check({}), []);
  assert.deepEqual(check({ cls: anyGrade, grade: '2학년' }), []);
});
test('validateNewFriend: 학생 반이 아니면 없는 반', () => {
  assert.deepEqual(check({ cls: { 반: '행정팀', 학년: '', 구분: '행정교사' } }), ['없는 반이에요. 반을 다시 골라 주세요.']);
});
test('validateNewFriend: 이름은 공백을 정리한 뒤 1~20글자', () => {
  assert.deepEqual(check({ name: '' }), ['이름을 1~20글자로 넣어 주세요']);
  assert.deepEqual(check({ name: '   ' }), ['이름을 1~20글자로 넣어 주세요']);
  assert.deepEqual(check({ name: '가'.repeat(21) }), ['이름을 1~20글자로 넣어 주세요']);
  assert.deepEqual(check({ name: ' ' + '가'.repeat(20) + ' ' }), []);
});
test('validateNewFriend: 학년 없는 반은 학년을 골라야 한다', () => {
  assert.deepEqual(check({ cls: anyGrade, grade: '' }), ['학년을 골라 주세요']);
  assert.deepEqual(check({ cls: anyGrade, grade: '4학년' }), ['학년을 골라 주세요']);
});
test('validateNewFriend: 학년도 밖 날짜는 validateSunday 문구', () => {
  assert.deepEqual(check({ dateKey: '2026-08-23' }), [R.validateSunday('2026-08-23', ok.startSunday, ok.today)]);
  assert.deepEqual(check({ dateKey: '2026-10-25' }), ['아직 오지 않은 주일이에요']);
});
test('nextPersonId: 가장 큰 번호 다음', () => {
  assert.equal(R.nextPersonId([{ 학생ID: 'S0009' }, { 학생ID: 'S0012' }, { 학생ID: 'T0001' }], 'S'), 'S0013');
  assert.equal(R.nextPersonId([], 'S'), 'S0001');
});
