// 자동으로 만든 파일입니다. node dev/build-pwa.js 로 다시 만드세요.
// 화면 파일은 캐시 먼저(빠르게, 오프라인에서도 열림), 서버 호출(POST)은 건드리지 않고 네트워크로 보낸다.
// 글꼴·그래프 도구 같은 바깥 파일은 받은 것을 쓰고 뒤에서 새로 받아 둔다.
var VERSION = '55e9bf1a1edd';
var CACHE = 'attendance-' + VERSION;
var CDN_CACHE = 'attendance-cdn';
var FILES = ["./","index.html","config.js","manifest.json","icons/icon-192.png","icons/icon-512.png","icons/maskable-512.png","icons/apple-touch-icon.png"];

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
  if (/(^|\.)(jsdelivr\.net|cdnjs\.cloudflare\.com)$/.test(url.hostname)) {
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
