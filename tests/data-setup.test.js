const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');

function fresh(tables, opts) {
  const ctx = load(['src/Rules.gs', 'src/TestData.gs', 'src/Data.gs', 'src/Setup.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend(tables || {}, Object.assign({ today: '2026-10-24', now: '2026-10-24 15:00' }, opts));
  return ctx;
}

test('가짜 저장소: 쓰기, 고치기, 지우면 줄 번호가 당겨진다', () => {
  const ctx = fresh();
  ctx.appendRows_('집계제외주', [{ 날짜: '2026-08-02', 사유: 'a' }, { 날짜: '2026-08-09', 사유: 'b' }, { 날짜: '2026-08-16', 사유: 'c' }]);
  ctx.updateRows_('집계제외주', [{ _row: 3, 날짜: '2026-08-09', 사유: 'B' }]);
  ctx.deleteRows_('집계제외주', [2]);
  assert.deepEqual(plain(ctx.readTable_('집계제외주')), [{ _row: 2, 날짜: '2026-08-09', 사유: 'B' }, { _row: 3, 날짜: '2026-08-16', 사유: 'c' }]);
});
test('날짜 형식 셀도 글자 날짜로 읽는다', () => {
  const ctx = fresh({ 집계제외주: [{ 날짜: new Date(2026, 7, 2), 사유: '여름수련회' }] });
  assert.equal(ctx.readTable_('집계제외주')[0].날짜, '2026-08-02');
});
test('설정: 기본값과 쓰기', () => {
  const ctx = fresh();
  assert.deepEqual(plain(ctx.readSettings_()), { 학년도: '', 시작주일: '', 장기결석기준: 4, 등반기준: 3 });
  ctx.writeSettings_({ 학년도: '2026', 시작주일: '2026-01-04' });
  ctx.writeSettings_({ 등반기준: 4 });
  assert.deepEqual(plain(ctx.readSettings_()), { 학년도: '2026', 시작주일: '2026-01-04', 장기결석기준: 4, 등반기준: 4 });
  assert.deepEqual(plain(ctx.readTable_('설정')).map(r => r.항목), ['학년도', '시작주일', '등반기준']);
});
test('importRoster: 반·학생·이력을 채우고 출석을 비운다', () => {
  const ctx = fresh({ 설정: [{ 항목: '시작주일', 값: '2026-01-04' }], 출석: [{ 날짜: '2026-01-04', 학생ID: 'S0001', 상태: '출석' }], 집계제외주: [{ 날짜: '2026-08-02', 사유: '여름수련회' }] });
  const r = plain(ctx.importRoster_([
    { 구분: '학생', 이름: '강현성', 학년: '1학년', 반: '1반', 담당교사: '김형석', _row: 2 },
    { 구분: '행정교사', 이름: '정재현', 학년: '', 반: '행정팀', 담당교사: '정재현', _row: 3 },
  ]));
  assert.deepEqual(r, { errors: [], students: 3, classes: 2 });
  assert.deepEqual(plain(ctx.readTable_('학생')).map(s => s.학생ID), ['S0001', 'T0001', 'H0001']);
  assert.equal(ctx.readTable_('변경이력').length, 3);
  assert.equal(ctx.readTable_('변경이력')[0].처리일시, '2026-10-24 15:00');
  assert.equal(ctx.readTable_('출석').length, 0);
  assert.equal(ctx.readTable_('집계제외주').length, 1);
});
test('importRoster: 오류가 있으면 아무것도 바꾸지 않는다', () => {
  const ctx = fresh({ 학생: [{ 학생ID: 'S0001', 이름: '기존' }] });
  const r = plain(ctx.importRoster_([{ 구분: '학생', 이름: '', 학년: '1학년', 반: '1반', 담당교사: '김형석', _row: 2 }]));
  assert.deepEqual(r.errors, ['2번째 줄: 이름이 비어 있어요']);
  assert.equal(ctx.readTable_('학생')[0].이름, '기존');
});
test('loadTestData: 오늘 기준 8주 가짜 데이터를 넣는다', () => {
  const ctx = fresh();
  const r = plain(ctx.loadTestData_());
  const d = plain(ctx.buildTestData('2026-10-18', 8, 20261024));
  assert.deepEqual(r, { students: d.students.length, attendance: d.attendance.length });
  assert.equal(ctx.readSettings_().시작주일, '2026-08-30');
  assert.equal(ctx.readTable_('집계제외주')[0].날짜, '2026-10-04');
});

// 가짜 시트: 1행 열 이름과 서식 호출만 흉내 낸다.
function fakeSheet(header) {
  const sheet = { header: header.slice(), formats: [], bolds: [] };
  sheet.getLastColumn = () => sheet.header.length;
  sheet.getMaxRows = () => 1000;
  sheet.getRange = (row, col, rows, cols) => ({
    getValues: () => [sheet.header.slice(col - 1, col - 1 + cols)],
    setNumberFormat(f) { sheet.formats.push([col, f]); return this; },
    setValue(v) { sheet.header[col - 1] = v; return this; },
    setFontWeight(w) { sheet.bolds.push(col); return this; },
  });
  return sheet;
}
test('시트 처음 만들기: 이미 있는 탭에 빠진 열을 덧붙인다', () => {
  const ctx = fresh();
  const sheet = fakeSheet(['날짜', '학생ID', '이름', '반', '구분', '상태', '사유', '저장시각']);
  assert.deepEqual(plain(ctx.addMissingColumns_(sheet, ctx.TABLES.출석)), ['예외']);
  assert.equal(sheet.header[8], '예외');
  assert.deepEqual(sheet.formats, [[9, '@']]);
  assert.deepEqual(plain(ctx.addMissingColumns_(sheet, ctx.TABLES.출석)), []);
  assert.equal(sheet.header.length, 9);
});
