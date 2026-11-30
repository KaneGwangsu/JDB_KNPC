// 시트 준비, 명단 가져오기, 테스트 데이터 넣기. 시트 메뉴 "출석부"에서 부른다.

var TEST_DATA_SEED = 20261024;

// 명단 줄로 반·학생·변경이력을 새로 채우고 출석 기록을 비운다. 집계제외주는 그대로 둔다.
function importRoster_(rows) {
  var result = withLock_(function () {
    var start = readSettings_().시작주일;
    var built = buildRoster(rows, start, nowStamp_());
    if (built.errors.length) return { errors: built.errors, students: 0, classes: 0 };
    if (!isSundayKey(start)) {
      return { errors: ['설정 탭의 시작주일을 주일 날짜(예: 2026-01-04)로 적어 주세요'], students: 0, classes: 0 };
    }
    replaceRows_('반', built.classes);
    replaceRows_('학생', built.students);
    replaceRows_('변경이력', built.history);
    replaceRows_('출석', []);
    return { errors: [], students: built.students.length, classes: built.classes.length };
  });
  clearDashCache_();
  return result;
}

// 오늘 기준 지난 8주의 가짜 데이터로 모든 탭을 덮어쓴다.
function loadTestData_() {
  var result = withLock_(function () {
    var d = buildTestData(defaultSunday(todayKey_()), 8, TEST_DATA_SEED);
    writeSettings_(d.settings);
    replaceRows_('반', d.classes);
    replaceRows_('학생', d.students);
    replaceRows_('변경이력', d.history);
    replaceRows_('출석', d.attendance);
    replaceRows_('집계제외주', d.excluded);
    return { students: d.students.length, attendance: d.attendance.length };
  });
  clearDashCache_();
  return result;
}

// 이미 있는 탭에 빠진 열 이름을 1행 맨 끝에 덧붙인다. 덧붙인 열 이름을 돌려준다.
// 예전 버전으로 만든 시트에 새 열(예: 출석 탭의 예외)을 더할 때 쓴다.
function addMissingColumns_(sheet, headers) {
  var lastCol = sheet.getLastColumn();
  var have = lastCol === 0 ? [] : sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(normalizeCell);
  var added = [];
  headers.forEach(function (h) {
    if (have.indexOf(h) >= 0) return;
    var col = lastCol + added.length + 1;
    sheet.getRange(1, col, sheet.getMaxRows(), 1).setNumberFormat('@');
    sheet.getRange(1, col).setValue(h).setFontWeight('bold');
    added.push(h);
  });
  return added;
}

// 없는 탭만 만들고 열 이름을 쓴다. 이미 있는 데이터는 건드리지 않는다. 있는 탭에 빠진 열은 덧붙인다. 알릴 말을 돌려준다.
function setupSheets_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone('Asia/Seoul');
  var notes = [];
  Object.keys(TABLES).forEach(function (name) {
    var existing = ss.getSheetByName(name);
    if (existing) {
      var added = addMissingColumns_(existing, TABLES[name]);
      if (added.length) notes.push("'" + name + "' 탭에 " + added.join(', ') + ' 열을 더했어요.');
      return;
    }
    var sheet = ss.insertSheet(name);
    var headers = TABLES[name];
    sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).setNumberFormat('@');
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  });
  ['시트1', 'Sheet1'].forEach(function (name) {
    var sheet = ss.getSheetByName(name);
    if (sheet && sheet.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sheet);
  });
  if (readTable_('게시판').length === 0) appendRows_('게시판', DEFAULT_BOARDS);
  if (readTable_('설정').length === 0) {
    var year = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy');
    writeSettings_({ 학년도: year, 시작주일: sundaysBetween(year + '-01-01', year + '-01-07')[0], 장기결석기준: 4, 등반기준: 3 });
  }
  var warnings = notes;
  if (Session.getScriptTimeZone() !== 'Asia/Seoul') {
    warnings.push('Apps Script 프로젝트 설정에서 시간대를 서울로 바꿔 주세요.');
  }
  return warnings;
}

function errorSummary_(errors) {
  var shown = errors.slice(0, 10).join('\n');
  return errors.length > 10 ? shown + '\n외 ' + (errors.length - 10) + '개' : shown;
}

// 메뉴 함수는 웹 화면에서도 부를 수 있으므로, 맨 먼저 시트 화면을 잡아 웹에서는 아무것도 하기 전에 멈추게 한다.
function menuSetup() {
  var ui = SpreadsheetApp.getUi();
  var warnings = setupSheets_();
  ui.alert(['시트 준비가 끝났어요.'].concat(warnings).join('\n\n'));
}

function menuImportRoster() {
  var ui = SpreadsheetApp.getUi();
  var headerErrors = validateRosterHeader(readHeader_('명단붙여넣기'));
  if (headerErrors.length) {
    ui.alert(errorSummary_(headerErrors));
    return;
  }
  var count = readTable_('출석').length;
  var answer = ui.alert('명단 가져오기',
    '학생·반·출석·변경이력 탭을 비우고 새 명단을 넣어요. 출석 기록 ' + count + '줄도 지워져요. 계속할까요?',
    ui.ButtonSet.YES_NO);
  if (answer !== ui.Button.YES) return;
  var result = importRoster_(readTable_('명단붙여넣기'));
  if (result.errors.length) {
    ui.alert(errorSummary_(result.errors));
    return;
  }
  ui.alert('명단을 넣었어요: ' + result.students + '명, 반 ' + result.classes + '개');
}

function menuLoadTestData() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.alert('테스트 데이터 만들기',
    '테스트 데이터로 모든 탭을 덮어써요. 진짜 명단이 있다면 지워져요. 계속할까요?',
    ui.ButtonSet.YES_NO);
  if (answer !== ui.Button.YES) return;
  var result = loadTestData_();
  ui.alert('테스트 데이터를 넣었어요: ' + result.students + '명, 출석 ' + result.attendance + '줄');
}
