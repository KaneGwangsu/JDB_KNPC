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
test('전체 공지는 모두, 교사·행정 공지는 그 구분만', () => {
  const posts = [{ 구분: '교사' }, { 구분: '행정' }, { 구분: '교사' }];
  assert.equal(V.filterPosts(posts, 'all').length, 3);
  assert.equal(V.filterPosts(posts, '교사').length, 2);
  assert.equal(V.filterPosts(posts, '행정').length, 1);
  assert.deepEqual(Array.from(V.BOARD_FILTERS, f => f.label), ['전체 공지', '교사 공지', '행정 공지']);
  assert.equal(V.pickFilter('행정'), '행정');
  assert.equal(V.pickFilter('B1'), 'all');
});
test('파일 종류와 크기 표시', () => {
  assert.equal(V.fileExt('안내.HWP'), 'hwp');
  assert.equal(V.fileExt('a.exe'), '');
  assert.equal(V.formatBytes(3000), '3KB');
  assert.equal(V.formatBytes(1500000), '1.4MB');
});
test('HTML·한글 파일 종류', () => {
  for (const name of ['a.html', 'B.HTM', 'c.hwt', 'd.hml', 'e.cell', 'f.show', 'g.hwpx']) assert.ok(V.fileExt(name), name);
  assert.ok(Array.from(V.BOARD_PREVIEW_TYPES).includes('html'));
});
test('htmlCharset: meta charset을 읽고, 없으면 utf-8', () => {
  assert.equal(V.htmlCharset('<meta charset="EUC-KR">'), 'euc-kr');
  assert.equal(V.htmlCharset('<meta http-equiv="Content-Type" content="text/html; charset=ks_c_5601-1987">'), 'ks_c_5601-1987');
  assert.equal(V.htmlCharset('<html><body>안녕'), 'utf-8');
});
test('HTML 미리 보기 틀은 앱의 저장소에 닿지 못한다 (allow-same-origin 없음)', () => {
  const src = require('fs').readFileSync(require('path').join(__dirname, '..', 'src', 'Board.html'), 'utf8');
  const sandbox = /class="html-preview-frame"[^>]*sandbox="([^"]*)"/.exec(src);
  assert.ok(sandbox, 'sandbox 속성');
  assert.ok(!sandbox[1].includes('allow-same-origin'));
});
