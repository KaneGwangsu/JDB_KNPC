// 연습 입력: 학년도 시작 전에 관리자만 이번 주일로 저장해 보고, 어떤 집계에도 들어가지 않는다.
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');

const START = '2027-01-03';
const DAY = '2026-12-27';
const C = '1학년 1반';
const ROWS = [
  { 구분: '학생', 이름: '가온', 학년: '1학년', 반: '1반', 담당교사: '김담임' },
  { 구분: '학생', 이름: '나래', 학년: '1학년', 반: '1반', 담당교사: '김담임' },
  { 구분: '행정교사', 이름: '이팀장', 학년: '', 반: '행정/찬양팀', 담당교사: '이팀장' },
];

function fresh() {
  const ctx = load(['src/Rules.gs', 'src/Stats.gs', 'src/Data.gs', 'src/Setup.gs', 'src/Auth.gs', 'src/Api.gs', 'src/AdminApi.gs', 'dev/fake-data.js']);
  const opts = { today: '2026-12-29', now: '2026-12-29 21:00', secrets: { ADMIN_PASSWORD: 'a1', VIEWER_PASSWORD: 'v1', ENTRY_PASSWORD: 'e1' } };
  ctx.DB_BACKEND = ctx.createFakeBackend({}, opts);
  ctx.writeSettings_({ 학년도: '2027', 시작주일: START });
  assert.deepEqual(plain(ctx.importRoster_(ROWS)).errors, []);
  ctx.opts = opts;
  ctx.T = { admin: ctx.adminLogin('a1').token, viewer: ctx.adminLogin('v1').token, member: ctx.adminLogin('e1').token };
  return ctx;
}
const members = (ctx, day) => plain(ctx.getClassSheet(ctx.T.admin, C, day || DAY)).members;
const entries = (list, 상태, more) => list.map(m => Object.assign({ 학생ID: m.학생ID, 상태, 사유: '' }, more));

test('연습 주일은 관리자에게만 알려 주고, 다른 열쇠로는 입력할 수 없다', () => {
  const ctx = fresh();
  assert.equal(ctx.getAppInfo(ctx.T.admin).practice, DAY);
  for (const t of [ctx.T.viewer, ctx.T.member]) {
    assert.equal(ctx.getAppInfo(t).practice, '');
    assert.throws(() => ctx.getClassSheet(t, C, DAY), /학년도 시작/);
    assert.throws(() => ctx.saveClassSheet(t, C, DAY, []), /학년도 시작/);
    assert.throws(() => ctx.clearPractice(t), { message: '다시 로그인해 주세요' });
  }
  assert.throws(() => ctx.getAllClassesSheet(ctx.T.viewer, DAY), /학년도 시작/);
  assert.throws(() => ctx.getClassSheet(ctx.T.admin, C, '2026-12-20'), /학년도 시작/);
});

test('새 명단이 나오고, 저장하면 다시 열었을 때 그대로 있다. 다시 저장해도 한 줄씩', () => {
  const ctx = fresh();
  const list = members(ctx);
  assert.deepEqual(list.map(m => m.이름), ['김담임', '가온', '나래']);
  ctx.saveClassSheet(ctx.T.admin, C, DAY, entries(list, '출석'));
  ctx.saveClassSheet(ctx.T.admin, C, DAY, entries(list, '결석'));
  assert.deepEqual(members(ctx).map(m => m.상태), ['결석', '결석', '결석']);
  assert.equal(ctx.readTable_('출석').length, 3);
});

test('전체 반 출석 체크도 연습할 수 있고, 담임이 저장한 칸은 건드리지 않는다', () => {
  const ctx = fresh();
  const list = members(ctx);
  ctx.saveClassSheet(ctx.T.admin, C, DAY, entries(list, '결석'));
  const all = plain(ctx.getAllClassesSheet(ctx.T.admin, DAY)).classes;
  const ids = all.flatMap(c => c.members.map(m => m.학생ID));
  assert.equal(ids.length, 4);
  const r = plain(ctx.saveBulkAttendance(ctx.T.admin, DAY, ids));
  assert.deepEqual([r.saved, r.skipped], [1, 3]);
});

test('연습 기록은 지우지 않아도 학년도가 시작된 뒤 어디에도 세지 않는다', () => {
  const ctx = fresh();
  const list = members(ctx);
  const kid = list.find(m => m.이름 === '가온').학생ID;
  ctx.saveClassSheet(ctx.T.admin, C, DAY, entries(list, '결석', { 사유: '병원', 예외: true }));
  ctx.opts.today = '2027-01-05';
  ctx.clearDashCache_();
  assert.equal(ctx.getAppInfo(ctx.T.admin).practice, '');
  const data = plain(ctx.getDashboardData(ctx.T.admin));
  assert.deepEqual(data.weeks, [START]);
  for (const p of data.roster) assert.ok(!(DAY in p) && !p.exceptions, p.name);
  assert.deepEqual(plain(ctx.getAbsenceReasons(ctx.T.admin)), []);
  assert.deepEqual(plain(ctx.getExceptionData(ctx.T.admin)).items, []);
  const real = members(ctx, START);
  assert.deepEqual(real.map(m => [m.상태, m.예외횟수, m.장기결석]), real.map(() => ['', 0, false]));
  assert.ok(real.some(m => m.학생ID === kid));
  assert.throws(() => ctx.saveClassSheet(ctx.T.admin, C, DAY, []), /학년도 시작/);
  assert.throws(() => ctx.clearPractice(ctx.T.admin), /연습 기록을 지울 수 없어요/);
});

test('연습 기록 지우기: 출석과 예외 이력만 지우고 명단은 그대로', () => {
  const ctx = fresh();
  const before = ctx.readTable_('변경이력').length;
  const list = members(ctx);
  ctx.saveClassSheet(ctx.T.admin, C, DAY, entries(list, '결석', { 사유: '병원', 예외: true }));
  assert.ok(ctx.readTable_('변경이력').length > before);
  assert.deepEqual(plain(ctx.clearPractice(ctx.T.admin)), { removed: 3 });
  assert.equal(ctx.readTable_('출석').length, 0);
  assert.equal(ctx.readTable_('변경이력').length, before);
  assert.deepEqual(members(ctx).map(m => [m.이름, m.상태]), [['김담임', ''], ['가온', ''], ['나래', '']]);
  assert.deepEqual(plain(ctx.clearPractice(ctx.T.admin)), { removed: 0 });
});

test('시작 전에도 첫 화면 비밀번호만으로 새 친구를 넣는다: 시작주일부터 실제 명단에', () => {
  const ctx = fresh();
  assert.throws(() => ctx.addNewFriend(ctx.T.member, C, DAY, '새친구', ''), /학년도 시작/);
  assert.throws(() => ctx.addNewFriend(ctx.T.member, C, '2027-01-10', '새친구', ''), /아직 오지 않은/);
  assert.throws(() => ctx.addNewFriend(ctx.T.member, '행정/찬양팀', START, '새친구', ''), /없는 반/);
  assert.throws(() => ctx.addNewFriend('', C, START, '새친구', ''), { message: '다시 로그인해 주세요' });
  ctx.addNewFriend(ctx.T.member, C, START, '새친구', '');
  const names = list => plain(list).members.map(m => m.이름);
  const want = ['김담임', '가온', '나래', '새친구'];
  assert.deepEqual(names(ctx.getClassPreview(ctx.T.member, C)), want);
  assert.deepEqual(members(ctx).map(m => m.이름), want);
  ctx.opts.today = '2027-01-03';
  assert.deepEqual(names(ctx.getClassSheet(ctx.T.member, C, START)), want);
});
