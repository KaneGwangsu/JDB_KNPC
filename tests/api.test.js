const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const { asMember } = require('./helpers/member');
const d = plain(load(['src/Rules.gs', 'src/TestData.gs']).buildTestData('2026-10-18', 8, 20261024));
const W8 = '2026-10-18';

function fresh() {
  const ctx = load(['src/Rules.gs', 'src/TestData.gs', 'src/Data.gs', 'src/Setup.gs', 'src/Auth.gs', 'src/Api.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-10-24', now: '2026-10-24 15:00' });
  ctx.loadTestData_();
  return asMember(ctx);
}
const rowsOf = (ctx, 반, 날짜) => ctx.readTable_('출석').filter(a => a.반 === 반 && a.날짜 === 날짜);

test('getAppInfo', () => {
  const p = plain(fresh().getAppInfo());
  assert.equal(p.defaultSunday, W8);
  assert.deepEqual([p.sundays[0], p.sundays[7], p.sundays.length], ['2026-08-30', W8, 8]);
  assert.equal(p.classes.length, 27);
  assert.deepEqual(p.classes[0], { 반: '1학년 1반', 학년: '1학년', 반이름: '1반', 담당교사: d.classes[0].담당교사, 구분: '학생' });
  assert.deepEqual(p.excluded, [{ 날짜: '2026-10-04', 사유: '테스트 수련회' }]);
});
test('getClassSheet: 그날 명단, 집계 제외, 장기결석 표시', () => {
  const ctx = fresh();
  assert.ok(plain(ctx.getClassSheet('1학년 2반', '2026-09-13')).members.some(m => m.학생ID === d.cases.moved));
  assert.ok(plain(ctx.getClassSheet('1학년 3반', '2026-09-20')).members.some(m => m.학생ID === d.cases.moved));
  assert.equal(ctx.getClassSheet('1학년 1반', '2026-10-04').excluded, '테스트 수련회');
  assert.equal(ctx.getClassSheet('1학년 1반', W8).excluded, null);
  const la = d.students.find(s => s.학생ID === d.cases.longAbsent);
  const ms = plain(ctx.getClassSheet(la.반, W8)).members;
  assert.equal(ms[ms.length - 1].학생ID, la.학생ID);
  assert.equal(ms[ms.length - 1].장기결석, true);
  assert.ok(ms.every(m => typeof m.표시이름 === 'string'));
});
test('getClassSheet: 명단에서 뺀 학생은 뺀 주일부터 보이지 않는다', () => {
  const ctx = fresh();
  assert.ok(!plain(ctx.getClassSheet('2학년 2반', '2026-10-11')).members.some(m => m.학생ID === d.cases.removed));
  assert.ok(plain(ctx.getClassSheet('2학년 2반', '2026-09-27')).members.some(m => m.학생ID === d.cases.removed));
});
test('getClassSheet: 없는 반과 잘못된 날짜', () => {
  const ctx = fresh();
  assert.throws(() => ctx.getClassSheet('9학년 9반', W8), /없는 반이에요/);
  assert.throws(() => ctx.getClassSheet('1학년 1반', '2026-10-24'), /주일 날짜가 아니에요/);
});
test('saveClassSheet: 저장하고 다시 열면 보인다', () => {
  const ctx = fresh();
  const C = d.cases.emptyClass;
  const ms = plain(ctx.getClassSheet(C, W8)).members;
  const entries = ms.map((m, i) => ({ 학생ID: m.학생ID, 상태: i === 0 ? '결석' : '출석', 사유: i === 0 ? '감기' : '' }));
  assert.deepEqual(plain(ctx.saveClassSheet(C, W8, entries)), { saved: ms.length, savedAt: '2026-10-24 15:00' });
  const again = plain(ctx.getClassSheet(C, W8)).members;
  assert.deepEqual([again[0].상태, again[0].사유, again[1].상태], ['결석', '감기', '출석']);
  assert.equal(rowsOf(ctx, C, W8).length, ms.length);
});
test('saveClassSheet: 두 번 저장해도 줄이 늘지 않는다', () => {
  const ctx = fresh();
  const C = d.cases.emptyClass;
  const entries = plain(ctx.getClassSheet(C, W8)).members.map(m => ({ 학생ID: m.학생ID, 상태: '출석', 사유: '' }));
  ctx.saveClassSheet(C, W8, entries);
  ctx.saveClassSheet(C, W8, entries);
  assert.equal(rowsOf(ctx, C, W8).length, entries.length);
  entries[0].상태 = '';
  ctx.saveClassSheet(C, W8, entries);
  const rows = rowsOf(ctx, C, W8);
  assert.equal(rows.length, entries.length);
  assert.equal(rows.find(r => r.학생ID === entries[0].학생ID).상태, '결석');
});
test('담임 예외인정: 저장하면 출석(예외)으로 남고 이력이 쌓이며 다시 열면 보인다', () => {
  const ctx = fresh();
  const C = d.cases.emptyClass;
  const ms = plain(ctx.getClassSheet(C, W8)).members;
  const id = ms[0].학생ID;
  const entries = ms.map((m, i) => ({ 학생ID: m.학생ID, 상태: i === 0 ? '결석' : '출석', 사유: i === 0 ? '병원' : '', 예외: i === 0 }));
  ctx.saveClassSheet(C, W8, entries);
  const row = rowsOf(ctx, C, W8).find(r => r.학생ID === id);
  assert.deepEqual([row.상태, row.예외, row.사유], ['출석', '예외', '병원']);
  const h = ctx.readTable_('변경이력').filter(e => e.학생ID === id && e.종류 === '예외인정');
  assert.deepEqual(plain(h).map(e => [e.이후, e.적용주일, e.처리자]), [[W8, W8, '담임']]);
  const again = plain(ctx.getClassSheet(C, W8)).members[0];
  assert.deepEqual([again.예외, again.상태, again.사유, again.예외횟수], [true, '결석', '병원', 0]);
  ctx.saveClassSheet(C, W8, entries);
  assert.equal(ctx.readTable_('변경이력').filter(e => e.학생ID === id && e.종류 === '예외인정').length, 1);
});
test('담임 예외인정: 올해 두 번 인정한 사람은 세 번째가 막히고 예외횟수는 이 날짜를 뺀다', () => {
  const ctx = fresh();
  const C = d.cases.emptyClass;
  const id = plain(ctx.getClassSheet(C, W8)).members[0].학생ID;
  const only = (date, ex) => ctx.saveClassSheet(C, date, [{ 학생ID: id, 상태: '결석', 사유: '병원', 예외: ex }]);
  only('2026-09-06', true);
  only('2026-09-13', true);
  const before = ctx.readTable_('출석').length;
  assert.throws(() => only(W8, true), /이미 2번 인정했어요/);
  assert.equal(ctx.readTable_('출석').length, before);
  const mine = date => plain(ctx.getClassSheet(C, date)).members.find(m => m.학생ID === id).예외횟수;
  assert.deepEqual([mine(W8), mine('2026-09-13')], [2, 1]);
});
test('saveClassSheet: 잘못된 값과 잠금 대기 초과', () => {
  const ctx = fresh();
  const before = ctx.readTable_('출석').length;
  assert.throws(() => ctx.saveClassSheet('1학년 1반', W8, [{ 학생ID: 'S9999', 상태: '출석', 사유: '' }]), /명단에 없는 학생이 있어요 \(S9999\)/);
  assert.equal(ctx.readTable_('출석').length, before);
  ctx.DB_BACKEND.lockBusy = true;
  assert.throws(() => ctx.saveClassSheet('1학년 1반', W8, []), { message: '다른 선생님이 저장 중이에요. 잠시 후 다시 눌러 주세요.' });
});
test('날짜 형식 셀로 적힌 집계 제외 주도 알아본다', () => {
  const ctx = fresh();
  ctx.DB_BACKEND.tables['집계제외주'].push({ 날짜: new Date(2026, 9, 11), 사유: '추석' });
  assert.equal(ctx.getClassSheet('1학년 1반', '2026-10-11').excluded, '추석');
});
test('getClassSheet: 담임이 맨 위에 있고 담임교사로 저장된다', () => {
  const ctx = fresh();
  const C = d.cases.emptyClass;
  const ms = plain(ctx.getClassSheet(C, W8)).members;
  assert.equal(ms[0].구분, '담임교사');
  ctx.saveClassSheet(C, W8, ms.map(x => ({ 학생ID: x.학생ID, 상태: '출석', 사유: '' })));
  assert.equal(rowsOf(ctx, C, W8).find(r => r.학생ID === ms[0].학생ID).구분, '담임교사');
});

test('addNewFriend: 그 주부터 명단에 들어가고 이력이 남는다', () => {
  const ctx = fresh();
  const r = plain(ctx.addNewFriend('1학년 4반', W8, '  새친구 ', ''));
  assert.equal(r.이름, '새친구');
  assert.ok(plain(ctx.getClassSheet('1학년 4반', W8)).members.some(m => m.학생ID === r.학생ID));
  assert.ok(!plain(ctx.getClassSheet('1학년 4반', '2026-10-11')).members.some(m => m.학생ID === r.학생ID));
  const h = ctx.readTable_('변경이력').find(e => e.학생ID === r.학생ID);
  assert.deepEqual([h.종류, h.처리자, h.적용주일], ['새친구추가', '담임', W8]);
  const r2 = plain(ctx.addNewFriend('1학년 4반', W8, '새친구', ''));
  assert.notEqual(r2.학생ID, r.학생ID);
  assert.throws(() => ctx.addNewFriend('새친구반', W8, '가', ''), /학년을 골라 주세요/);
  assert.throws(() => ctx.addNewFriend('행정팀', W8, '가', ''), /없는 반이에요/);
});
test('출석 화면 함수는 첫 화면 열쇠가 없으면 막는다', () => {
  const ctx = load(['src/Rules.gs', 'src/TestData.gs', 'src/Data.gs', 'src/Setup.gs', 'src/Auth.gs', 'src/Api.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-10-24', now: '2026-10-24 15:00', secrets: { ENTRY_PASSWORD: 'e1' } });
  ctx.loadTestData_();
  for (const call of [() => ctx.getAppInfo(''), () => ctx.getClassSheet('x', '1학년 1반', W8), () => ctx.saveClassSheet(null, '1학년 1반', W8, []), () => ctx.addNewFriend('', '1학년 1반', W8, '가', '')]) {
    assert.throws(call, { message: '다시 로그인해 주세요' });
  }
  assert.ok(plain(ctx.getAppInfo(ctx.adminLogin('e1').token)).classes.length > 0);
});
test('getClassPreview: 학년도 시작 전에도 시작주일 기준 반 명단만 준다 (출석·사유 없음)', () => {
  const ctx = fresh();
  ctx.writeSettings_({ 시작주일: '2026-11-01' });
  const p = plain(ctx.getClassPreview('1학년 1반'));
  assert.equal(p.날짜, '2026-11-01');
  assert.equal(p.반, '1학년 1반');
  assert.equal(p.members[0].구분, '담임교사');
  assert.ok(p.members.length > 1);
  for (const m of p.members) assert.deepEqual(Object.keys(m).sort(), ['구분', '이름', '표시이름', '학생ID'].sort());
  assert.throws(() => ctx.getClassPreview('9학년 9반'), /없는 반이에요/);
  const info = plain(ctx.getAppInfo());
  assert.deepEqual(info.sundays, []);
});
