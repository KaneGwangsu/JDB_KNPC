const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');

function fresh() {
  const ctx = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs', 'src/Data.gs', 'src/Setup.gs', 'src/Auth.gs', 'src/Api.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-10-24', now: '2026-10-24 15:00', secrets: { ADMIN_PASSWORD: 'pw1234' } });
  ctx.loadTestData_();
  return ctx;
}

test('getDashboardData는 펼친 데이터를 주고 사유는 없다', () => {
  const p = plain(fresh().getDashboardData());
  assert.equal(p.최근주일, '2026-10-18');
  assert.equal(p.기준시각, '2026-10-24 15:00');
  assert.ok(p.roster.length > 200);
  assert.deepEqual(p.excluded, [{ week: '2026-10-04', reason: '테스트 수련회' }]);
  assert.ok(!JSON.stringify(p).includes('병원'));
});
test('두 번째는 기억에서 주고, 저장하면 기억을 지운다', () => {
  const ctx = fresh();
  ctx.getDashboardData();
  let reads = 0;
  const orig = ctx.DB_BACKEND.readTable;
  ctx.DB_BACKEND.readTable = n => { reads++; return orig(n); };
  ctx.getDashboardData();
  assert.equal(reads, 0);
  const C = '3학년 6반';
  const ms = plain(ctx.getClassSheet(C, '2026-10-18')).members;
  ctx.saveClassSheet(C, '2026-10-18', ms.map(m => ({ 학생ID: m.학생ID, 상태: '출석', 사유: '' })));
  const after = plain(ctx.getDashboardData());
  assert.equal(after.roster.find(p => p.id === ms[0].학생ID)['2026-10-18'], 1);
});
test('큰 응답은 조각으로 나눠 기억하고, 조각이 빠지면 다시 읽는다', () => {
  const ctx = fresh();
  const len = JSON.stringify(ctx.getDashboardData()).length;
  assert.equal(ctx.DB_BACKEND.cache['dash.v1.n'], '1');
  ctx.DASH_CHUNK = Math.ceil(len / 3);
  ctx.clearDashCache_();
  const first = JSON.stringify(ctx.getDashboardData());
  assert.equal(ctx.DB_BACKEND.cache['dash.v1.n'], '3');
  delete ctx.DB_BACKEND.cache['dash.v1.1'];
  assert.equal(JSON.stringify(ctx.getDashboardData()), first);
  ctx.DASH_CHUNK = 100;
  ctx.clearDashCache_();
  ctx.getDashboardData();
  assert.equal(ctx.DB_BACKEND.cache['dash.v1.n'], undefined);
});
test('테스트 데이터를 다시 만들면 기억을 지운다', () => {
  const ctx = fresh();
  ctx.getDashboardData();
  ctx.loadTestData_();
  assert.equal(ctx.DB_BACKEND.cache['dash.v1.n'], undefined);
});
test('getAbsenceReasons는 열쇠가 맞을 때만', () => {
  const ctx = fresh();
  assert.throws(() => ctx.getAbsenceReasons(''), { message: '다시 로그인해 주세요' });
  assert.throws(() => ctx.getAbsenceReasons('token-999'), { message: '다시 로그인해 주세요' });
  const { token } = ctx.adminLogin('pw1234');
  const list = plain(ctx.getAbsenceReasons(token));
  assert.ok(list.some(r => r.reason === '<b>병원</b> & "검사"'));
});
