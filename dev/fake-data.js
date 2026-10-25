// 메모리 가짜 저장소. 테스트(Node)와 화면 미리보기(브라우저)에서 Data.gs의 시트 저장소 대신 끼운다.
// Rules.gs(TABLES, normalizeCell)와 Data.gs(LOCK_BUSY_MESSAGE)가 먼저 올라와 있어야 한다.

function createFakeBackend(tables, opts) {
  var backend = { tables: {}, lockBusy: !!opts.lockBusy };
  Object.keys(TABLES).forEach(function (name) {
    backend.tables[name] = (tables[name] || []).map(function (r) { return Object.assign({}, r); });
  });

  function rowsOf(name) {
    if (!backend.tables[name]) throw new Error("'" + name + "' 탭이 없어요.");
    return backend.tables[name];
  }
  // 시트처럼 열 이름에 있는 값만, 글자로 남긴다.
  function asWritten(name, record) {
    var out = {};
    TABLES[name].forEach(function (h) {
      var v = record[h];
      out[h] = v === undefined || v === null ? '' : String(v);
    });
    return out;
  }

  backend.readTable = function (name) {
    var out = [];
    rowsOf(name).forEach(function (raw, i) {
      var rec = { _row: i + 2 };
      var empty = true;
      TABLES[name].forEach(function (h) {
        var v = normalizeCell(raw[h]);
        if (v !== '') empty = false;
        rec[h] = v;
      });
      if (!empty) out.push(rec);
    });
    return out;
  };
  backend.readHeader = function (name) {
    rowsOf(name);
    return TABLES[name].slice();
  };
  backend.appendRows = function (name, records) {
    var rows = rowsOf(name);
    records.forEach(function (r) { rows.push(asWritten(name, r)); });
  };
  backend.updateRows = function (name, records) {
    var rows = rowsOf(name);
    records.forEach(function (r) { rows[r._row - 2] = asWritten(name, r); });
  };
  backend.deleteRows = function (name, rowNumbers) {
    var rows = rowsOf(name);
    rowNumbers.slice().sort(function (a, b) { return b - a; }).forEach(function (n) { rows.splice(n - 2, 1); });
  };
  backend.replaceRows = function (name, records) {
    rowsOf(name);
    backend.tables[name] = records.map(function (r) { return asWritten(name, r); });
  };
  backend.withLock = function (fn) {
    if (backend.lockBusy) throw new Error(LOCK_BUSY_MESSAGE);
    return fn();
  };
  backend.todayKey = function () { return opts.today; };
  backend.nowStamp = function () { return opts.now; };

  // 비밀값(스크립트 속성)과 임시 저장소(CacheService) 흉내. 만료는 흉내 내지 않는다.
  var secrets = opts.secrets || {};
  var issued = 0;
  var has = function (obj, key) { return Object.prototype.hasOwnProperty.call(obj, key); };
  backend.cache = {};
  backend.getSecret = function (name) { return has(secrets, name) ? secrets[name] : null; };
  backend.cacheGet = function (key) { return has(backend.cache, key) ? backend.cache[key] : null; };
  backend.cachePut = function (key, value) { backend.cache[key] = String(value); };
  backend.cacheRemove = function (key) { delete backend.cache[key]; };
  backend.newToken = function () { issued += 1; return 'token-' + issued; };

  // 보관 복사(DriveApp) 흉내. opts.copyFails면 실패하고, 아니면 복사한 이름을 copies에 남긴다.
  backend.copies = [];
  backend.copySpreadsheet = function (name) {
    if (opts.copyFails) throw new Error('복사 실패');
    backend.copies.push(name);
    return 'https://example.test/archive/' + name;
  };
  return backend;
}
