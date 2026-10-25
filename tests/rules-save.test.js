const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const R = load(['src/Rules.gs']);

const D = '2026-10-25', C = '1학년 1반', AT = '2026-10-25 12:31';
const mem = (id, 이름) => ({ 학생ID: id, 이름, 학년: '1학년', 구분: '학생', 장기결석: false, 상태: '', 사유: '' });
const roster = [mem('S1', '강현성'), mem('S2', '박나원'), mem('S3', '신채진')];
const rec = (row, id, 이름, 상태, 사유) => ({ _row: row, 날짜: D, 학생ID: id, 이름, 반: C, 구분: '학생', 상태, 사유, 저장시각: '2026-10-25 12:00' });
const existing = [rec(5, 'S1', '강현성', '출석', ''), rec(6, 'S2', '박나원', '결석', '감기')];
const plan = entries => plain(R.planSave({ dateKey: D, classKey: C, roster, existing, entries, savedAt: AT }));

test('새로 쓰기, 고치기, 그대로 두기', () => {
  const p = plan([
    { 학생ID: 'S1', 상태: '출석', 사유: '' },
    { 학생ID: 'S2', 상태: '출석', 사유: '감기' },
    { 학생ID: 'S3', 상태: '결석', 사유: ' 병원 ' },
  ]);
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.updates.map(u => [u._row, u.상태, u.사유, u.저장시각]), [[6, '출석', '', AT]]);
  assert.deepEqual(p.inserts, [{ 날짜: D, 학생ID: 'S3', 이름: '신채진', 반: C, 구분: '학생', 상태: '결석', 사유: '병원', 예외: '', 저장시각: AT }]);
  assert.equal(p.saved, 3);
});
test('미입력으로 보낸 학생은 결석으로 저장한다', () => {
  const p = plan([{ 학생ID: 'S1', 상태: '', 사유: '' }, { 학생ID: 'S3', 상태: '', 사유: '무시됨' }]);
  assert.deepEqual(p.updates.map(u => [u._row, u.상태, u.사유]), [[5, '결석', '']]);
  assert.deepEqual(p.inserts.map(i => [i.학생ID, i.상태, i.사유]), [['S3', '결석', '']]);
  assert.equal(p.saved, 2);
});
test('다른 반에 기록이 있는 학생을 미입력으로 보내면 그 기록을 건드리지 않는다', () => {
  const other = [Object.assign(rec(7, 'S3', '신채진', '출석', ''), { 반: '1학년 2반' })];
  const skip = plain(R.planSave({ dateKey: D, classKey: C, roster, existing: other, entries: [{ 학생ID: 'S3', 상태: '', 사유: '' }], savedAt: AT }));
  assert.deepEqual([skip.inserts, skip.updates, skip.saved], [[], [], 0]);
  const marked = plain(R.planSave({ dateKey: D, classKey: C, roster, existing: other, entries: [{ 학생ID: 'S3', 상태: '결석', 사유: '' }], savedAt: AT }));
  assert.deepEqual(marked.updates.map(u => [u._row, u.반, u.상태]), [[7, C, '결석']]);
});
test('같은 내용을 다시 저장하면 바뀌는 것이 없다', () => {
  const p = plan([{ 학생ID: 'S1', 상태: '출석', 사유: '' }, { 학생ID: 'S2', 상태: '결석', 사유: '감기' }]);
  assert.deepEqual([p.inserts, p.updates], [[], []]);
});
test('특수문자 사유를 그대로 저장한다', () => {
  const p = plan([{ 학생ID: 'S3', 상태: '결석', 사유: '<b>병원</b> & "검사"' }]);
  assert.equal(p.inserts[0].사유, '<b>병원</b> & "검사"');
});
test('잘못된 값은 아무것도 저장하지 않고 이유를 알려 준다', () => {
  assert.deepEqual(plan([{ 학생ID: 'S9', 상태: '출석', 사유: '' }]).errors, ['명단에 없는 학생이 있어요 (S9)']);
  assert.deepEqual(plan([{ 학생ID: 'S1', 상태: '지각', 사유: '' }]).errors, ['출석 상태 값이 잘못됐어요 (S1)']);
  const p = plan([{ 학생ID: 'S3', 상태: '결석', 사유: '가'.repeat(101) }, { 학생ID: 'S1', 상태: '', 사유: '' }]);
  assert.deepEqual(p.errors, ['사유는 100자까지 쓸 수 있어요 (신채진)']);
  assert.deepEqual([p.inserts, p.updates, p.saved], [[], [], 0]);
  assert.equal(plan([{ 학생ID: 'S1', 상태: '', 사유: '가'.repeat(101) }]).errors.length, 0);
  assert.deepEqual(plan([{ 학생ID: 'S3', 상태: '결석', 사유: '가'.repeat(100) }]).errors, []);
});
test('validateSunday', () => {
  assert.equal(R.validateSunday('2026-10-24', '2026-01-04', '2026-10-24'), '주일 날짜가 아니에요');
  assert.equal(R.validateSunday('2025-12-28', '2026-01-04', '2026-10-24'), '학년도 시작(2026-01-04) 전 날짜예요');
  assert.equal(R.validateSunday('2026-10-25', '2026-01-04', '2026-10-24'), '아직 오지 않은 주일이에요');
  assert.equal(R.validateSunday('2026-10-18', '2026-01-04', '2026-10-24'), null);
  assert.equal(R.validateSunday('2026-10-25', '2026-01-04', '2026-10-25'), null);
});

const exOld = { _row: 5, 날짜: D, 학생ID: 'S1', 이름: '강현성', 반: C, 구분: '학생', 상태: '출석', 사유: '병원', 예외: '예외', 저장시각: 'x' };
const exPlan = (entries, existing = [], exceptionCounts = {}) =>
  plain(R.planSave({ dateKey: D, classKey: C, roster, existing, entries, exceptionCounts, savedAt: AT }));

test('planSave: 예외 entry는 출석+예외+사유로 저장하고 예외인정 이벤트를 남긴다', () => {
  const p = exPlan([{ 학생ID: 'S1', 상태: '결석', 사유: ' 병원 ', 예외: true }]);
  assert.deepEqual(p.inserts.map(r => [r.상태, r.예외, r.사유]), [['출석', '예외', '병원']]);
  assert.deepEqual(p.exceptionEvents, [{ 학생ID: 'S1', 이름: '강현성', 종류: '예외인정' }]);
  const q = exPlan([{ 학생ID: 'S2', 상태: '결석', 사유: '감기', 예외: true }], [rec(6, 'S2', '박나원', '결석', '감기')]);
  assert.deepEqual([q.updates[0].상태, q.updates[0].예외], ['출석', '예외']);
});
test('planSave: 예외는 사유가 있어야 하고 올해 2번까지, 오류면 아무것도 바뀌지 않는다', () => {
  const noReason = exPlan([{ 학생ID: 'S1', 상태: '결석', 사유: ' ', 예외: true }]);
  assert.deepEqual(noReason.errors, ['예외인정은 사유가 있어야 해요 (강현성)']);
  const full = exPlan([{ 학생ID: 'S3', 상태: '출석', 사유: '' }, { 학생ID: 'S1', 상태: '결석', 사유: '병원', 예외: true }], [], { S1: 2 });
  assert.deepEqual(full.errors, ['강현성은 이미 2번 인정했어요']);
  assert.deepEqual([full.inserts, full.updates, full.saved], [[], [], 0]);
  assert.equal(exPlan([{ 학생ID: 'S1', 상태: '결석', 사유: '병원', 예외: true }], [], { S1: 1 }).errors.length, 0);
});
test('planSave: 기존 예외 줄은 entry의 예외 여부를 따른다', () => {
  const same = exPlan([{ 학생ID: 'S1', 상태: '결석', 사유: '병원', 예외: true }], [exOld], { S1: 1 });
  assert.deepEqual([same.updates, same.exceptionEvents], [[], []]);
  const toAbsent = exPlan([{ 학생ID: 'S1', 상태: '결석', 사유: '병원' }], [exOld]);
  assert.deepEqual([toAbsent.updates[0].상태, toAbsent.updates[0].예외], ['결석', '']);
  assert.deepEqual(toAbsent.exceptionEvents, [{ 학생ID: 'S1', 이름: '강현성', 종류: '예외취소' }]);
  const toPresent = exPlan([{ 학생ID: 'S1', 상태: '출석', 사유: '' }], [exOld]);
  assert.deepEqual([toPresent.updates[0].상태, toPresent.updates[0].예외, toPresent.updates[0].사유], ['출석', '', '']);
  assert.deepEqual(toPresent.exceptionEvents.map(e => e.종류), ['예외취소']);
});
test('exceptionCount', () => {
  const att = [{ 학생ID: 'S1', 날짜: '2026-09-06', 예외: '예외' }, { 학생ID: 'S1', 날짜: '2025-12-28', 예외: '예외' }, { 학생ID: 'S2', 날짜: '2026-09-06', 예외: '예외' }];
  assert.equal(R.exceptionCount(att, 'S1', '2026-08-30'), 1);
});
