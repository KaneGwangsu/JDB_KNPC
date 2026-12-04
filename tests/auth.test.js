const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');

function fresh(secrets) {
  const ctx = load(['src/Rules.gs', 'src/Data.gs', 'src/Auth.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-10-24', now: '2026-10-24 15:00', secrets: Object.assign({}, secrets) });
  return ctx;
}
const ALL = { ADMIN_PASSWORD: 'pw1234', VIEWER_PASSWORD: 'view1234', ENTRY_PASSWORD: 'entry1234' };
const LOCKED = '비밀번호를 30번 틀려서 10분 동안 막혔어요. 잠시 후 다시 해 주세요.';
const DAY = 86400000;

test('비밀번호가 하나도 설정되지 않았으면 알려 준다', () => {
  assert.throws(() => fresh().adminLogin('x'), { message: '비밀번호가 아직 설정되지 않았어요. 배포 안내 문서를 봐 주세요.' });
  assert.throws(() => fresh({ ADMIN_PASSWORD: '   ' }).adminLogin('x'), /아직 설정되지 않았어요/);
});

test('세 비밀번호는 각각 첫 화면·열람·관리자 열쇠를 준다', () => {
  const ctx = fresh(ALL);
  const member = plain(ctx.adminLogin(' entry1234 '));
  const viewer = plain(ctx.adminLogin('view1234'));
  const admin = plain(ctx.adminLogin('pw1234'));
  assert.deepEqual([member.role, viewer.role, admin.role], ['member', 'viewer', 'admin']);
  assert.deepEqual([ctx.isMemberToken_(member.token), ctx.isViewerToken_(member.token), ctx.isAdminToken_(member.token)], [true, false, false]);
  assert.deepEqual([ctx.isMemberToken_(viewer.token), ctx.isViewerToken_(viewer.token), ctx.isAdminToken_(viewer.token)], [true, true, false]);
  assert.deepEqual([ctx.isMemberToken_(admin.token), ctx.isViewerToken_(admin.token), ctx.isAdminToken_(admin.token)], [true, true, true]);
});

test('가짜·고친 열쇠는 통하지 않는다', () => {
  const ctx = fresh(ALL);
  const t = ctx.adminLogin('entry1234').token;
  const [, exp, sig] = t.split('.');
  for (const bad of ['', null, 'token-1', 'admin.' + exp + '.' + sig, 'member.' + exp + '.x' + sig, 'member.zzzzzzzzzz.' + sig, 'boss.' + exp + '.' + sig]) {
    assert.equal(ctx.isMemberToken_(bad), false, String(bad));
  }
});

test('열쇠는 400일 동안 쓰고, 그 역할의 비밀번호를 바꾸면 못 쓴다', () => {
  const ctx = fresh(ALL);
  const member = ctx.adminLogin('entry1234').token;
  const admin = ctx.adminLogin('pw1234').token;
  ctx.DB_BACKEND.clock += 399 * DAY;
  assert.equal(ctx.isMemberToken_(member), true);
  ctx.DB_BACKEND.secrets.ENTRY_PASSWORD = 'newpass';
  assert.equal(ctx.isMemberToken_(member), false);
  assert.equal(ctx.isAdminToken_(admin), true);
  ctx.DB_BACKEND.clock += 2 * DAY;
  assert.equal(ctx.isAdminToken_(admin), false);
});

test('서명 열쇠는 처음 로그인할 때 한 번 만든다', () => {
  const ctx = fresh(ALL);
  assert.equal(ctx.DB_BACKEND.secrets.TOKEN_SECRET, undefined);
  const t = ctx.adminLogin('entry1234').token;
  const secret = ctx.DB_BACKEND.secrets.TOKEN_SECRET;
  assert.ok(secret);
  ctx.adminLogin('view1234');
  assert.equal(ctx.DB_BACKEND.secrets.TOKEN_SECRET, secret);
  assert.equal(ctx.isMemberToken_(t), true);
});

test('비밀번호가 같으면 높은 역할로 본다', () => {
  assert.equal(plain(fresh({ ADMIN_PASSWORD: 'same', VIEWER_PASSWORD: 'same' }).adminLogin('same')).role, 'admin');
  assert.equal(plain(fresh({ VIEWER_PASSWORD: 'same', ENTRY_PASSWORD: 'same' }).adminLogin('same')).role, 'viewer');
});

test('틀리면 알려 주고, 30번째에 10분 동안 모두 잠긴다', () => {
  const ctx = fresh(ALL);
  for (let i = 0; i < 29; i++) assert.throws(() => ctx.adminLogin('nope'), { message: '비밀번호가 맞지 않아요.' });
  assert.throws(() => ctx.adminLogin('nope'), { message: LOCKED });
  assert.throws(() => ctx.adminLogin('entry1234'), { message: LOCKED });
  delete ctx.DB_BACKEND.cache['login-lock'];
  assert.equal(plain(ctx.adminLogin('entry1234')).role, 'member');
});

test('맞게 넣으면 틀린 횟수가 처음부터 다시 센다', () => {
  const ctx = fresh(ALL);
  for (let i = 0; i < 29; i++) assert.throws(() => ctx.adminLogin('nope'));
  ctx.adminLogin('entry1234');
  for (let i = 0; i < 29; i++) assert.throws(() => ctx.adminLogin('nope'), { message: '비밀번호가 맞지 않아요.' });
});

test('빈 비밀번호는 틀린 횟수에 세지 않는다', () => {
  const ctx = fresh(ALL);
  assert.throws(() => ctx.adminLogin('  '), { message: '비밀번호를 넣어 주세요.' });
  assert.equal(ctx.DB_BACKEND.cache['login-fail'], undefined);
});

test('틀린 횟수 세기는 잠금 안에서 하고, 맞는 비밀번호는 잠금을 기다리지 않는다 (동시 접속)', () => {
  const ctx = fresh(ALL);
  ctx.adminLogin('entry1234');
  ctx.DB_BACKEND.lockBusy = true;
  assert.throws(() => ctx.adminLogin('nope'), /잠시 후 다시/);
  assert.equal(ctx.DB_BACKEND.cache['login-fail'], undefined);
  assert.equal(plain(ctx.adminLogin('entry1234')).role, 'member');
});

test('열람용만 설정돼 있어도 열람 로그인은 된다', () => {
  const ctx = fresh({ VIEWER_PASSWORD: 'view1234' });
  assert.equal(plain(ctx.adminLogin('view1234')).role, 'viewer');
  assert.throws(() => ctx.adminLogin('nope'), { message: '비밀번호가 맞지 않아요.' });
});
