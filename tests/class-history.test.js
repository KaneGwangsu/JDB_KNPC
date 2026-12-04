const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const { asMember } = require('./helpers/member');
const { makeData, testData: d } = require('./helpers/dash-data');
const S = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs']);
const data = makeData();

function fresh() {
  const ctx = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs', 'src/Data.gs', 'src/Setup.gs', 'src/Auth.gs', 'src/Api.gs', 'src/AdminApi.gs', 'src/Router.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-10-24', now: '2026-10-24 15:00', secrets: { ADMIN_PASSWORD: 'pw1234' } });
  ctx.loadTestData_();
  return asMember(ctx);
}

test('classHistoryOf: 그 주일 그 반 학생만, 담임 없음, 그 주일까지의 주', () => {
  const h = plain(S.classHistoryOf(data, '1학년 1반', '2026-10-04'));
  const ids = d.students.filter(s => s.반 === '1학년 1반' && s.구분 === '학생').map(s => s.학생ID).sort();
  assert.deepEqual(h.roster.map(r => r.id).sort(), ids);
  assert.ok(h.roster.length > 0 && h.roster.every(r => r.role === '학생'));
  assert.equal(h.weeks[h.weeks.length - 1], '2026-10-04');
  assert.ok(h.weeks.every(w => w <= '2026-10-04'));
  assert.equal(h.시작주일, data.시작주일);
  assert.deepEqual(h.excluded, data.excluded);
});

test('classHistoryOf: 반을 옮긴 학생은 그 주일 소속 반에 나오고 모든 기록을 가진다', () => {
  const before = plain(S.classHistoryOf(data, '1학년 2반', '2026-09-13'));
  const after = plain(S.classHistoryOf(data, '1학년 3반', '2026-10-18'));
  assert.ok(before.roster.some(r => r.id === d.cases.moved));
  assert.ok(!plain(S.classHistoryOf(data, '1학년 2반', '2026-10-18')).roster.some(r => r.id === d.cases.moved));
  const moved = after.roster.find(r => r.id === d.cases.moved);
  assert.ok(moved);
  assert.ok(moved['2026-09-06'] === 0 || moved['2026-09-06'] === 1, '옮기기 전 기록도 있다');
});

test('getClassHistory: 열쇠·반·주일을 확인하고 사유는 보내지 않는다', () => {
  const ctx = fresh();
  assert.throws(() => ctx.getClassHistory('', '1학년 1반', '2026-10-18'), { message: '다시 로그인해 주세요' });
  assert.throws(() => ctx.getClassHistory(ctx.memberToken, '9학년 9반', '2026-10-18'), /없는 반이에요/);
  assert.throws(() => ctx.getClassHistory(ctx.memberToken, '1학년 1반', '2026-10-17'), /주일 날짜가 아니에요/);
  const h = plain(ctx.getClassHistory(ctx.memberToken, '1학년 1반', '2026-10-18'));
  assert.ok(h.roster.length > 0);
  assert.ok(!JSON.stringify(h).includes('사유'));
  assert.equal(plain(ctx.handleApi_('getClassHistory', [ctx.memberToken, '1학년 1반', '2026-10-18'])).ok, true);
});
