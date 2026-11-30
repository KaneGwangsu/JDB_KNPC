const test = require('node:test');
const assert = require('node:assert/strict');
const { load } = require('./helpers/load');
const V = load(['src/App.html', 'src/Board.html']);

test('stripDataUrl', () => {
  assert.equal(V.stripDataUrl('data:image/jpeg;base64,QUJD'), 'QUJD');
  assert.equal(V.stripDataUrl('nope'), '');
});
test('postMeta: 날짜와 오전·오후 시각, 고친 글 표시', () => {
  assert.equal(V.postMeta({ 작성일시: '2026-11-29 09:05', 고친일시: '' }), '11월 29일 오전 9:05');
  assert.equal(V.postMeta({ 작성일시: '2026-11-29 12:30', 고친일시: '' }), '11월 29일 오후 12:30');
  assert.equal(V.postMeta({ 작성일시: '2026-11-29 00:10', 고친일시: 'x' }), '11월 29일 오전 12:10 · 고침');
});
test('postBodyHtml: 글자는 안전하게, 주소는 링크로', () => {
  assert.equal(V.postBodyHtml('<b>안내</b>\nhttps://a.test/x?y=1&z=2'),
    '&lt;b&gt;안내&lt;/b&gt;\n<a class="post-link" href="https://a.test/x?y=1&amp;z=2" target="_blank" rel="noopener">https://a.test/x?y=1&amp;z=2</a>');
  assert.ok(!V.postBodyHtml('https://a.test/"onmouseover="x').includes('"onmouseover'));
});
test('pickBoard: 저장한 게시판이 있으면 그것, 없으면 맨 앞', () => {
  const boards = [{ 게시판ID: 'B1' }, { 게시판ID: 'B2' }];
  assert.equal(V.pickBoard(boards, 'B2'), 'B2');
  assert.equal(V.pickBoard(boards, 'B9'), 'B1');
  assert.equal(V.pickBoard([], 'B1'), '');
});
