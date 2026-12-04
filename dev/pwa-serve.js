// PWA 미리보기 서버 (의존성 없음). http://localhost:5174/
// docs/를 그대로 내보내고, config.js만 이 서버의 /api를 가리키게 바꾼다.
// /api는 진짜 서버 코드(src/*.gs, Router.gs)를 가짜 저장소(테스트 데이터)로 돌려 Apps Script JSON 창구처럼 답한다.
// 비밀번호: 관리자 test1234, 열람 view1234, 첫 화면 entry1234
//   /api?offline=1 처럼 막고 싶으면: 화면에서 개발자 도구의 오프라인을 쓰거나, 아래 FAIL 목록을 쓴다.
//   POST /__fail?on=1 → 이후 /api가 모두 연결 끊김처럼 실패 (오프라인 보관함 확인용), /__fail?on=0 → 되돌리기
const http = require('http');
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..');
const DOCS = path.join(ROOT, 'docs');
const PORT = 5174;
const SERVER_FILES = ['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs', 'src/Data.gs', 'src/Setup.gs', 'src/Auth.gs', 'src/Api.gs', 'src/AdminApi.gs', 'src/BoardApi.gs', 'src/Router.gs', 'dev/fake-data.js'];
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8', '.png': 'image/png' };

function pad(n) { return (n < 10 ? '0' : '') + n; }
const now = new Date();
const today = now.getFullYear() + '-' + pad(now.getMonth() + 1) + '-' + pad(now.getDate());
const stamp = today + ' ' + pad(now.getHours()) + ':' + pad(now.getMinutes());

const ctx = vm.createContext({ console, setTimeout, clearTimeout, Date, JSON, Math });
vm.runInContext(SERVER_FILES.map((f) => fs.readFileSync(path.join(ROOT, f), 'utf8')).join('\n;\n'), ctx);
vm.runInContext(`DB_BACKEND = createFakeBackend({}, { today: '${today}', now: '${stamp}', secrets: { ADMIN_PASSWORD: 'test1234', VIEWER_PASSWORD: 'view1234', ENTRY_PASSWORD: 'entry1234', TOKEN_SECRET: 'pwa-preview' } }); loadTestData_();`, ctx);
let failing = false;

http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const cors = { 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' };
  if (url.pathname === '/__fail') {
    failing = url.searchParams.get('on') === '1';
    res.writeHead(200, cors);
    res.end('failing=' + failing);
    return;
  }
  if (url.pathname === '/api') {
    if (failing) { req.destroy(); return; }
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      ctx.__body = body;
      const reply = vm.runInContext('JSON.stringify(handleApiText_(__body))', ctx);
      setTimeout(() => {
        res.writeHead(200, Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, cors));
        res.end(reply);
      }, 300);
    });
    return;
  }
  if (url.pathname === '/config.js') {
    res.writeHead(200, Object.assign({ 'Content-Type': TYPES['.js'] }, cors));
    res.end("var API_URL = 'http://localhost:" + PORT + "/api';\n");
    return;
  }
  let rel = url.pathname === '/' ? '/index.html' : url.pathname;
  const file = path.join(DOCS, path.normalize(rel));
  if (!file.startsWith(DOCS) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404, cors);
    res.end('not found');
    return;
  }
  res.writeHead(200, Object.assign({ 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' }, cors));
  res.end(fs.readFileSync(file));
}).listen(PORT, () => console.log('PWA 미리보기: http://localhost:' + PORT + '/'));
