// 로그인. 비밀번호는 스크립트 속성에 둔다 (시트에는 두지 않음).
// ENTRY_PASSWORD: 첫 화면(출석 체크·게시판), VIEWER_PASSWORD: 열람(+ 대시보드·행정팀 게시판·전체 반 출석 체크),
// ADMIN_PASSWORD: 관리자(+ 관리자 화면·게시판 글쓰기). 위 역할은 아래 역할이 할 수 있는 일을 모두 한다.
//
// 맞으면 오래 쓰는 열쇠(역할.만료.서명)를 준다. 휴대폰에 저장해 두고 다시 묻지 않는다.
// 서명은 TOKEN_SECRET과 그 역할의 비밀번호로 만들므로, 비밀번호를 바꾸면 그 역할의 열쇠는 모두 못 쓰게 된다.
// 열쇠를 서버에 기억하지 않아서 40명이 넘게 동시에 써도 확인이 빠르다.
//
// 로그인이 없는 앱이라 누가 틀렸는지 알 수 없어서, 잠금은 전체에 건다. 여럿이 함께 쓰므로 30번까지 봐준다.

var TOKEN_DAYS = 400;
var LOCK_SECONDS = 600;
var MAX_FAILURES = 30;
var LOCKED_MESSAGE = '비밀번호를 30번 틀려서 10분 동안 막혔어요. 잠시 후 다시 해 주세요.';
var RELOGIN_MESSAGE = '다시 로그인해 주세요';

var ROLE_ADMIN = 'admin';
var ROLE_VIEWER = 'viewer';
var ROLE_MEMBER = 'member';
var ROLE_RANK = { member: 1, viewer: 2, admin: 3 };
var ROLE_PASSWORD_KEY = { admin: 'ADMIN_PASSWORD', viewer: 'VIEWER_PASSWORD', member: 'ENTRY_PASSWORD' };

function rolePassword_(role) {
  return normalizeCell(getSecret_(ROLE_PASSWORD_KEY[role]));
}

// 넣은 비밀번호의 역할. 둘 이상이 같으면 높은 역할로 본다.
function roleOfPassword_(given) {
  var roles = [ROLE_ADMIN, ROLE_VIEWER, ROLE_MEMBER];
  for (var i = 0; i < roles.length; i++) {
    var pw = rolePassword_(roles[i]);
    if (pw && given === pw) return roles[i];
  }
  return '';
}

// 서명 열쇠. 처음 한 번 만들어 스크립트 속성에 둔다 (동시에 두 개 만들지 않게 잠금 안에서).
function tokenSecret_(create) {
  var secret = getSecret_('TOKEN_SECRET');
  if (secret || !create) return secret || '';
  return withLock_(function () {
    var again = getSecret_('TOKEN_SECRET');
    if (again) return again;
    var made = newToken_() + newToken_();
    setSecret_('TOKEN_SECRET', made);
    return made;
  });
}

function tokenSignature_(role, expires, secret) {
  return sign_(role + '.' + expires, secret + '|' + rolePassword_(role));
}

function makeToken_(role) {
  var expires = (nowMs_() + TOKEN_DAYS * 86400000).toString(36);
  return role + '.' + expires + '.' + tokenSignature_(role, expires, tokenSecret_(true));
}

function adminLogin(password) {
  if (!rolePassword_(ROLE_ADMIN) && !rolePassword_(ROLE_VIEWER) && !rolePassword_(ROLE_MEMBER)) {
    throw new Error('비밀번호가 아직 설정되지 않았어요. 배포 안내 문서를 봐 주세요.');
  }
  var given = normalizeCell(password);
  if (!given) throw new Error('비밀번호를 넣어 주세요.');
  if (cacheGet_('login-lock')) throw new Error(LOCKED_MESSAGE);
  var role = roleOfPassword_(given);
  if (role) {
    cacheRemove_('login-fail');
    return { token: makeToken_(role), role: role };
  }
  // 틀린 횟수는 한 번에 하나씩 세서, 동시에 여러 번 보내도 30번 제한을 넘지 못하게 한다.
  return withLock_(function () {
    if (cacheGet_('login-lock')) throw new Error(LOCKED_MESSAGE);
    var failures = Number(cacheGet_('login-fail') || 0) + 1;
    if (failures >= MAX_FAILURES) {
      cacheRemove_('login-fail');
      cachePut_('login-lock', '1', LOCK_SECONDS);
      throw new Error(LOCKED_MESSAGE);
    }
    cachePut_('login-fail', String(failures), LOCK_SECONDS);
    throw new Error('비밀번호가 맞지 않아요.');
  });
}

// 열쇠의 역할. 모양이 틀리거나, 기한이 지났거나, 서명이 맞지 않으면(비밀번호가 바뀐 경우 포함) ''.
function tokenRole_(token) {
  var parts = String(token || '').split('.');
  if (parts.length !== 3 || !ROLE_RANK[parts[0]]) return '';
  var role = parts[0];
  var expires = parseInt(parts[1], 36);
  if (!(expires > nowMs_())) return '';
  if (!rolePassword_(role)) return '';
  var secret = tokenSecret_(false);
  if (!secret) return '';
  return tokenSignature_(role, parts[1], secret) === parts[2] ? role : '';
}

function hasRole_(token, role) {
  var have = tokenRole_(token);
  return !!have && ROLE_RANK[have] >= ROLE_RANK[role];
}

// 관리자 화면 함수용
function isAdminToken_(token) { return hasRole_(token, ROLE_ADMIN); }
// 대시보드·결석 사유·전체 반 출석 체크·행정팀 게시판: 열람 또는 관리자
function isViewerToken_(token) { return hasRole_(token, ROLE_VIEWER); }
// 출석 체크·게시판: 첫 화면 비밀번호 이상
function isMemberToken_(token) { return hasRole_(token, ROLE_MEMBER); }

function requireMember_(token) {
  if (!isMemberToken_(token)) throw new Error(RELOGIN_MESSAGE);
}
