const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { load } = require('./helpers/load');
const A = load(['src/App.html']);

test('esc는 HTML 특수문자를 글자로 바꾼다', () => {
  assert.equal(A.esc('<b>병원</b> & "검사" \'x\''), '&lt;b&gt;병원&lt;/b&gt; &amp; &quot;검사&quot; &#39;x&#39;');
  assert.equal(A.esc(''), '');
});
test('날짜 글자', () => {
  assert.equal(A.formatShortDate('2026-10-25'), '10월 25일');
  assert.equal(A.formatSundayLabel('2026-01-04'), '1월 4일 (주일)');
});
test('cleanErrorMessage', () => {
  assert.equal(A.cleanErrorMessage('Error: 없는 반이에요. 반을 다시 골라 주세요.'), '없는 반이에요. 반을 다시 골라 주세요.');
  assert.equal(A.cleanErrorMessage('Exception: 주일 날짜가 아니에요'), '주일 날짜가 아니에요');
  assert.equal(A.cleanErrorMessage('주일 날짜가 아니에요'), '주일 날짜가 아니에요');
  assert.equal(A.cleanErrorMessage('NetworkError: Connection failure due to HTTP 0'), '인터넷 연결을 확인해 주세요');
});
test('pageUrl', () => {
  A.BASE_URL = 'https://script.google.com/macros/s/X/exec';
  assert.equal(A.pageUrl('attendance'), 'https://script.google.com/macros/s/X/exec');
  assert.equal(A.pageUrl('dashboard'), 'https://script.google.com/macros/s/X/exec?page=dashboard');
});
test('미리보기 파일에는 템플릿 조각이 남지 않는다', () => {
  require('../dev/build-preview.js').buildPreview();
  const html = fs.readFileSync(path.join(__dirname, '..', 'dev', 'out', 'index.html'), 'utf8');
  assert.ok(!html.includes('<?'));
  assert.ok(html.includes('function createFakeBackend'));
  assert.ok(html.includes('function startApp'));
  assert.ok(html.includes('<meta name="viewport" content="width=device-width, initial-scale=1">'));
});
