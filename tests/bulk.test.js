// 행정팀 전체 반 출석 체크: 출석만 더한다. 체크 안 한 사람은 건드리지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');

const R = load(['src/Rules.gs']);
const D = '2026-10-18';
const who = { S1: { 반: '1학년 1반', 이름: '가', 구분: '학생' }, S2: { 반: '1학년 1반', 이름: '나', 구분: '학생' }, S3: { 반: '1학년 2반', 이름: '다', 구분: '학생' } };
const rec = (id, 상태, extra) => Object.assign({ _row: 9, 날짜: D, 학생ID: id, 이름: who[id].이름, 반: who[id].반, 구분: '학생', 상태, 사유: '', 예외: '', 저장시각: 'x' }, extra);

test('planBulkPresent: 새로 체크한 사람만 출석으로 넣고, 결석은 출석으로 바꾸고, 출석은 그대로', () => {
  const p = plain(R.planBulkPresent({ dateKey: D, classOf: who, existing: [rec('S2', '결석', { 사유: '감기', 예외: '' }), rec('S3', '출석')], ids: ['S1', 'S2', 'S3', 'S1'], savedAt: 's' }));
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.inserts, [{ 날짜: D, 학생ID: 'S1', 이름: '가', 반: '1학년 1반', 구분: '학생', 상태: '출석', 사유: '', 예외: '', 저장시각: 's' }]);
  assert.equal(p.updates.length, 1);
  assert.deepEqual([p.updates[0].학생ID, p.updates[0].상태, p.updates[0].사유, p.updates[0].예외, p.updates[0]._row], ['S2', '출석', '', '', 9]);
  assert.deepEqual([p.saved, p.fromAbsent], [2, 1]);
});
test('planBulkPresent: 명단에 없는 사람이 있으면 아무것도 바꾸지 않는다', () => {
  const p = plain(R.planBulkPresent({ dateKey: D, classOf: who, existing: [], ids: ['S1', 'S9'], savedAt: 's' }));
  assert.deepEqual(p.errors, ['명단에 없는 사람이 있어요 (S9)']);
  assert.deepEqual([p.inserts, p.updates], [[], []]);
});

function fresh() {
  const ctx = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs', 'src/Data.gs', 'src/Setup.gs', 'src/Auth.gs', 'src/Api.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-10-24', now: '2026-10-24 15:00', secrets: { ADMIN_PASSWORD: 'pw1234', VIEWER_PASSWORD: 'view1234' } });
  ctx.loadTestData_();
  return ctx;
}
const viewer = ctx => ctx.adminLogin('view1234').token;
const rowsOn = (ctx, date) => ctx.readTable_('출석').filter(a => a.날짜 === date);

test('getAllClassesSheet: 열쇠가 있어야 하고, 모든 반 명단과 그날 상태를 준다', () => {
  const ctx = fresh();
  assert.throws(() => ctx.getAllClassesSheet('', D), { message: '다시 로그인해 주세요' });
  const p = plain(ctx.getAllClassesSheet(viewer(ctx), D));
  assert.equal(p.날짜, D);
  assert.equal(p.classes.length, 27);
  assert.equal(p.classes[0].반, '1학년 1반');
  assert.equal(p.classes[0].구분, '학생');
  assert.equal(p.classes.find(c => c.반 === '행정팀').구분, '행정교사');
  assert.equal(p.classes[0].members[0].구분, '담임교사');
  const empty = p.classes.find(c => c.반 === '3학년 6반');
  assert.ok(empty.members.every(m => m.상태 === ''));
  assert.ok(p.classes.find(c => c.반 === '1학년 1반').members.some(m => m.상태 === '출석' || m.상태 === '결석'));
  assert.ok(p.classes.every(c => c.members.every(m => typeof m.표시이름 === 'string')));
  assert.equal(plain(ctx.getAllClassesSheet(viewer(ctx), '2026-10-04')).excluded, '테스트 수련회');
});
test('saveBulkAttendance: 출석만 더하고 체크 안 한 사람과 다른 기록은 그대로', () => {
  const ctx = fresh();
  const T = viewer(ctx);
  const C = '3학년 6반';
  const ids = plain(ctx.getAllClassesSheet(T, D)).classes.find(c => c.반 === C).members.map(m => m.학생ID);
  const before = rowsOn(ctx, D).length;
  const r = plain(ctx.saveBulkAttendance(T, D, ids.slice(0, 2)));
  assert.deepEqual([r.saved, r.fromAbsent], [2, 0]);
  const rows = rowsOn(ctx, D);
  assert.equal(rows.length, before + 2);
  assert.ok(rows.filter(a => a.반 === C).every(a => a.상태 === '출석'));
  const sheet = plain(ctx.getClassSheet(C, D)).members;
  assert.equal(sheet.filter(m => m.상태 === '출석').length, 2);
  assert.equal(sheet.filter(m => m.상태 === '').length, ids.length - 2);
});
test('saveBulkAttendance: 결석으로 저장된 사람을 출석으로 바꾸고 사유·예외를 지운다', () => {
  const ctx = fresh();
  const T = viewer(ctx);
  const absent = rowsOn(ctx, D).find(a => a.상태 === '결석' && a.구분 === '학생');
  const r = plain(ctx.saveBulkAttendance(T, D, [absent.학생ID]));
  assert.deepEqual([r.saved, r.fromAbsent], [1, 1]);
  const now = rowsOn(ctx, D).find(a => a.학생ID === absent.학생ID);
  assert.deepEqual([now.상태, now.사유, now.예외, now.반], ['출석', '', '', absent.반]);
  assert.equal(rowsOn(ctx, D).filter(a => a.학생ID === absent.학생ID).length, 1);
});
test('saveBulkAttendance: 열쇠·날짜·명단 검사, 대시보드 기억 지우기', () => {
  const ctx = fresh();
  assert.throws(() => ctx.saveBulkAttendance('', D, []), { message: '다시 로그인해 주세요' });
  const T = viewer(ctx);
  assert.throws(() => ctx.saveBulkAttendance(T, '2026-10-24', []), /주일 날짜가 아니에요/);
  const before = rowsOn(ctx, D).length;
  assert.throws(() => ctx.saveBulkAttendance(T, D, ['S9999']), /명단에 없는 사람이 있어요 \(S9999\)/);
  assert.equal(rowsOn(ctx, D).length, before);
  ctx.getDashboardData(T);
  const gen = ctx.DB_BACKEND.cache['dash.gen'];
  const id = plain(ctx.getAllClassesSheet(T, D)).classes.find(c => c.반 === '3학년 6반').members[1].학생ID;
  ctx.saveBulkAttendance(T, D, [id]);
  assert.notEqual(ctx.DB_BACKEND.cache['dash.gen'], gen);
});
