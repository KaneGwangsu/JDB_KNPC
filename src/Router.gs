// JSON 창구 (PWA용). 화면 파일은 GitHub Pages에 두고, 서버는 이 창구로 데이터만 주고받는다.
// 요청: POST 본문(text/plain, CORS 사전 확인을 피하려고) = {"action":"getAppInfo","args":[열쇠, ...]}
//       또는 GET ?action=getAppInfo&args=["열쇠"] (args는 JSON 배열 글자)
// 응답: {"ok":true,"result":…} 또는 {"ok":false,"error":"알기 쉬운 문구"}
// 부를 수 있는 함수는 아래 목록뿐이다. 각 함수는 지금처럼 스스로 열쇠(비밀번호)를 확인한다.
// action이 없으면 doGet은 예전처럼 화면을 그린다(선생님들이 쓰는 기존 링크).

var API_ACTIONS = [
  'adminLogin',
  'getAppInfo', 'getClassSheet', 'saveClassSheet', 'addNewFriend', 'getClassHistory', 'getClassPreview', 'clearPractice',
  'getAllClassesSheet', 'saveBulkAttendance',
  'getDashboardData', 'getAbsenceReasons',
  'getAdminData', 'adminAddPerson', 'adminMovePerson', 'adminRemovePerson', 'adminRestorePerson', 'adminRenamePerson',
  'getExceptionData', 'setException', 'addExcludedWeek', 'removeExcludedWeek', 'previewRoster', 'replaceRoster',
  'getBoardData', 'getBoardPhotos', 'getBoardFile', 'saveBoardPost', 'deleteBoardPost',
];

// action 하나를 실행해 응답 모양으로. 오류는 문구만 돌려준다.
function handleApi_(action, args) {
  try {
    var name = String(action || '');
    if (API_ACTIONS.indexOf(name) < 0) throw new Error('모르는 요청이에요: ' + name);
    var fn = globalThis[name];
    if (typeof fn !== 'function') throw new Error('모르는 요청이에요: ' + name);
    var list = Array.isArray(args) ? args : [];
    var result = fn.apply(null, list);
    return { ok: true, result: result === undefined ? null : result };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
}

// POST 본문(JSON 글자) → 응답 모양
function handleApiText_(text) {
  var body;
  try { body = JSON.parse(String(text || '')); } catch (e) { return { ok: false, error: '요청을 읽지 못했어요.' }; }
  if (!body || typeof body !== 'object') return { ok: false, error: '요청을 읽지 못했어요.' };
  return handleApi_(body.action, body.args);
}

function apiOutput_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  return apiOutput_(handleApiText_(e && e.postData ? e.postData.contents : ''));
}

// GET ?action= 요청 (읽기 확인용). 화면은 POST를 쓴다.
function apiGet_(params) {
  var args;
  try { args = JSON.parse(params.args || '[]'); } catch (e) { return apiOutput_({ ok: false, error: '요청을 읽지 못했어요.' }); }
  return apiOutput_(handleApi_(params.action, args));
}
