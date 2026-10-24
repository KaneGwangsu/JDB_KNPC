// 관리자 로그인. 비밀번호는 스크립트 속성 ADMIN_PASSWORD에 둔다 (시트에는 두지 않음).
// 맞으면 6시간 쓰는 임시 열쇠를 준다. 로그인이 없는 앱이라 누가 틀렸는지 알 수 없어서, 잠금은 전체에 건다.

var TOKEN_SECONDS = 21600;
var LOCK_SECONDS = 600;
var MAX_FAILURES = 5;
var LOCKED_MESSAGE = '비밀번호를 5번 틀려서 10분 동안 막혔어요. 잠시 후 다시 해 주세요.';

function adminLogin(password) {
  var secret = normalizeCell(getSecret_('ADMIN_PASSWORD'));
  if (!secret) throw new Error('관리자 비밀번호가 아직 설정되지 않았어요. 배포 안내 문서를 봐 주세요.');
  var given = normalizeCell(password);
  if (!given) throw new Error('비밀번호를 넣어 주세요.');
  // 잠금 확인과 틀린 횟수 세기를 한 번에 하나씩 해서, 동시에 여러 번 보내도 5번 제한을 넘지 못하게 한다.
  return withLock_(function () {
    if (cacheGet_('login-lock')) throw new Error(LOCKED_MESSAGE);
    if (given !== secret) {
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
    cachePut_('token:' + token, '1', TOKEN_SECONDS);
    return { token: token };
  });
}

function isAdminToken_(token) {
  if (!token) return false;
  return !!cacheGet_('token:' + token);
}
