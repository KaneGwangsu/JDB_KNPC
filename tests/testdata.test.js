const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const R = load(['src/Rules.gs', 'src/TestData.gs']);
const d = plain(R.buildTestData('2026-10-18', 8, 20261024));
const W = ['2026-08-30', '2026-09-06', '2026-09-13', '2026-09-20', '2026-09-27', '2026-10-04', '2026-10-11', '2026-10-18'];
const recs = id => d.attendance.filter(a => a.학생ID === id);
const statusOn = (id, date) => { const a = d.attendance.find(x => x.학생ID === id && x.날짜 === date); return a ? a.상태 : ''; };
const byId = id => d.students.find(s => s.학생ID === id);

test('명단 구성은 예시 명단과 같다', () => {
  assert.deepEqual(d.settings, { 학년도: '2026', 시작주일: '2026-08-30' });
  assert.equal(d.classes.length, 27);
  assert.equal(d.students.filter(s => s.구분 === '행정교사').length, 10);
  const n = d.students.filter(s => s.구분 === '학생').length;
  assert.ok(n >= 170 && n <= 190, n);
  assert.deepEqual(d.excluded, [{ 날짜: W[5], 사유: '테스트 수련회' }]);
});
test('동명이인', () => {
  const [a, b] = d.cases.sameNameOtherClass.map(byId);
  assert.equal(a.이름, b.이름); assert.notEqual(a.반, b.반);
  const [c, e] = d.cases.sameNameSameClass.map(byId);
  assert.equal(c.이름, e.이름); assert.equal(c.반, e.반); assert.notEqual(c.학년, e.학년);
});
test('반 이동과 장기결석이 이력과 기록에 반영된다', () => {
  const moved = byId(d.cases.moved);
  assert.equal(moved.반, '1학년 3반');
  assert.ok(d.history.some(h => h.학생ID === moved.학생ID && h.종류 === '반이동' && h.이전 === '1학년 2반' && h.적용주일 === W[3]));
  assert.equal(recs(moved.학생ID).find(a => a.날짜 === W[2]).반, '1학년 2반');
  assert.equal(recs(moved.학생ID).find(a => a.날짜 === W[3]).반, '1학년 3반');
});
test('장기결석 사례는 W2부터 W7까지 계속 결석이고 이력은 등록뿐이다', () => {
  const la = d.cases.longAbsent;
  assert.equal(byId(la).뺀주일, '');
  assert.deepEqual(d.history.filter(h => h.학생ID === la).map(h => h.종류), ['등록']);
  assert.deepEqual(W.map(w => statusOn(la, w)), ['출석', '출석', '결석', '결석', '결석', '결석', '결석', '결석']);
});
test('명단에서 뺀 사례: W6부터 빠지고 그 뒤 기록이 없다', () => {
  const id = d.cases.removed;
  assert.equal(byId(id).반, '2학년 2반');
  assert.equal(byId(id).뺀주일, W[6]);
  assert.ok(d.history.some(h => h.학생ID === id && h.종류 === '빼기' && h.적용주일 === W[6]));
  assert.deepEqual(W.map(w => statusOn(id, w)).slice(5).map(x => x === ''), [false, true, true]);
  assert.ok(recs(id).length >= 5);
});
test('연속 결석과 새친구 등반 상황', () => {
  assert.deepEqual(W.map(w => statusOn(d.cases.streak, w)), ['출석', '출석', '출석', '결석', '', '결석', '결석', '결석']);
  assert.deepEqual(W.map(w => statusOn(d.cases.promoteYes, w)), ['출석', '출석', '출석', '결석', '결석', '결석', '결석', '결석']);
  assert.deepEqual(W.map(w => statusOn(d.cases.promoteNo, w)), ['결석', '출석', '결석', '결석', '결석', '출석', '출석', '결석']);
  const sr = d.cases.specialReason;
  assert.equal(d.attendance.find(a => a.학생ID === sr.학생ID && a.날짜 === sr.날짜).사유, '<b>병원</b> & "검사"');
});
test('미입력이 남은 반', () => {
  assert.equal(d.attendance.filter(a => a.반 === d.cases.emptyClass && a.날짜 === W[7]).length, 0);
  const members = R.rosterAt({ students: d.students, history: d.history, attendance: [] }, d.cases.partialClass, W[7]);
  const recorded = d.attendance.filter(a => a.반 === d.cases.partialClass && a.날짜 === W[7]).length;
  assert.equal(members.length - recorded, 2);
});
test('기록은 한 사람·한 주일에 한 줄이고, 반은 그날 소속이다', () => {
  const keys = d.attendance.map(a => a.날짜 + a.학생ID);
  assert.equal(new Set(keys).size, keys.length);
  for (const a of d.attendance) {
    const m = R.membershipAt(byId(a.학생ID), d.history.filter(h => h.학생ID === a.학생ID), a.날짜);
    assert.equal(m && m.반, a.반, a.학생ID + ' ' + a.날짜);
  }
});
test('같은 시드면 같은 결과', () => {
  assert.deepEqual(plain(R.buildTestData('2026-10-18', 8, 20261024)), d);
  assert.throws(() => R.buildTestData('2026-10-18', 7, 1), /8주 이상/);
});
test('담임교사 26명과 출석 기록', () => {
  const t = d.students.filter(s => s.구분 === '담임교사');
  assert.equal(t.length, 26);
  assert.ok(t.every(s => /^H\d{4}$/.test(s.학생ID)));
  const rec = d.attendance.filter(a => a.구분 === '담임교사');
  const rate = rec.filter(a => a.상태 === '출석').length / rec.length;
  assert.ok(rate >= 0.88 && rate < 0.98, rate);   // 담임은 학생(85%)보다 자주 출석한다
  assert.equal(d.attendance.filter(a => a.반 === d.cases.emptyClass && a.날짜 === W[7]).length, 0);
});
