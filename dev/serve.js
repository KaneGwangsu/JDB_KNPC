// 미리보기 서버 (의존성 없음). http://localhost:5173/index.html
// index.html을 요청할 때마다 새로 만들어서, src를 고친 뒤 새로고침만 하면 된다.
const http = require('http');
const fs = require('fs');
const path = require('path');
// 빌드 코드를 고쳐도 서버를 다시 켜지 않게, 요청마다 새로 불러온다.
function buildPreview() {
  delete require.cache[require.resolve('./build-preview')];
  return require('./build-preview').buildPreview();
}

const OUT = path.join(__dirname, 'out');
const PORT = 5173;

http.createServer((req, res) => {
  let rel = decodeURIComponent(new URL(req.url, 'http://localhost').pathname);
  if (rel === '/') rel = '/index.html';
  try {
    if (rel === '/index.html') buildPreview();
    const file = path.join(OUT, path.normalize(rel));
    if (!file.startsWith(OUT)) {
      res.writeHead(403);
      res.end();
      return;
    }
    const body = fs.readFileSync(file);
    res.writeHead(200, {
      'Content-Type': file.endsWith('.html') ? 'text/html; charset=utf-8' : 'application/octet-stream',
      'Cache-Control': 'no-store',
    });
    res.end(body);
  } catch (e) {
    res.writeHead(e.code === 'ENOENT' ? 404 : 500, { 'Content-Type': 'text/plain; charset=utf-8' });
    res.end(String(e.message));
  }
}).listen(PORT, () => console.log('미리보기: http://localhost:' + PORT + '/index.html'));
