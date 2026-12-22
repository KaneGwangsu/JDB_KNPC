// 출석 화면 함수(getAppInfo 등)는 첫 화면 열쇠가 있어야 한다.
// 테스트에서는 첫 화면 비밀번호로 열쇠를 받아 두고, 함수 맨 앞에 끼워 넣어 예전처럼 부른다.
const MEMBER_FUNCTIONS = ['getAppInfo', 'getClassSheet', 'saveClassSheet', 'addNewFriend', 'getClassPreview'];

function asMember(ctx) {
  const secrets = ctx.DB_BACKEND.secrets;
  if (!secrets.ENTRY_PASSWORD) secrets.ENTRY_PASSWORD = 'entry1';
  const token = ctx.adminLogin(secrets.ENTRY_PASSWORD).token;
  for (const name of MEMBER_FUNCTIONS) {
    const fn = ctx[name];
    ctx[name] = (...args) => fn(token, ...args);
  }
  ctx.memberToken = token;
  return ctx;
}

module.exports = { asMember };
