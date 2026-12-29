// 웹앱에서는 이름이 _로 끝나지 않는 서버 함수를 누구나 google.script.run으로 부를 수 있다.
// 화면이 쓰는 함수와 시트 메뉴 함수만 공개하고, 저장소·설정 함수는 모두 _로 숨긴다.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
const PUBLIC = ['doGet', 'doPost', 'include', 'onOpen', 'menuSetup', 'menuImportRoster', 'menuLoadTestData', 'getAppInfo', 'getClassSheet', 'saveClassSheet', 'adminLogin', 'getDashboardData', 'getAbsenceReasons', 'getAllClassesSheet', 'saveBulkAttendance', 'addNewFriend',
  'getAdminData', 'adminAddPerson', 'adminMovePerson', 'adminRemovePerson', 'adminRestorePerson', 'adminRenamePerson',
  'getExceptionData', 'setException', 'addExcludedWeek', 'removeExcludedWeek', 'previewRoster', 'replaceRoster',
  'getBoardData', 'getBoardPhotos', 'getBoardFile', 'saveBoardPost', 'deleteBoardPost', 'getClassHistory', 'getClassPreview', 'clearPractice'];
// 시트·저장소를 건드리지 않는 순수 함수 파일. 공개돼도 받은 값으로 계산만 한다.
const PURE_FILES = ['Rules.gs', 'TestData.gs', 'Stats.gs'];

const read = file => fs.readFileSync(path.join(SRC, file), 'utf8');
const topLevelFunctions = file => [...read(file).matchAll(/^function (\w+)\s*\(/gm)].map(m => m[1]);

test('웹에서 부를 수 있는 서버 함수는 정해진 것뿐이다', () => {
  const files = fs.readdirSync(SRC).filter(f => f.endsWith('.gs') && !PURE_FILES.includes(f));
  const exposed = files.flatMap(topLevelFunctions).filter(n => !n.endsWith('_')).sort();
  assert.deepEqual(exposed, [...PUBLIC].sort());
});
test('순수 함수 파일은 시트·저장소를 건드리지 않는다', () => {
  for (const f of PURE_FILES) {
    assert.ok(!/\b(SpreadsheetApp|PropertiesService|CacheService|LockService|readTable_|appendRows_|updateRows_|deleteRows_|replaceRows_|writeSettings_)\b/.test(read(f)), f);
  }
});
test('시트 메뉴 함수는 맨 먼저 시트 화면을 잡는다 (웹에서 부르면 아무것도 하기 전에 멈춤)', () => {
  const menus = [...read('Setup.gs').matchAll(/^function (menu\w+)\(\) \{\n([^\n]*)/gm)];
  assert.equal(menus.length, 3);
  for (const m of menus) assert.match(m[2], /SpreadsheetApp\.getUi\(\)/, m[1]);
});
