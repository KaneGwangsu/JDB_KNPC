// 구글 시트 저장소를 Apps Script 서비스 흉내로 확인한다 (실제 시트는 배포 뒤에만 볼 수 있음).
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');

function stubbed() {
  const calls = [];
  const range = {
    setNumberFormat() { return range; },
    setValues(v) { calls.push(['setValues', v]); return range; },
    getValues() { return [['날짜', '사유']]; },
    clearContent() { return range; },
  };
  const sheet = {
    getLastColumn: () => 2, getLastRow: () => 1, getMaxColumns: () => 2,
    getRange: () => range, getDataRange: () => range, deleteRow() {},
  };
  const ctx = load(['src/Rules.gs', 'src/Data.gs'], {
    SpreadsheetApp: { getActiveSpreadsheet: () => ({ getSheetByName: () => sheet }), flush: () => calls.push(['flush']) },
    LockService: { getScriptLock: () => ({ tryLock: () => true, releaseLock: () => calls.push(['release']) }) },
  });
  ctx.DB_BACKEND = ctx.createSheetBackend_();
  return { ctx, calls };
}

test('잠금을 풀기 전에 시트 쓰기를 내보낸다 (다음 저장이 덜 쓴 시트를 읽지 않게)', () => {
  const { ctx, calls } = stubbed();
  ctx.withLock_(() => calls.push(['work']));
  assert.deepEqual(calls.map(c => c[0]), ['work', 'flush', 'release']);
  calls.length = 0;
  assert.throws(() => ctx.withLock_(() => { throw new Error('실패'); }), /실패/);
  assert.deepEqual(calls.map(c => c[0]), ['flush', 'release']);
});
test('=로 시작하는 값은 수식이 되지 않게 글자로 쓴다', () => {
  const { ctx, calls } = stubbed();
  ctx.appendRows_('집계제외주', [{ 날짜: '2026-08-02', 사유: '=IMAGE("http://x")' }, { 날짜: '2026-08-09', 사유: '1+1=2' }]);
  assert.deepEqual(plain(calls.find(c => c[0] === 'setValues')[1]), [['2026-08-02', '\'=IMAGE("http://x")'], ['2026-08-09', '1+1=2']]);
});
