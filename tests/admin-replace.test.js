const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');

function fresh(opts) {
  const ctx = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs', 'src/Data.gs', 'src/Setup.gs', 'src/Auth.gs', 'src/Api.gs', 'src/AdminApi.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, Object.assign({ today: '2026-10-24', now: '2026-10-24 15:00', secrets: { ADMIN_PASSWORD: 'pw1234' } }, opts));
  ctx.loadTestData_();
  return ctx;
}
const token = ctx => ctx.adminLogin('pw1234').token;

const rows = [
  { 구분: '학생', 이름: '가', 학년: '1학년', 반: '1반', 담당교사: '김선생', _row: 2 },
  { 구분: '행정교사', 이름: '정팀장', 학년: '', 반: '행정팀', 담당교사: '정팀장', _row: 3 },
];
const settings = { 학년도: '2027', 시작주일: '2027-03-07' };

test('previewRoster: 인원과 오류, 아무것도 안 바뀜', () => {
  const ctx = fresh(); const T = token(ctx);
  const before = ctx.readTable_('학생').length;
  assert.deepEqual(plain(ctx.previewRoster(T, rows, settings)), { errors: [], counts: { 학생: 1, 행정교사: 1, 담임교사: 1, 반: 2 } });
  assert.deepEqual(plain(ctx.previewRoster(T, [Object.assign({}, rows[0], { 이름: '' })], settings)).errors, ['2번째 줄: 이름이 비어 있어요']);
  assert.deepEqual(plain(ctx.previewRoster(T, rows, { 학년도: '2027', 시작주일: '2027-03-08' })).errors, ['시작주일은 주일 날짜로 골라 주세요']);
  assert.equal(ctx.readTable_('학생').length, before);
});
test('previewRoster: 학년도 4자리, 열 이름 검사', () => {
  const ctx = fresh(); const T = token(ctx);
  assert.deepEqual(plain(ctx.previewRoster(T, rows, { 학년도: '27', 시작주일: '2027-03-07' })).errors, ['학년도를 4자리로 넣어 주세요']);
  const noTeacher = rows.map(r => { const c = Object.assign({}, r); delete c.담당교사; return c; });
  assert.equal(plain(ctx.previewRoster(T, noTeacher, settings)).errors.length, 1);
  assert.match(plain(ctx.previewRoster(T, noTeacher, settings)).errors[0], /담당교사/);
});
test('replaceRoster: 보관 복사 뒤 교체', () => {
  const ctx = fresh(); const T = token(ctx);
  const r = plain(ctx.replaceRoster(T, rows, settings));
  assert.equal(r.archiveUrl, 'https://example.test/archive/2026 출석부(보관)');
  assert.deepEqual(r.counts, { 학생: 1, 행정교사: 1, 담임교사: 1, 반: 2 });
  assert.deepEqual(plain(ctx.DB_BACKEND.copies), ['2026 출석부(보관)']);
  assert.deepEqual(plain(ctx.readTable_('학생').map(s => s.학생ID)), ['S0001', 'T0001', 'H0001']);
  assert.equal(ctx.readTable_('반').length, 2);
  assert.equal(ctx.readTable_('변경이력').length, 3);
  assert.equal(ctx.readTable_('출석').length, 0);
  assert.equal(ctx.readTable_('집계제외주').length, 0);
  assert.deepEqual([ctx.readSettings_().학년도, ctx.readSettings_().시작주일], ['2027', '2027-03-07']);
});
test('replaceRoster: 오류가 있으면 보관 복사도 하지 않고 멈춘다', () => {
  const ctx = fresh(); const T = token(ctx);
  const before = JSON.stringify(ctx.DB_BACKEND.tables);
  assert.throws(() => ctx.replaceRoster(T, [Object.assign({}, rows[0], { 이름: '' })], settings), { message: '2번째 줄: 이름이 비어 있어요' });
  assert.equal(JSON.stringify(ctx.DB_BACKEND.tables), before);
  assert.deepEqual(plain(ctx.DB_BACKEND.copies), []);
});
test('replaceRoster: 보관 복사가 실패하면 아무것도 바뀌지 않는다', () => {
  const ctx = fresh({ copyFails: true }); const T = token(ctx);
  const before = JSON.stringify(ctx.DB_BACKEND.tables);
  assert.throws(() => ctx.replaceRoster(T, rows, settings), { message: '보관 파일을 만들지 못해서 교체를 멈췄어요. 아무것도 바뀌지 않았어요.' });
  assert.equal(JSON.stringify(ctx.DB_BACKEND.tables), before);
});
test('명단 교체 함수도 열쇠가 필요하다', () => {
  const ctx = fresh();
  assert.throws(() => ctx.previewRoster('bad', rows, settings), { message: '다시 로그인해 주세요' });
  assert.throws(() => ctx.replaceRoster('bad', rows, settings), { message: '다시 로그인해 주세요' });
});
test('명단에 사람이 없으면 미리 확인도 교체도 막는다', () => {
  const ctx = fresh(); const T = token(ctx);
  const blank = [{ 구분: '', 이름: '', 학년: '', 반: '', 담당교사: '', _row: 2 }];
  assert.deepEqual(plain(ctx.previewRoster(T, blank, settings)).errors, ['명단에 사람이 없어요']);
  assert.deepEqual(plain(ctx.previewRoster(T, [], settings)).errors, ['명단에 사람이 없어요']);
  const before = JSON.stringify(ctx.DB_BACKEND.tables);
  assert.throws(() => ctx.replaceRoster(T, blank, settings), { message: '명단에 사람이 없어요' });
  assert.equal(JSON.stringify(ctx.DB_BACKEND.tables), before);
  assert.deepEqual(plain(ctx.DB_BACKEND.copies), []);
});
test('replaceRoster: 탭이 없으면 보관 복사 전에 멈추고 아무것도 바뀌지 않는다', () => {
  const ctx = fresh(); const T = token(ctx);
  delete ctx.DB_BACKEND.tables['집계제외주'];
  const before = JSON.stringify(ctx.DB_BACKEND.tables);
  assert.throws(() => ctx.replaceRoster(T, rows, settings), /집계제외주/);
  assert.equal(JSON.stringify(ctx.DB_BACKEND.tables), before);
  assert.deepEqual(plain(ctx.DB_BACKEND.copies), []);
});
test('replaceRoster: 보관 복사 뒤 쓰기가 멈추면 보관 주소를 알려 주고 대시보드 기억을 지운다', () => {
  const ctx = fresh(); const T = token(ctx);
  const gen = ctx.DB_BACKEND.cache['dash.gen'];
  const original = ctx.DB_BACKEND.replaceRows;
  ctx.DB_BACKEND.replaceRows = (name, records) => {
    if (name === '학생') throw new Error('시트 쓰기 실패');
    return original(name, records);
  };
  assert.throws(() => ctx.replaceRoster(T, rows, settings),
    { message: '명단 교체가 중간에 멈췄어요. 이전 자료는 보관 파일에 있어요: https://example.test/archive/2026 출석부(보관)' });
  assert.notEqual(ctx.DB_BACKEND.cache['dash.gen'], gen);
});
