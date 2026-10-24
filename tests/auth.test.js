const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');

function fresh(secrets) {
  const ctx = load(['src/Rules.gs', 'src/Data.gs', 'src/Auth.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-10-24', now: '2026-10-24 15:00', secrets: secrets || {} });
  return ctx;
}
const LOCKED = '비밀번호를 5번 틀려서 10분 동안 막혔어요. 잠시 후 다시 해 주세요.';

test('비밀번호가 설정되지 않았으면 알려 준다', () => {
  assert.throws(() => fresh().adminLogin('x'), { message: '관리자 비밀번호가 아직 설정되지 않았어요. 배포 안내 문서를 봐 주세요.' });
});
test('맞으면 열쇠를 주고, 열쇠로 관리자인지 안다', () => {
  const ctx = fresh({ ADMIN_PASSWORD: 'pw1234' });
  assert.deepEqual(plain(ctx.adminLogin(' pw1234 ')), { token: 'token-1' });
  assert.equal(ctx.isAdminToken_('token-1'), true);
  assert.equal(ctx.isAdminToken_('token-9'), false);
  assert.equal(ctx.isAdminToken_(''), false);
  assert.equal(ctx.isAdminToken_(null), false);
});
test('틀리면 알려 주고, 5번째에 잠긴다', () => {
  const ctx = fresh({ ADMIN_PASSWORD: 'pw1234' });
  for (let i = 0; i < 4; i++) assert.throws(() => ctx.adminLogin('nope'), { message: '비밀번호가 맞지 않아요.' });
  assert.throws(() => ctx.adminLogin('nope'), { message: LOCKED });
  assert.throws(() => ctx.adminLogin('pw1234'), { message: LOCKED });
  delete ctx.DB_BACKEND.cache['login-lock'];
  delete ctx.DB_BACKEND.cache['login-fail'];
  assert.deepEqual(plain(ctx.adminLogin('pw1234')), { token: 'token-1' });
});
test('맞게 넣으면 틀린 횟수가 처음부터 다시 센다', () => {
  const ctx = fresh({ ADMIN_PASSWORD: 'pw1234' });
  for (let i = 0; i < 4; i++) assert.throws(() => ctx.adminLogin('nope'));
  ctx.adminLogin('pw1234');
  for (let i = 0; i < 4; i++) assert.throws(() => ctx.adminLogin('nope'), { message: '비밀번호가 맞지 않아요.' });
});
