const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');

const SECRETS = { ADMIN_PASSWORD: 'pw1234', VIEWER_PASSWORD: 'view1234', ENTRY_PASSWORD: 'e1' };
function fresh() {
  const ctx = load(['src/Rules.gs', 'src/Data.gs', 'src/Auth.gs', 'src/AdminApi.gs', 'src/BoardApi.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-11-29', now: '2026-11-29 10:00', secrets: Object.assign({}, SECRETS) });
  ctx.T = { admin: ctx.adminLogin('pw1234').token, viewer: ctx.adminLogin('view1234').token, member: ctx.adminLogin('e1').token };
  return ctx;
}
const PIC = { full: 'QUJD', thumb: 'YWI=' };

test('처음 열면 전체 공지·행정팀 공지가 생기고, 첫 화면 열쇠로는 행정팀 공지가 안 보인다', () => {
  const ctx = fresh();
  const member = plain(ctx.getBoardData(ctx.T.member));
  assert.deepEqual(member.boards.map(b => b.이름), ['전체 공지']);
  assert.equal(member.canWrite, false);
  const viewer = plain(ctx.getBoardData(ctx.T.viewer));
  assert.deepEqual(viewer.boards.map(b => b.이름), ['전체 공지', '행정팀 공지']);
  assert.equal(viewer.canWrite, false);
  assert.equal(plain(ctx.getBoardData(ctx.T.admin)).canWrite, true);
  assert.equal(ctx.readTable_('게시판').length, 2);
  assert.throws(() => ctx.getBoardData(''), { message: '다시 로그인해 주세요' });
});

test('관리자만 글을 쓰고, 행정팀 글은 열람 이상만 본다', () => {
  const ctx = fresh();
  ctx.getBoardData(ctx.T.admin);
  assert.throws(() => ctx.saveBoardPost(ctx.T.viewer, { 게시판ID: 'B1', 제목: 'x' }), { message: '다시 로그인해 주세요' });
  ctx.saveBoardPost(ctx.T.admin, { 게시판ID: 'B1', 제목: ' 수련회 안내 ', 내용: '1월 둘째 주\r\n준비물', add: [PIC] });
  ctx.saveBoardPost(ctx.T.admin, { 게시판ID: 'B2', 제목: '행정 회의' });
  const member = plain(ctx.getBoardData(ctx.T.member));
  assert.deepEqual(member.posts.map(p => p.제목), ['수련회 안내']);
  assert.equal(member.posts[0].내용, '1월 둘째 주\n준비물');
  assert.equal(member.posts[0].사진.length, 1);
  assert.deepEqual(plain(ctx.getBoardData(ctx.T.viewer)).posts.map(p => p.제목).sort(), ['수련회 안내', '행정 회의']);
});

test('사진은 볼 수 있는 글의 것만 내려보낸다', () => {
  const ctx = fresh();
  ctx.getBoardData(ctx.T.admin);
  ctx.saveBoardPost(ctx.T.admin, { 게시판ID: 'B1', 제목: 'a', add: [PIC] });
  ctx.saveBoardPost(ctx.T.admin, { 게시판ID: 'B2', 제목: 'b', add: [PIC] });
  const posts = plain(ctx.getBoardData(ctx.T.viewer)).posts;
  const pub = posts.find(p => p.제목 === 'a').사진[0];
  const staff = posts.find(p => p.제목 === 'b').사진[0];
  assert.equal(ctx.getBoardPhoto(ctx.T.member, pub.full), 'data:image/jpeg;base64,QUJD');
  assert.equal(ctx.getBoardPhoto(ctx.T.member, pub.thumb), 'data:image/jpeg;base64,YWI=');
  assert.throws(() => ctx.getBoardPhoto(ctx.T.member, staff.full), /사진을 볼 수 없어요/);
  assert.equal(ctx.getBoardPhoto(ctx.T.viewer, staff.full), 'data:image/jpeg;base64,QUJD');
  assert.throws(() => ctx.getBoardPhoto(ctx.T.member, 'photo-nope'), /사진을 볼 수 없어요/);
});

test('글을 고치면 뺀 사진은 휴지통으로, 글을 지우면 사진도 지운다', () => {
  const ctx = fresh();
  ctx.getBoardData(ctx.T.admin);
  const { 글ID } = plain(ctx.saveBoardPost(ctx.T.admin, { 게시판ID: 'B1', 제목: 'a', add: [PIC, PIC] }));
  const [p1, p2] = plain(ctx.getBoardData(ctx.T.admin)).posts[0].사진;
  ctx.saveBoardPost(ctx.T.admin, { 글ID, 게시판ID: 'B1', 제목: 'a2', keep: [p2], add: [PIC] });
  const post = plain(ctx.getBoardData(ctx.T.admin)).posts[0];
  assert.equal(post.제목, 'a2');
  assert.equal(post.고친일시, '2026-11-29 10:00');
  assert.equal(post.사진.length, 2);
  assert.equal(post.사진[0].full, p2.full);
  assert.ok(!ctx.DB_BACKEND.photos[p1.full] && !ctx.DB_BACKEND.photos[p1.thumb]);
  assert.equal(Object.keys(ctx.DB_BACKEND.photos).length, 4);
  ctx.deleteBoardPost(ctx.T.admin, 글ID);
  assert.equal(plain(ctx.getBoardData(ctx.T.admin)).posts.length, 0);
  assert.equal(Object.keys(ctx.DB_BACKEND.photos).length, 0);
});

test('글 확인: 제목 필수, 사진 10장, 잘못된 사진 글자', () => {
  const ctx = fresh();
  ctx.getBoardData(ctx.T.admin);
  assert.throws(() => ctx.saveBoardPost(ctx.T.admin, { 게시판ID: 'B1', 제목: '  ' }), /제목을 넣어 주세요/);
  assert.throws(() => ctx.saveBoardPost(ctx.T.admin, { 게시판ID: 'B1', 제목: 'a', add: Array(11).fill(PIC) }), /10장까지/);
  assert.throws(() => ctx.saveBoardPost(ctx.T.admin, { 게시판ID: 'B9', 제목: 'a' }), /없는 게시판/);
  assert.throws(() => ctx.saveBoardPost(ctx.T.admin, { 게시판ID: 'B1', 제목: 'a', add: [{ full: '<script>', thumb: 'x' }] }), /사진을 읽지 못했어요/);
  assert.equal(Object.keys(ctx.DB_BACKEND.photos).length, 0);
});

test('저장이 막히면 올린 사진을 되돌린다', () => {
  const ctx = fresh();
  ctx.getBoardData(ctx.T.admin);
  ctx.DB_BACKEND.lockBusy = true;
  assert.throws(() => ctx.saveBoardPost(ctx.T.admin, { 게시판ID: 'B1', 제목: 'a', add: [PIC] }), /잠시 후 다시/);
  assert.equal(Object.keys(ctx.DB_BACKEND.photos).length, 0);
});

test('게시판 추가·이름 바꾸기·순서·지우기', () => {
  const ctx = fresh();
  ctx.getBoardData(ctx.T.admin);
  assert.throws(() => ctx.saveBoard(ctx.T.viewer, { 이름: '교사 공지', 보기: '모두' }), { message: '다시 로그인해 주세요' });
  const { 게시판ID } = plain(ctx.saveBoard(ctx.T.admin, { 이름: ' 교사  공지 ', 보기: '행정팀' }));
  assert.equal(게시판ID, 'B3');
  assert.throws(() => ctx.saveBoard(ctx.T.admin, { 이름: '전체 공지', 보기: '모두' }), /같은 이름/);
  assert.throws(() => ctx.saveBoard(ctx.T.admin, { 이름: 'x', 보기: '아무나' }), /누가 볼지/);
  ctx.saveBoard(ctx.T.admin, { 게시판ID: 'B3', 이름: '교사 공지', 보기: '모두' });
  assert.deepEqual(plain(ctx.getBoardData(ctx.T.member)).boards.map(b => b.이름), ['전체 공지', '교사 공지']);
  ctx.moveBoard(ctx.T.admin, 'B3', -1);
  ctx.moveBoard(ctx.T.admin, 'B3', -1);
  assert.deepEqual(plain(ctx.getBoardData(ctx.T.admin)).boards.map(b => b.게시판ID), ['B3', 'B1', 'B2']);
  ctx.saveBoardPost(ctx.T.admin, { 게시판ID: 'B3', 제목: 'a', add: [PIC] });
  ctx.deleteBoard(ctx.T.admin, 'B3');
  const after = plain(ctx.getBoardData(ctx.T.admin));
  assert.deepEqual(after.boards.map(b => b.게시판ID), ['B1', 'B2']);
  assert.equal(after.posts.length, 0);
  assert.equal(Object.keys(ctx.DB_BACKEND.photos).length, 0);
});
