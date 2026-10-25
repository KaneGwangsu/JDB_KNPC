// 시트 읽기·쓰기. 다른 파일은 여기 있는 함수만 쓴다.
// 실제로는 구글 시트를 쓰고, 테스트와 화면 미리보기에서는 가짜 저장소(dev/fake-data.js)를 끼운다.
// 함수 이름 끝의 _는 웹 화면(google.script.run)에서 부를 수 없게 막는 표시다. 지우지 말 것.

var DB_BACKEND = null;
var LOCK_BUSY_MESSAGE = '다른 선생님이 저장 중이에요. 잠시 후 다시 눌러 주세요.';
var SETTING_ORDER = ['학년도', '시작주일', '연속결석기준', '등반기준'];

function backend_() {
  if (!DB_BACKEND) DB_BACKEND = createSheetBackend_();
  return DB_BACKEND;
}

function readTable_(name) { return backend_().readTable(name); }
function readHeader_(name) { return backend_().readHeader(name); }
function appendRows_(name, records) { return backend_().appendRows(name, records); }
function updateRows_(name, records) { return backend_().updateRows(name, records); }
function deleteRows_(name, rowNumbers) { return backend_().deleteRows(name, rowNumbers); }
function replaceRows_(name, records) { return backend_().replaceRows(name, records); }
function withLock_(fn) { return backend_().withLock(fn); }
function todayKey_() { return backend_().todayKey(); }
function nowStamp_() { return backend_().nowStamp(); }
function getSecret_(name) { return backend_().getSecret(name); }
function cacheGet_(key) { return backend_().cacheGet(key); }
function cachePut_(key, value, seconds) { return backend_().cachePut(key, value, seconds); }
function cacheRemove_(key) { return backend_().cacheRemove(key); }
function newToken_() { return backend_().newToken(); }

// ── 대시보드 서버 기억 ───────────────────────────────
// getDashboardData 결과를 5분 기억한다. 한 칸에 100KB까지라 9만 자씩 나눠 넣고 조각 수를 따로 둔다.
// 조각 수를 마지막에 쓰고 처음에 읽으므로, 지울 때는 조각 수만 지우면 된다.

var DASH_CACHE_KEY = 'dash.v1';
var DASH_CACHE_SECONDS = 300;
var DASH_CHUNK = 90000;
var DASH_MAX_CHUNKS = 9;

function readDashCache_() {
  var n = Number(cacheGet_(DASH_CACHE_KEY + '.n'));
  if (!n) return null;
  var text = '';
  for (var i = 0; i < n; i++) {
    var part = cacheGet_(DASH_CACHE_KEY + '.' + i);
    if (part === null || part === undefined) return null;
    text += part;
  }
  try { return JSON.parse(text); } catch (e) { return null; }
}

function writeDashCache_(json) {
  var n = Math.ceil(json.length / DASH_CHUNK);
  if (n > DASH_MAX_CHUNKS) return;
  for (var i = 0; i < n; i++) cachePut_(DASH_CACHE_KEY + '.' + i, json.slice(i * DASH_CHUNK, (i + 1) * DASH_CHUNK), DASH_CACHE_SECONDS);
  cachePut_(DASH_CACHE_KEY + '.n', String(n), DASH_CACHE_SECONDS);
}

function clearDashCache_() {
  cacheRemove_(DASH_CACHE_KEY + '.n');
}

function readSettings_() {
  var values = {};
  readTable_('설정').forEach(function (r) { values[r.항목] = r.값; });
  return {
    학년도: values.학년도 || '',
    시작주일: values.시작주일 || '',
    연속결석기준: Number(values.연속결석기준) || 3,
    등반기준: Number(values.등반기준) || 3,
  };
}

function writeSettings_(values) {
  var rows = readTable_('설정').map(function (r) { return { 항목: r.항목, 값: r.값 }; });
  Object.keys(values).forEach(function (key) {
    var row = rows.find(function (r) { return r.항목 === key; });
    if (row) row.값 = String(values[key]);
    else rows.push({ 항목: key, 값: String(values[key]) });
  });
  var rank = function (row, i) {
    var at = SETTING_ORDER.indexOf(row.항목);
    return (at < 0 ? SETTING_ORDER.length : at) * 1000 + i;
  };
  var ranked = rows.map(function (row, i) { return { row: row, rank: rank(row, i) }; });
  ranked.sort(function (a, b) { return a.rank - b.rank; });
  replaceRows_('설정', ranked.map(function (x) { return x.row; }));
}

// 구글 시트 저장소. 값은 모두 글자로 쓰고, 셀 서식도 글자(@)로 맞춰 날짜 자동 변환을 막는다.
// =로 시작하는 값은 앞에 '를 붙여 수식으로 실행되지 않게 한다 (시트에는 '가 보이지 않음).
function createSheetBackend_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  function sheetOf(name) {
    var sheet = ss.getSheetByName(name);
    if (!sheet) throw new Error("'" + name + "' 탭이 없어요. 시트 메뉴에서 \"출석부 → 시트 처음 만들기\"를 눌러 주세요.");
    return sheet;
  }
  function headerOf(sheet) {
    var lastCol = sheet.getLastColumn();
    if (lastCol === 0) return [];
    return sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(normalizeCell);
  }
  function toRow(headers, record) {
    return headers.map(function (h) {
      var v = record[h];
      var text = v === undefined || v === null ? '' : String(v);
      return text.charAt(0) === '=' ? "'" + text : text;
    });
  }
  function readTable(name) {
    var values = sheetOf(name).getDataRange().getValues();
    if (values.length < 2) return [];
    var headers = values[0].map(normalizeCell);
    var out = [];
    for (var i = 1; i < values.length; i++) {
      var rec = { _row: i + 1 };
      var empty = true;
      headers.forEach(function (h, c) {
        if (!h) return;
        var v = normalizeCell(values[i][c]);
        if (v !== '') empty = false;
        rec[h] = v;
      });
      if (!empty) out.push(rec);
    }
    return out;
  }
  function appendRows(name, records) {
    if (!records.length) return;
    var sheet = sheetOf(name);
    var headers = headerOf(sheet);
    sheet.getRange(sheet.getLastRow() + 1, 1, records.length, headers.length)
      .setNumberFormat('@')
      .setValues(records.map(function (r) { return toRow(headers, r); }));
  }
  function updateRows(name, records) {
    var sheet = sheetOf(name);
    var headers = headerOf(sheet);
    records.forEach(function (r) {
      sheet.getRange(r._row, 1, 1, headers.length).setNumberFormat('@').setValues([toRow(headers, r)]);
    });
  }
  function deleteRows(name, rowNumbers) {
    var sheet = sheetOf(name);
    rowNumbers.slice().sort(function (a, b) { return b - a; }).forEach(function (n) { sheet.deleteRow(n); });
  }
  function replaceRows(name, records) {
    var sheet = sheetOf(name);
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, sheet.getMaxColumns()).clearContent();
    appendRows(name, records);
  }
  function withLock(fn) {
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) throw new Error(LOCK_BUSY_MESSAGE);
    try {
      return fn();
    } finally {
      // 시트 쓰기는 모아 두었다가 나중에 반영되므로, 다음 저장이 읽기 전에 모두 내보낸다.
      SpreadsheetApp.flush();
      lock.releaseLock();
    }
  }

  return {
    readTable: readTable,
    readHeader: function (name) { return headerOf(sheetOf(name)); },
    appendRows: appendRows,
    updateRows: updateRows,
    deleteRows: deleteRows,
    replaceRows: replaceRows,
    withLock: withLock,
    todayKey: function () { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'); },
    nowStamp: function () { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'); },
    getSecret: function (name) { return PropertiesService.getScriptProperties().getProperty(name); },
    cacheGet: function (key) { return CacheService.getScriptCache().get(key); },
    cachePut: function (key, value, seconds) { CacheService.getScriptCache().put(key, value, seconds); },
    cacheRemove: function (key) { CacheService.getScriptCache().remove(key); },
    newToken: function () { return Utilities.getUuid(); },
  };
}
