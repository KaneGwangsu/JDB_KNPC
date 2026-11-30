// 시트 읽기·쓰기. 다른 파일은 여기 있는 함수만 쓴다.
// 실제로는 구글 시트를 쓰고, 테스트와 화면 미리보기에서는 가짜 저장소(dev/fake-data.js)를 끼운다.
// 함수 이름 끝의 _는 웹 화면(google.script.run)에서 부를 수 없게 막는 표시다. 지우지 말 것.

var DB_BACKEND = null;
var LOCK_BUSY_MESSAGE = '다른 선생님이 저장 중이에요. 잠시 후 다시 눌러 주세요.';
var SETTING_ORDER = ['학년도', '시작주일', '장기결석기준', '등반기준'];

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
function setSecret_(name, value) { return backend_().setSecret(name, value); }
function nowMs_() { return backend_().nowMs(); }
// HMAC-SHA256 서명 (웹에 안전한 base64)
function sign_(text, key) { return backend_().sign(text, key); }
function cacheGet_(key) { return backend_().cacheGet(key); }
function cachePut_(key, value, seconds) { return backend_().cachePut(key, value, seconds); }
function cacheRemove_(key) { return backend_().cacheRemove(key); }
function newToken_() { return backend_().newToken(); }
// 지금 스프레드시트 파일을 같은 폴더에 복사하고 복사본 주소를 돌려준다 (명단 교체 전 보관용).
function copySpreadsheet_(name) { return backend_().copySpreadsheet(name); }
// 게시판 사진·첨부 파일: 드라이브 폴더에 저장·읽기·휴지통. data는 base64 글자.
function savePhoto_(data, mime, name) { return backend_().savePhoto(data, mime, name); }
function readPhoto_(id) { return backend_().readPhoto(id); }
function trashPhoto_(id) { return backend_().trashPhoto(id); }

// ── 대시보드 서버 기억 ───────────────────────────────
// getDashboardData 결과를 5분 기억한다. 한 칸에 100KB까지라 조각으로 나눠 넣는다.
// 한글은 한 글자가 3바이트라 조각은 3만 자로 자른다. 조각 수는 마지막에 쓰고 처음에 읽는다.
// 저장할 때마다 세대(dash.gen)를 바꾼다. 기억은 시트를 읽기 전의 세대 이름으로 넣으므로,
// 읽는 사이에 저장이 끼어들면 그 결과는 다시 쓰이지 않는다.
// 기억은 빠르게 하려는 것뿐이라, 기억 쪽 오류는 삼키고 시트에서 읽는다.

var DASH_CACHE_KEY = 'dash.v1';
var DASH_GEN_KEY = 'dash.gen';
var DASH_CACHE_SECONDS = 300;
var DASH_GEN_SECONDS = 21600;
var DASH_CHUNK = 30000;
var DASH_MAX_CHUNKS = 15;

function safeCacheGet_(key) {
  try { return cacheGet_(key); } catch (e) { return null; }
}

function safeCachePut_(key, value, seconds) {
  try { cachePut_(key, value, seconds); return true; } catch (e) { return false; }
}

// 지금 세대. 없으면 새로 만든다.
function dashGen_() {
  var gen = safeCacheGet_(DASH_GEN_KEY);
  if (gen) return gen;
  gen = newToken_();
  safeCachePut_(DASH_GEN_KEY, gen, DASH_GEN_SECONDS);
  return gen;
}

function readDashCache_(gen) {
  var base = DASH_CACHE_KEY + '.' + gen;
  var n = Number(safeCacheGet_(base + '.n'));
  if (!n) return null;
  var text = '';
  for (var i = 0; i < n; i++) {
    var part = safeCacheGet_(base + '.' + i);
    if (part === null || part === undefined) return null;
    text += part;
  }
  try { return JSON.parse(text); } catch (e) { return null; }
}

function writeDashCache_(gen, json) {
  var base = DASH_CACHE_KEY + '.' + gen;
  var n = Math.ceil(json.length / DASH_CHUNK);
  if (n > DASH_MAX_CHUNKS) return;
  for (var i = 0; i < n; i++) {
    if (!safeCachePut_(base + '.' + i, json.slice(i * DASH_CHUNK, (i + 1) * DASH_CHUNK), DASH_CACHE_SECONDS)) return;
  }
  safeCachePut_(base + '.n', String(n), DASH_CACHE_SECONDS);
}

// 세대를 바꿔 지금까지의 기억을 못 쓰게 한다. 시트 쓰기가 반영된 뒤(잠금 밖)에 부른다.
function clearDashCache_() {
  safeCachePut_(DASH_GEN_KEY, newToken_(), DASH_GEN_SECONDS);
}

function readSettings_() {
  var values = {};
  readTable_('설정').forEach(function (r) { values[r.항목] = r.값; });
  return {
    학년도: values.학년도 || '',
    시작주일: values.시작주일 || '',
    장기결석기준: Number(values.장기결석기준) || 4,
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
    setSecret: function (name, value) { PropertiesService.getScriptProperties().setProperty(name, value); },
    nowMs: function () { return Date.now(); },
    sign: function (text, key) {
      return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, key, Utilities.Charset.UTF_8)).replace(/=+$/, '');
    },
    cacheGet: function (key) { return CacheService.getScriptCache().get(key); },
    cachePut: function (key, value, seconds) { CacheService.getScriptCache().put(key, value, seconds); },
    cacheRemove: function (key) { CacheService.getScriptCache().remove(key); },
    newToken: function () { return Utilities.getUuid(); },
    // 사진 폴더는 스프레드시트와 같은 폴더에 한 번 만들고 BOARD_FOLDER_ID에 적어 둔다. 공유 설정은 바꾸지 않는다(나만 보기).
    savePhoto: function (data, mime, name) {
      var props = PropertiesService.getScriptProperties();
      var folder = null;
      var folderId = props.getProperty('BOARD_FOLDER_ID');
      if (folderId) {
        try { folder = DriveApp.getFolderById(folderId); } catch (e) { folder = null; }
      }
      if (!folder) {
        var parents = DriveApp.getFileById(ss.getId()).getParents();
        var parent = parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
        folder = parent.createFolder('출석부 게시판 첨부');
        props.setProperty('BOARD_FOLDER_ID', folder.getId());
      }
      return folder.createFile(Utilities.newBlob(Utilities.base64Decode(data), mime, name)).getId();
    },
    readPhoto: function (id) {
      var blob = DriveApp.getFileById(id).getBlob();
      return { mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
    },
    trashPhoto: function (id) {
      try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* 이미 없으면 그만 */ }
    },
    copySpreadsheet: function (name) {
      var file = DriveApp.getFileById(ss.getId());
      var parents = file.getParents();
      var copy = parents.hasNext() ? file.makeCopy(name, parents.next()) : file.makeCopy(name);
      return copy.getUrl();
    },
  };
}
