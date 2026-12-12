const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');

const SECRETS = { ADMIN_PASSWORD: 'pw1234', VIEWER_PASSWORD: 'view1234', ENTRY_PASSWORD: 'e1' };
const PHONE_A = 'aaaaaaaaaaaaaaaaaaaa';
const PHONE_B = 'bbbbbbbbbbbbbbbbbbbb';
function fresh() {
  const ctx = load(['src/Rules.gs', 'src/Data.gs', 'src/Auth.gs', 'src/AdminApi.gs', 'src/BoardApi.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-11-29', now: '2026-11-29 10:00', secrets: Object.assign({}, SECRETS) });
  ctx.T = { admin: ctx.adminLogin('pw1234').token, member: ctx.adminLogin('e1').token };
  return ctx;
}
const PIC = { full: 'QUJD', thumb: 'YWI=' };
const post = extra => Object.assign({ 구분: '교사', 작성자: '김선생', 제목: '안내' }, extra);
const posts = (ctx, token, phone) => plain(ctx.getBoardData(token, phone || PHONE_A)).posts;

test('첫 화면 비밀번호면 누구나 쓰고, 교사·행정 글을 모두 본다', () => {
  const ctx = fresh();
  assert.throws(() => ctx.getBoardData('', PHONE_A), { message: '다시 로그인해 주세요' });
  ctx.saveBoardPost(ctx.T.member, post({ 제목: ' 수련회 안내 ', 내용: '1월\r\n준비물', 작성자: '  김  선생 ', add: [PIC] }), PHONE_A);
  ctx.saveBoardPost(ctx.T.member, post({ 구분: '행정', 제목: '행정 회의' }), PHONE_B);
  const list = posts(ctx, ctx.T.member);
  assert.deepEqual(list.map(p => [p.구분, p.제목]).sort(), [['교사', '수련회 안내'], ['행정', '행정 회의']]);
  const first = list.find(p => p.제목 === '수련회 안내');
  assert.equal(first.내용, '1월\n준비물');
  assert.equal(first.작성자, '김 선생');
  assert.equal(first.사진.length, 1);
  assert.ok(!('작성키' in first));
});

test('글은 쓴 휴대폰이나 관리자가 고치고, 지우기는 관리자만', () => {
  const ctx = fresh();
  const { 글ID } = plain(ctx.saveBoardPost(ctx.T.member, post(), PHONE_A));
  assert.equal(posts(ctx, ctx.T.member, PHONE_A)[0].canEdit, true);
  assert.equal(posts(ctx, ctx.T.member, PHONE_B)[0].canEdit, false);
  assert.equal(posts(ctx, ctx.T.admin, PHONE_B)[0].canEdit, true);
  assert.throws(() => ctx.saveBoardPost(ctx.T.member, post({ 글ID, 제목: 'x' }), PHONE_B), /글을 쓴 휴대폰이나 관리자만/);
  assert.throws(() => ctx.deleteBoardPost(ctx.T.member, 글ID), /관리자만 지울 수 있어요/);
  assert.equal(plain(ctx.getBoardData(ctx.T.member, PHONE_A)).isAdmin, false);
  assert.equal(plain(ctx.getBoardData(ctx.T.admin, PHONE_A)).isAdmin, true);
  ctx.saveBoardPost(ctx.T.member, post({ 글ID, 제목: '고친 안내', 구분: '행정' }), PHONE_A);
  const p = posts(ctx, ctx.T.member)[0];
  assert.deepEqual([p.제목, p.구분, p.고친일시], ['고친 안내', '행정', '2026-11-29 10:00']);
  ctx.deleteBoardPost(ctx.T.admin, 글ID);
  assert.equal(posts(ctx, ctx.T.member).length, 0);
});

test('기기 번호가 없거나 이상하면 쓰지 못한다', () => {
  const ctx = fresh();
  assert.throws(() => ctx.saveBoardPost(ctx.T.member, post(), ''), /이 휴대폰을 알아보지 못했어요/);
  assert.throws(() => ctx.saveBoardPost(ctx.T.member, post(), 'short'), /이 휴대폰을 알아보지 못했어요/);
});

test('사진은 게시판 글에 붙은 것만 한 번에 내려보낸다', () => {
  const ctx = fresh();
  ctx.saveBoardPost(ctx.T.member, post({ add: [PIC, PIC] }), PHONE_A);
  const [a, b] = posts(ctx, ctx.T.member)[0].사진;
  const got = plain(ctx.getBoardPhotos(ctx.T.member, [a.thumb, b.thumb, 'photo-nope', a.full]));
  assert.deepEqual(Object.keys(got).sort(), [a.full, a.thumb, b.thumb].sort());
  assert.equal(got[a.full], 'data:image/jpeg;base64,QUJD');
  assert.equal(got[a.thumb], 'data:image/jpeg;base64,YWI=');
  assert.throws(() => ctx.getBoardPhotos('', [a.thumb]), { message: '다시 로그인해 주세요' });
});

test('글을 고치면 뺀 사진은 휴지통으로, 글을 지우면 사진도 지운다', () => {
  const ctx = fresh();
  const { 글ID } = plain(ctx.saveBoardPost(ctx.T.member, post({ add: [PIC, PIC] }), PHONE_A));
  const [p1, p2] = posts(ctx, ctx.T.member)[0].사진;
  ctx.saveBoardPost(ctx.T.member, post({ 글ID, keep: [p2], add: [PIC] }), PHONE_A);
  const after = posts(ctx, ctx.T.member)[0].사진;
  assert.equal(after.length, 2);
  assert.equal(after[0].full, p2.full);
  assert.ok(!ctx.DB_BACKEND.photos[p1.full] && !ctx.DB_BACKEND.photos[p1.thumb]);
  assert.equal(Object.keys(ctx.DB_BACKEND.photos).length, 4);
  ctx.deleteBoardPost(ctx.T.admin, 글ID);
  assert.equal(Object.keys(ctx.DB_BACKEND.photos).length, 0);
});

test('글 확인: 구분·이름·제목 필수, 사진 10장, 잘못된 사진 글자', () => {
  const ctx = fresh();
  assert.throws(() => ctx.saveBoardPost(ctx.T.member, post({ 구분: '' }), PHONE_A), /교사 공지인지 행정 공지인지/);
  assert.throws(() => ctx.saveBoardPost(ctx.T.member, post({ 작성자: ' ' }), PHONE_A), /이름을 넣어 주세요/);
  assert.throws(() => ctx.saveBoardPost(ctx.T.member, post({ 제목: '  ' }), PHONE_A), /제목을 넣어 주세요/);
  assert.throws(() => ctx.saveBoardPost(ctx.T.member, post({ add: Array(11).fill(PIC) }), PHONE_A), /10장까지/);
  assert.throws(() => ctx.saveBoardPost(ctx.T.member, post({ add: [{ full: '<script>', thumb: 'x' }] }), PHONE_A), /사진을 읽지 못했어요/);
  assert.equal(Object.keys(ctx.DB_BACKEND.photos).length, 0);
});

test('저장이 막히면 올린 사진을 되돌린다', () => {
  const ctx = fresh();
  ctx.getBoardData(ctx.T.member, PHONE_A);
  ctx.DB_BACKEND.lockBusy = true;
  assert.throws(() => ctx.saveBoardPost(ctx.T.member, post({ add: [PIC] }), PHONE_A), /잠시 후 다시/);
  assert.equal(Object.keys(ctx.DB_BACKEND.photos).length, 0);
});

test('글 목록은 서버에 기억하고, 쓰면 새로 읽는다', () => {
  const ctx = fresh();
  ctx.saveBoardPost(ctx.T.member, post({ 제목: '하나' }), PHONE_A);
  assert.equal(posts(ctx, ctx.T.member).length, 1);
  ctx.DB_BACKEND.tables.게시글.push({ 글ID: 'P9', 구분: '교사', 작성자: 'x', 제목: '시트에서 직접', 작성일시: '2026-11-29 11:00' });
  assert.equal(posts(ctx, ctx.T.member).length, 1);
  ctx.saveBoardPost(ctx.T.member, post({ 제목: '둘' }), PHONE_A);
  assert.equal(posts(ctx, ctx.T.member).length, 3);
});

test('예전 글(게시판ID)은 B2면 행정, 아니면 교사', () => {
  assert.equal(load(['src/Rules.gs']).postKind({ 게시판ID: 'B2' }), '행정');
  assert.equal(load(['src/Rules.gs']).postKind({ 게시판ID: 'B1' }), '교사');
  assert.equal(load(['src/Rules.gs']).postKind({ 구분: '행정' }), '행정');
});

test('시트에 새 열이 없으면 시트 처음 만들기를 안내한다', () => {
  const ctx = fresh();
  ctx.DB_BACKEND.readHeader = () => ['글ID', '게시판ID', '제목', '내용', '사진', '작성일시', '고친일시'];
  assert.throws(() => ctx.saveBoardPost(ctx.T.member, post(), PHONE_A), /시트 처음 만들기/);
});

test('첨부 파일: 올리고, 내려받고, 고치면 뺀 파일은 지운다', () => {
  const ctx = fresh();
  const DOC = { name: '수련회 안내.pdf', data: 'JVBERi0=' };
  const { 글ID } = plain(ctx.saveBoardPost(ctx.T.member, post({ addFiles: [DOC, { name: '명단.hwp', data: 'QUJD' }] }), PHONE_A));
  const files = posts(ctx, ctx.T.member)[0].파일;
  assert.deepEqual(files.map(f => [f.name, f.size]), [['수련회 안내.pdf', 6], ['명단.hwp', 3]]);
  const got = plain(ctx.getBoardFile(ctx.T.member, files[0].id));
  assert.deepEqual(got, { name: '수련회 안내.pdf', mime: 'application/pdf', data: 'JVBERi0=' });
  assert.throws(() => ctx.getBoardFile(ctx.T.member, 'nope'), /파일을 찾을 수 없어요/);
  assert.throws(() => ctx.getBoardFile('', files[0].id), { message: '다시 로그인해 주세요' });
  ctx.saveBoardPost(ctx.T.member, post({ 글ID, keepFiles: [files[1].id] }), PHONE_A);
  assert.deepEqual(posts(ctx, ctx.T.member)[0].파일.map(f => f.name), ['명단.hwp']);
  assert.ok(!ctx.DB_BACKEND.photos[files[0].id]);
  ctx.deleteBoardPost(ctx.T.admin, 글ID);
  assert.equal(Object.keys(ctx.DB_BACKEND.photos).length, 0);
});

test('첨부 파일 확인: 종류, 개수, 크기', () => {
  const ctx = fresh();
  assert.throws(() => ctx.saveBoardPost(ctx.T.member, post({ addFiles: [{ name: 'virus.exe', data: 'QUJD' }] }), PHONE_A), /PDF, 워드, 한글/);
  assert.throws(() => ctx.saveBoardPost(ctx.T.member, post({ addFiles: Array(6).fill({ name: 'a.pdf', data: 'QUJD' }) }), PHONE_A), /5개까지/);
  assert.throws(() => ctx.saveBoardPost(ctx.T.member, post({ addFiles: [{ name: 'big.pdf', data: 'A'.repeat(14000004) }] }), PHONE_A), /10MB까지/);
  assert.throws(() => ctx.saveBoardPost(ctx.T.member, post({ addFiles: [{ name: 'a.pdf', data: '<x>' }] }), PHONE_A), /파일을 읽지 못했어요/);
  assert.equal(Object.keys(ctx.DB_BACKEND.photos).length, 0);
});

test('파일 이름의 쉼표·콜론도 그대로 남는다', () => {
  const R = load(['src/Rules.gs']);
  const list = [{ id: 'f1', name: '1부: 안내, 준비물.docx', size: 10 }];
  assert.deepEqual(plain(R.parseFiles(R.filesText(list))), list);
  assert.equal(R.boardFileType('A.PDF'), 'pdf');
  assert.equal(R.boardFileType('a.exe'), '');
});

test('HTML과 한글 계열 파일도 올리고, HTML은 text/html로 내려보낸다', () => {
  const ctx = fresh();
  const files = [{ name: '안내.html', data: 'PGgxPg==' }, { name: '양식.hwt', data: 'QUJD' }, { name: '표.cell', data: 'QUJD' }, { name: '발표.show', data: 'QUJD' }];
  ctx.saveBoardPost(ctx.T.member, post({ addFiles: files }), PHONE_A);
  const list = posts(ctx, ctx.T.member)[0].파일;
  assert.deepEqual(list.map(f => f.name), ['안내.html', '양식.hwt', '표.cell', '발표.show']);
  assert.equal(plain(ctx.getBoardFile(ctx.T.member, list[0].id)).mime, 'text/html');
});
