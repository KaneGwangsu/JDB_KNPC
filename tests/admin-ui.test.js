const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const V = load(['src/App.html', 'src/Admin.html']);

const person = (id, kind, name, cls, extra) => Object.assign(
  { 학생ID: id, 구분: kind, 이름: name, 표시이름: name, 학년: '1학년', 반: cls, 뺀주일: '', 장기결석: false }, extra);

test('탭 목록', () => {
  assert.deepEqual(plain(V.ADMIN_TABS).map(t => t.label), ['명단', '예외인정', '예외주차', '명단 교체']);
});
test('관리자 열쇠는 App에 있다', () => {
  V.adminKey.clear();
  assert.equal(V.adminKey.get(), null);
  V.adminKey.set('t');
  assert.equal(V.adminKey.get(), 't');
  V.adminKey.clear();
});
test('isReloginError', () => {
  assert.equal(V.isReloginError(new Error('다시 로그인해 주세요')), true);
  assert.equal(V.isReloginError(new Error('다른 오류')), false);
  assert.equal(V.isReloginError(null), false);
});
test('peopleOfClass: 담임 → 이름순 → 장기결석, 뺀 사람과 다른 반 제외', () => {
  const data = { people: [
    person('S3', '학생', '다은', '1학년 4반'),
    person('S1', '학생', '가온', '1학년 4반', { 장기결석: true }),
    person('T1', '담임교사', '박교사', '1학년 4반'),
    person('S2', '학생', '나래', '1학년 4반'),
    person('S4', '학생', '빠진', '1학년 4반', { 뺀주일: '2026-10-04' }),
    person('S5', '학생', '딴반', '1학년 5반'),
  ] };
  assert.deepEqual(V.peopleOfClass(data, '1학년 4반').map(p => p.학생ID), ['T1', 'S2', 'S3', 'S1']);
});
test('removedPeople: 뺀 주일 내림차순', () => {
  const data = { people: [
    person('S1', '학생', 'a', 'x', { 뺀주일: '2026-09-06' }),
    person('S2', '학생', 'b', 'x'),
    person('S3', '학생', 'c', 'x', { 뺀주일: '2026-10-11' }),
  ] };
  assert.deepEqual(V.removedPeople(data).map(p => p.학생ID), ['S3', 'S1']);
});
test('moveConfirm', () => {
  assert.equal(V.moveConfirm({ 표시이름: '김하윤 (2학년)' }, '1학년 3반', '2026-11-01'),
    '김하윤 (2학년)을 11월 1일 주일부터 1학년 3반(으)로 옮길까요?');
});
test('exceptionRows', () => {
  const item = (id, date, cls, reason, exception) => ({ 날짜: date, 학생ID: id, 이름: id, 표시이름: id, 반: cls, 사유: reason, 예외: exception });
  const data = {
    items: [
      item('S1', '2026-10-18', 'A', '감기', false),
      item('S2', '2026-10-18', 'A', '', false),
      item('S1', '2026-10-11', 'A', '', true),
      item('S1', '2026-10-04', 'A', '', true),
      item('S3', '2026-10-18', 'B', '여행', false),
    ],
    counts: { S1: 2 },
  };
  const hidden = plain(V.exceptionRows(data, '', false));
  assert.deepEqual(hidden.todo.map(r => r.학생ID), ['S1', 'S3']);
  assert.deepEqual(hidden.done.map(r => r.날짜), ['2026-10-11', '2026-10-04']);
  assert.equal(hidden.todo[0].count, 2);
  assert.equal(hidden.todo[0].canApprove, false);
  assert.equal(hidden.todo[1].canApprove, true);
  assert.deepEqual(plain(V.exceptionRows(data, '', true)).todo.map(r => r.학생ID), ['S1', 'S2', 'S3']);
  assert.deepEqual(plain(V.exceptionRows(data, 'B', true)).todo.map(r => r.학생ID), ['S3']);
  assert.equal(V.exceptionConfirm({ 표시이름: '가온', 날짜: '2026-10-18', count: 1 }), '가온 10월 18일 결석을 출석으로 인정할까요? (인정 2/2)');
});
