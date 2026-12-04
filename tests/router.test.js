const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { load, plain } = require('./helpers/load');

function fresh() {
  const ctx = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs', 'src/Data.gs', 'src/Setup.gs', 'src/Auth.gs', 'src/Api.gs', 'src/AdminApi.gs', 'src/BoardApi.gs', 'src/Router.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-10-24', now: '2026-10-24 15:00', secrets: { ADMIN_PASSWORD: 'pw1234', ENTRY_PASSWORD: 'e1' } });
  ctx.loadTestData_();
  return ctx;
}

test('action으로 서버 함수를 부르고 결과를 돌려준다', () => {
  const ctx = fresh();
  const login = plain(ctx.handleApi_('adminLogin', ['e1']));
  assert.equal(login.ok, true);
  assert.equal(login.result.role, 'member');
  const info = plain(ctx.handleApiText_(JSON.stringify({ action: 'getAppInfo', args: [login.result.token] })));
  assert.equal(info.ok, true);
  assert.ok(info.result.classes.length > 0);
});

test('오류는 문구로, 모르는 요청·숨은 함수·메뉴 함수는 막는다', () => {
  const ctx = fresh();
  assert.deepEqual(plain(ctx.handleApi_('getAppInfo', [''])), { ok: false, error: '다시 로그인해 주세요' });
  for (const name of ['readTable_', 'loadTestData_', 'menuLoadTestData', 'doGet', 'nope', '']) {
    assert.equal(plain(ctx.handleApi_(name, [])).ok, false, name);
  }
  assert.deepEqual(plain(ctx.handleApiText_('not json')), { ok: false, error: '요청을 읽지 못했어요.' });
  assert.equal(ctx.DB_BACKEND.tables.학생.length > 0, true);
});

test('창구 목록 = 화면이 쓰는 서버 함수 전부 (진입점·메뉴 빼고)', () => {
  const ctx = fresh();
  const src = fs.readFileSync(path.join(__dirname, 'public-api.test.js'), 'utf8');
  const listText = src.slice(src.indexOf('const PUBLIC = ['), src.indexOf('];', src.indexOf('const PUBLIC = [')) + 1);
  const PUBLIC = eval(listText.replace('const PUBLIC = ', ''));
  const expected = PUBLIC.filter(n => !['doGet', 'doPost', 'include', 'onOpen'].includes(n) && !n.startsWith('menu')).sort();
  assert.deepEqual([...plain(ctx.API_ACTIONS)].sort(), expected);
});
