// 로그인. 비밀번호는 스크립트 속성에 둔다 (시트에는 두지 않음).
// ADMIN_PASSWORD: 관리자(대시보드 + 관리자 화면), VIEWER_PASSWORD: 열람(대시보드만, 결석 사유 포함).
// 맞으면 6시간 쓰는 임시 열쇠를 주고 열쇠마다 역할을 기억한다.
// 로그인이 없는 앱이라 누가 틀렸는지 알 수 없어서, 잠금은 전체에 건다.

var TOKEN_SECONDS = 21600;
var LOCK_SECONDS = 600;
var MAX_FAILURES = 5;
var LOCKED_MESSAGE = '비밀번호를 5번 틀려서 10분 동안 막혔어요. 잠시 후 다시 해 주세요.';

var ROLE_ADMIN = 'admin';
var ROLE_VIEWER = 'viewer';

function adminLogin(password) {
  var secret = normalizeCell(getSecret_('ADMIN_PASSWORD'));
  var viewer = normalizeCell(getSecret_('VIEWER_PASSWORD'));
  if (!secret && !viewer) throw new Error('관리자 비밀번호가 아직 설정되지 않았어요. 배포 안내 문서를 봐 주세요.');
  var given = normalizeCell(password);
  if (!given) throw new Error('비밀번호를 넣어 주세요.');
  // 잠금 확인과 틀린 횟수 세기를 한 번에 하나씩 해서, 동시에 여러 번 보내도 5번 제한을 넘지 못하게 한다.
  return withLock_(function () {
    if (cacheGet_('login-lock')) throw new Error(LOCKED_MESSAGE);
    // 두 비밀번호가 같으면 관리자로 본다.
    var role = secret && given === secret ? ROLE_ADMIN : (viewer && given === viewer ? ROLE_VIEWER : '');
    if (!role) {
      var failures = Number(cacheGet_('login-fail') || 0) + 1;
      if (failures >= MAX_FAILURES) {
        cacheRemove_('login-fail');
        cachePut_('login-lock', '1', LOCK_SECONDS);
        throw new Error(LOCKED_MESSAGE);
      }
      cachePut_('login-fail', String(failures), LOCK_SECONDS);
      throw new Error('비밀번호가 맞지 않아요.');
    }
    cacheRemove_('login-fail');
    var token = newToken_();
    cachePut_('token:' + token, role, TOKEN_SECONDS);
    return { token: token, role: role };
  });
}

function tokenRole_(token) {
  if (!token) return '';
  var role = cacheGet_('token:' + token);
  // 예전 열쇠는 '1'로 저장돼 있었다 (관리자 비밀번호 하나뿐이던 때).
  return role === '1' ? ROLE_ADMIN : (role || '');
}

// 관리자 화면 함수용
function isAdminToken_(token) {
  return tokenRole_(token) === ROLE_ADMIN;
}

// 대시보드와 결석 사유용: 관리자 또는 열람
function isViewerToken_(token) {
  var role = tokenRole_(token);
  return role === ROLE_ADMIN || role === ROLE_VIEWER;
}
