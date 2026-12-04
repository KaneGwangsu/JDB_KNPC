// 웹앱 진입점과 시트 메뉴.

var PAGES = ['attendance', 'board', 'dashboard', 'admin'];

// 링크 뒤의 ?page= 값으로 화면을 고른다. 없거나 모르는 값이면 출석 입력.
// ?action= 이 있으면 화면 대신 JSON 창구(Router.gs)로 답한다.
function doGet(e) {
  if (e && e.parameter && e.parameter.action) return apiGet_(e.parameter);
  var asked = e && e.parameter ? e.parameter.page : '';
  var template = HtmlService.createTemplateFromFile('Index');
  template.page = PAGES.indexOf(asked) >= 0 ? asked : 'attendance';
  template.baseUrl = ScriptApp.getService().getUrl();
  // HtmlService는 HTML 안의 viewport 태그를 무시하므로 여기서 붙여야 휴대폰 글자가 작아지지 않는다.
  return template.evaluate()
    .setTitle('중등부 출석부')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('출석부')
    .addItem('시트 처음 만들기', 'menuSetup')
    .addItem('명단 가져오기', 'menuImportRoster')
    .addItem('테스트 데이터 만들기', 'menuLoadTestData')
    .addToUi();
}
