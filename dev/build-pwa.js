// PWA 화면 파일(docs/)을 만든다. GitHub Pages가 docs/ 폴더를 그대로 인터넷에 올린다.
// 실행: node dev/build-pwa.js   (src의 화면 파일을 고친 뒤에는 다시 실행해서 커밋한다)
//
// 화면 코드는 Apps Script 화면과 같은 src/*.html을 쓴다. 서버만 google.script.run 대신
// config.js의 API_URL(Apps Script JSON 창구)로 부른다 (App.html의 usesFetchApi).
// config.js는 처음 한 번만 만들고 다시 덮어쓰지 않는다 (서버 주소를 사람이 적어 넣는 곳).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const ROOT = path.resolve(__dirname, '..');
const OUT = path.join(ROOT, 'docs');
const PAGES = ['attendance', 'board', 'dashboard', 'admin'];
const THEME = '#3182f6';
const BG = '#f2f4f6';

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8').replace(/\r\n/g, '\n');
}

// ── 아이콘 (의존성 없이 PNG를 직접 만든다) ─────────────────
// 파란 바탕에 흰 체크 표시. full=true면 네모 가득(maskable·아이폰), 아니면 둥근 모서리 + 투명 바탕.

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();

function crc32(buf) {
  let c = 0xffffffff;
  for (const b of buf) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}

function encodePng(size, rgba) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

function segDist(px, py, ax, ay, bx, by) {
  const dx = bx - ax, dy = by - ay;
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / (dx * dx + dy * dy)));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

function makeIcon(size, full) {
  const S = 4; // 4×4 표본으로 가장자리를 부드럽게
  const rgba = Buffer.alloc(size * size * 4);
  const blue = [0x31, 0x82, 0xf6];
  // 체크 표시: 단위 좌표(0~1). maskable은 가운데 안전 영역(80%) 안에 들도록 조금 작게.
  const scale = full ? 0.8 : 1;
  const P = [[0.28, 0.52], [0.44, 0.67], [0.73, 0.36]].map(([x, y]) => [0.5 + (x - 0.5) * scale, 0.5 + (y - 0.5) * scale]);
  const stroke = 0.075 * scale;
  const radius = 0.22;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let inside = 0, white = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const u = (x + (sx + 0.5) / S) / size;
          const v = (y + (sy + 0.5) / S) / size;
          let inBox = true;
          if (!full) {
            const cx = Math.min(Math.max(u, radius), 1 - radius);
            const cy = Math.min(Math.max(v, radius), 1 - radius);
            inBox = Math.hypot(u - cx, v - cy) <= radius;
          }
          if (!inBox) continue;
          inside++;
          const d = Math.min(segDist(u, v, P[0][0], P[0][1], P[1][0], P[1][1]), segDist(u, v, P[1][0], P[1][1], P[2][0], P[2][1]));
          if (d <= stroke / 2) white++;
        }
      }
      const i = (y * size + x) * 4;
      const n = S * S;
      const w = white / Math.max(1, inside);
      rgba[i] = Math.round(blue[0] + (255 - blue[0]) * w);
      rgba[i + 1] = Math.round(blue[1] + (255 - blue[1]) * w);
      rgba[i + 2] = Math.round(blue[2] + (255 - blue[2]) * w);
      rgba[i + 3] = Math.round(255 * inside / n);
    }
  }
  return encodePng(size, rgba);
}

const ICONS = [
  { file: 'icons/icon-192.png', size: 192, full: false },
  { file: 'icons/icon-512.png', size: 512, full: false },
  { file: 'icons/maskable-512.png', size: 512, full: true },
  { file: 'icons/apple-touch-icon.png', size: 180, full: true },
];

// ── 화면 ────────────────────────────────────────────

const HEAD_TAGS = [
  '<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover">',
  '<title>중등부 출석부</title>',
  '<meta name="theme-color" content="' + THEME + '">',
  '<link rel="manifest" href="manifest.json">',
  '<link rel="icon" href="icons/icon-192.png" type="image/png">',
  '<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">',
  '<meta name="apple-mobile-web-app-capable" content="yes">',
  '<meta name="mobile-web-app-capable" content="yes">',
  '<meta name="apple-mobile-web-app-status-bar-style" content="default">',
  '<meta name="apple-mobile-web-app-title" content="중등부 출석부">',
].join('\n  ');

// 주소의 ?page= 값으로 화면을 고른다 (Apps Script의 doGet과 같은 규칙).
const PAGE_SCRIPT = '<script src="config.js"></script>\n  <script>var PAGE = (function () { var p = new URLSearchParams(location.search).get(\'page\'); return ' +
  JSON.stringify(PAGES) + '.indexOf(p) >= 0 ? p : \'attendance\'; })(); var BASE_URL = \'./\';</script>';

// 서비스 워커 등록. 새 버전이 자리를 잡으면(controllerchange) 화면을 한 번만 새로 고쳐, 옛 화면이 남지 않게 한다.
// 처음 설치(원래 controller 없음)일 때는 새로 고치지 않는다. 열 때마다 새 버전이 있는지 확인한다.
const SW_REGISTER = `<script>
if ('serviceWorker' in navigator) {
  var hadController = !!navigator.serviceWorker.controller;
  var reloaded = false;
  navigator.serviceWorker.addEventListener('controllerchange', function () {
    if (!hadController || reloaded) return;
    reloaded = true;
    window.location.reload();
  });
  window.addEventListener('load', function () {
    navigator.serviceWorker.register('sw.js').then(function (reg) { reg.update(); }).catch(function () {});
  });
}
</script>`;

function buildIndex() {
  let html = read('src/Index.html');
  html = html.replace(/<\?!= include\('(\w+)'\) \?>/g, (_, name) => read('src/' + name + '.html'));
  html = html.replace('<meta charset="utf-8">', (tag) => tag + '\n  ' + HEAD_TAGS);
  const pageLine = /<script>var PAGE = <\?!= JSON\.stringify\(page\) \?>; var BASE_URL = <\?!= JSON\.stringify\(baseUrl\) \?>;<\/script>/;
  if (!pageLine.test(html)) throw new Error('Index.html의 PAGE 줄을 찾지 못했어요');
  html = html.replace(pageLine, () => PAGE_SCRIPT);
  html = html.replace('<script>startApp();</script>', (line) => line + '\n  ' + SW_REGISTER);
  if (html.includes('<?')) throw new Error('Apps Script 템플릿 조각이 남았어요');
  return html;
}

function buildManifest() {
  return JSON.stringify({
    name: '중등부 출석부',
    short_name: '출석부',
    lang: 'ko',
    start_url: './',
    scope: './',
    display: 'standalone',
    orientation: 'portrait',
    theme_color: THEME,
    background_color: BG,
    icons: [
      { src: 'icons/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
      { src: 'icons/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
      { src: 'icons/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  }, null, 2) + '\n';
}

// 캐시 이름(버전)은 화면 파일 내용으로 정한다. 내용이 바뀌면 버전도 바뀌어 휴대폰 캐시가 새로 바뀐다.
function buildServiceWorker(files, version) {
  return `// 자동으로 만든 파일입니다. node dev/build-pwa.js 로 다시 만드세요.
// 화면 파일은 캐시 먼저(빠르게, 오프라인에서도 열림), 서버 호출(POST)은 건드리지 않고 네트워크로 보낸다.
// 글꼴·그래프 도구 같은 바깥 파일은 받은 것을 쓰고 뒤에서 새로 받아 둔다.
var VERSION = '${version}';
var CACHE = 'attendance-' + VERSION;
var CDN_CACHE = 'attendance-cdn';
var FILES = ${JSON.stringify(files)};

self.addEventListener('install', function (event) {
  // cache: 'reload' = 브라우저가 기억해 둔 옛 파일(HTTP 캐시) 말고 꼭 새로 받는다.
  event.waitUntil(caches.open(CACHE).then(function (cache) {
    return cache.addAll(FILES.map(function (f) { return new Request(f, { cache: 'reload' }); }));
  }).then(function () { return self.skipWaiting(); }));
});

self.addEventListener('activate', function (event) {
  event.waitUntil(caches.keys().then(function (keys) {
    return Promise.all(keys.filter(function (k) { return k !== CACHE && k !== CDN_CACHE; }).map(function (k) { return caches.delete(k); }));
  }).then(function () { return self.clients.claim(); }));
});

self.addEventListener('fetch', function (event) {
  var req = event.request;
  if (req.method !== 'GET') return;
  var url = new URL(req.url);
  if (url.origin === self.location.origin) {
    // 서버 주소(config.js)는 인터넷 먼저, 안 되면 캐시. 주소를 바꾸면 바로 반영되게.
    if (url.pathname.slice(-10) === '/config.js') {
      event.respondWith(caches.open(CACHE).then(function (cache) {
        return fetch(req, { cache: 'no-store' }).then(function (res) {
          if (res && res.ok) cache.put('config.js', res.clone());
          return res;
        }).catch(function () { return cache.match('config.js', { ignoreSearch: true }); });
      }));
      return;
    }
    // 같은 사이트: 캐시 먼저. 화면 주소(?page=…)는 index.html 하나로 본다.
    var key = req.mode === 'navigate' ? 'index.html' : req;
    event.respondWith(caches.open(CACHE).then(function (cache) {
      return cache.match(key, { ignoreSearch: true }).then(function (hit) {
        return hit || fetch(req);
      });
    }));
    return;
  }
  if (/(^|\\.)(jsdelivr\\.net|cdnjs\\.cloudflare\\.com)$/.test(url.hostname)) {
    event.respondWith(caches.open(CDN_CACHE).then(function (cache) {
      return cache.match(req).then(function (hit) {
        var fresh = fetch(req).then(function (res) {
          if (res && (res.ok || res.type === 'opaque')) cache.put(req, res.clone());
          return res;
        }).catch(function () { return hit; });
        return hit || fresh;
      });
    }));
  }
  // 그 밖(Apps Script 서버 등)은 네트워크 그대로
});
`;
}

const CONFIG_TEMPLATE = `// 서버 주소 한 곳. Apps Script에서 "새 배포"로 만든 웹 앱 URL(…/exec)을 따옴표 안에 넣는다.
// 비밀번호는 여기에 넣지 않는다 (이 파일은 인터넷에 공개된다).
var API_URL = '';
`;

// 만들 파일 { 상대 경로: Buffer }. config.js는 없을 때만 넣는다.
function buildAll(existingConfig) {
  const out = {};
  out['index.html'] = Buffer.from(buildIndex());
  out['manifest.json'] = Buffer.from(buildManifest());
  out['.nojekyll'] = Buffer.from('');
  for (const icon of ICONS) out[icon.file] = makeIcon(icon.size, icon.full);
  const config = existingConfig === null ? CONFIG_TEMPLATE : existingConfig;
  if (existingConfig === null) out['config.js'] = Buffer.from(config);
  const cached = ['./', 'index.html', 'config.js', 'manifest.json'].concat(ICONS.map((i) => i.file));
  const hash = crypto.createHash('sha256');
  for (const name of Object.keys(out).sort()) hash.update(name).update(out[name]);
  hash.update(config);
  out['sw.js'] = Buffer.from(buildServiceWorker(cached, hash.digest('hex').slice(0, 12)));
  return out;
}

function readConfig() {
  const file = path.join(OUT, 'config.js');
  return fs.existsSync(file) ? fs.readFileSync(file, 'utf8') : null;
}

function writeAll() {
  const out = buildAll(readConfig());
  for (const [rel, buf] of Object.entries(out)) {
    const file = path.join(OUT, rel);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, buf);
  }
  return Object.keys(out);
}

if (require.main === module) console.log('docs/ ' + writeAll().join(', '));

module.exports = { buildAll, readConfig, OUT };
