const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const { asMember } = require('./helpers/member');

function fresh() {
  const ctx = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs', 'src/Data.gs', 'src/Setup.gs', 'src/Auth.gs', 'src/Api.gs', 'src/AdminApi.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-10-24', now: '2026-10-24 15:00', secrets: { ADMIN_PASSWORD: 'pw1234', VIEWER_PASSWORD: 'view1234' } });
  ctx.loadTestData_();
  return asMember(ctx);
}
// 대시보드는 열람 이상 열쇠가 있어야 열린다. 한 번 받은 열쇠를 다시 쓴다.
const T = ctx => ctx._token || (ctx._token = ctx.adminLogin('pw1234').token);

test('getDashboardData는 펼친 데이터를 주고 사유는 없다', () => {
  const p = (c => plain(c.getDashboardData(T(c))))(fresh());
  assert.equal(p.최근주일, '2026-10-18');
  assert.equal(p.기준시각, '2026-10-24 15:00');
  assert.ok(p.roster.length > 200);
  assert.deepEqual(p.excluded, [{ week: '2026-10-04', reason: '테스트 수련회' }]);
  assert.ok(!JSON.stringify(p).includes('병원'));
});
test('두 번째는 기억에서 주고, 저장하면 기억을 지운다', () => {
  const ctx = fresh();
  ctx.getDashboardData(T(ctx));
  let reads = 0;
  const orig = ctx.DB_BACKEND.readTable;
  ctx.DB_BACKEND.readTable = n => { reads++; return orig(n); };
  ctx.getDashboardData(T(ctx));
  assert.equal(reads, 0);
  const C = '3학년 6반';
  const ms = plain(ctx.getClassSheet(C, '2026-10-18')).members;
  ctx.saveClassSheet(C, '2026-10-18', ms.map(m => ({ 학생ID: m.학생ID, 상태: '출석', 사유: '' })));
  const after = plain(ctx.getDashboardData(T(ctx)));
  assert.equal(after.roster.find(p => p.id === ms[0].학생ID)['2026-10-18'], 1);
});
test('큰 응답은 조각으로 나눠 기억하고, 조각이 빠지면 다시 읽는다', () => {
  const ctx = fresh();
  const key = () => 'dash.v1.' + ctx.DB_BACKEND.cache['dash.gen'];
  const len = JSON.stringify(ctx.getDashboardData(T(ctx))).length;
  ctx.DASH_CHUNK = Math.ceil(len / 3);
  ctx.clearDashCache_();
  const first = JSON.stringify(ctx.getDashboardData(T(ctx)));
  assert.equal(ctx.DB_BACKEND.cache[key() + '.n'], '3');
  delete ctx.DB_BACKEND.cache[key() + '.1'];
  assert.equal(JSON.stringify(ctx.getDashboardData(T(ctx))), first);
  ctx.DASH_CHUNK = 10;
  ctx.clearDashCache_();
  ctx.getDashboardData(T(ctx));
  assert.equal(ctx.DB_BACKEND.cache[key() + '.n'], undefined);
});
test('테스트 데이터를 다시 만들면 기억을 지운다', () => {
  const ctx = fresh();
  ctx.getDashboardData(T(ctx));
  const gen = ctx.DB_BACKEND.cache['dash.gen'];
  ctx.loadTestData_();
  assert.notEqual(ctx.DB_BACKEND.cache['dash.gen'], gen);
  let reads = 0;
  const orig = ctx.DB_BACKEND.readTable;
  ctx.DB_BACKEND.readTable = n => { reads++; return orig(n); };
  ctx.getDashboardData(T(ctx));
  assert.ok(reads > 0);
});
test('getAbsenceReasons는 열쇠가 맞을 때만', () => {
  const ctx = fresh();
  assert.throws(() => ctx.getAbsenceReasons(''), { message: '다시 로그인해 주세요' });
  assert.throws(() => ctx.getAbsenceReasons('token-999'), { message: '다시 로그인해 주세요' });
  const { token } = ctx.adminLogin('pw1234');
  const list = plain(ctx.getAbsenceReasons(token));
  assert.ok(list.some(r => r.reason === '<b>병원</b> & "검사"'));
});
test('기억에 넣다가 실패해도 데이터는 준다', () => {
  const ctx = fresh();
  T(ctx);
  ctx.DB_BACKEND.cachePut = () => { throw new Error('Argument too large: value'); };
  const p = plain(ctx.getDashboardData(T(ctx)));
  assert.equal(p.최근주일, '2026-10-18');
});
test('기억에서 읽다가 실패해도 시트에서 읽는다', () => {
  const ctx = fresh();
  ctx.getDashboardData(T(ctx));
  const get = ctx.DB_BACKEND.cacheGet;
  ctx.DB_BACKEND.cacheGet = k => { if (/^dash\./.test(k)) throw new Error('Service error'); return get(k); };
  assert.equal(plain(ctx.getDashboardData(T(ctx))).최근주일, '2026-10-18');
});
test('조각은 글자가 모두 3바이트여도 100KB를 넘지 않는다', () => {
  assert.ok(fresh().DASH_CHUNK * 3 <= 100000);
});
test('시트를 읽는 사이에 저장되면 옛 결과를 기억에서 주지 않는다', () => {
  const ctx = fresh();
  const C = '3학년 6반';
  const ms = plain(ctx.getClassSheet(C, '2026-10-18')).members;
  const orig = ctx.DB_BACKEND.readTable;
  let saved = false;
  ctx.DB_BACKEND.readTable = n => {
    if (n === '출석' && !saved) {
      saved = true;
      const rows = orig(n);
      ctx.DB_BACKEND.readTable = orig;
      ctx.saveClassSheet(C, '2026-10-18', ms.map(m => ({ 학생ID: m.학생ID, 상태: '출석', 사유: '' })));
      return rows;
    }
    return orig(n);
  };
  const stale = plain(ctx.getDashboardData(T(ctx)));
  assert.ok(!('2026-10-18' in stale.roster.find(p => p.id === ms[0].학생ID)));
  const fresh2 = plain(ctx.getDashboardData(T(ctx)));
  assert.equal(fresh2.roster.find(p => p.id === ms[0].학생ID)['2026-10-18'], 1);
});
test('저장 뒤 기억 무효화는 잠금(시트 반영)이 끝난 뒤에 한다', () => {
  const ctx = fresh();
  const events = [];
  const lock = ctx.DB_BACKEND.withLock;
  ctx.DB_BACKEND.withLock = fn => { try { return lock(fn); } finally { events.push('unlock'); } };
  const put = ctx.DB_BACKEND.cachePut;
  ctx.DB_BACKEND.cachePut = (k, v, s) => { if (k === 'dash.gen') events.push('gen'); return put(k, v, s); };
  const C = '3학년 6반';
  const ms = plain(ctx.getClassSheet(C, '2026-10-18')).members;
  ctx.saveClassSheet(C, '2026-10-18', ms.map(m => ({ 학생ID: m.학생ID, 상태: '출석', 사유: '' })));
  assert.deepEqual(events, ['unlock', 'gen']);
});
test('대시보드 데이터는 열쇠 없이는 주지 않는다', () => {
  const ctx = fresh();
  assert.throws(() => ctx.getDashboardData(), { message: '다시 로그인해 주세요' });
  assert.throws(() => ctx.getDashboardData('token-999'), { message: '다시 로그인해 주세요' });
});
test('열람용 열쇠로 대시보드와 사유를 보지만 관리자 일은 못 한다', () => {
  const ctx = fresh();
  const { token, role } = plain(ctx.adminLogin('view1234'));
  assert.equal(role, 'viewer');
  assert.equal(plain(ctx.getDashboardData(token)).최근주일, '2026-10-18');
  assert.ok(plain(ctx.getAbsenceReasons(token)).length > 0);
  assert.throws(() => ctx.getAdminData(token), { message: '다시 로그인해 주세요' });
  assert.throws(() => ctx.addExcludedWeek(token, '2026-10-11', '행사'), { message: '다시 로그인해 주세요' });
});
