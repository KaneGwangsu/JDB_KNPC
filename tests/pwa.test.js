const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { load, plain } = require('./helpers/load');
const V = load(['src/App.html', 'src/Attendance.html']);
const { buildAll, readConfig, OUT } = require('../dev/build-pwa');

test('parseApiReply: 결과, 서버 오류 문구, 바쁨, 읽지 못함', () => {
  assert.deepEqual(plain(V.parseApiReply('{"ok":true,"result":{"a":1}}')), { a: 1 });
  assert.throws(() => V.parseApiReply('{"ok":false,"error":"Exception: 다시 로그인해 주세요"}'), { message: '다시 로그인해 주세요' });
  assert.throws(() => V.parseApiReply('<html>Too many simultaneous invocations</html>'), (e) => V.isBusyError(e.message));
  assert.throws(() => V.parseApiReply('<html>error</html>'), /서버 답을 읽지 못했어요/);
});

test('outboxPut: 같은 반·주일은 마지막 것만, 전체 반 체크는 사람을 합친다', () => {
  let list = V.outboxPut([], { key: 'class|1학년 1반|2026-11-29', fn: 'saveClassSheet', args: ['1학년 1반', '2026-11-29', [{ 학생ID: 'S1', 상태: '결석' }]] });
  list = V.outboxPut(list, { key: 'class|1학년 2반|2026-11-29', fn: 'saveClassSheet', args: ['1학년 2반', '2026-11-29', []] });
  list = V.outboxPut(list, { key: 'class|1학년 1반|2026-11-29', fn: 'saveClassSheet', args: ['1학년 1반', '2026-11-29', [{ 학생ID: 'S1', 상태: '출석' }]] });
  assert.deepEqual(plain(list).map(x => [x.key, x.args[2].length ? x.args[2][0].상태 : '']), [['class|1학년 2반|2026-11-29', ''], ['class|1학년 1반|2026-11-29', '출석']]);
  let bulk = V.outboxPut([], { key: 'bulk|2026-11-29', fn: 'saveBulkAttendance', args: ['2026-11-29', ['S1', 'S2']] });
  bulk = V.outboxPut(bulk, { key: 'bulk|2026-11-29', fn: 'saveBulkAttendance', args: ['2026-11-29', ['S2', 'S3']] });
  assert.deepEqual(plain(bulk)[0].args, ['2026-11-29', ['S1', 'S2', 'S3']]);
});

test('shouldQueue: 인터넷·서버 바쁨만 보관, 나머지 오류는 바로 알린다', () => {
  assert.equal(V.shouldQueue(new Error(V.OFFLINE_MESSAGE)), true);
  assert.equal(V.shouldQueue(new Error('다른 선생님이 저장 중이에요. 잠시 후 다시 눌러 주세요.')), true);
  assert.equal(V.shouldQueue(new Error('명단에 없는 학생이 있어요 (S9)')), false);
  assert.equal(V.shouldQueue(new Error('다시 로그인해 주세요')), false);
});

test('applyEntries: 보관함 출석을 명단에 덮어쓴다', () => {
  const ms = [{ 학생ID: 'S1', 상태: '', 사유: '', 예외: false }, { 학생ID: 'S2', 상태: '출석', 사유: '', 예외: false }];
  assert.deepEqual(plain(V.applyEntries(ms, [{ 학생ID: 'S1', 상태: '결석', 사유: '병원', 예외: true }])).map(m => [m.상태, m.사유, m.예외]),
    [['결석', '병원', true], ['출석', '', false]]);
});

test('mergeFresh: 저장해 둔 명단을 보는 사이 누른 사람만 화면 값을 남긴다', () => {
  const snap = [{ 학생ID: 'S1', 상태: '', 사유: '' }, { 학생ID: 'S2', 상태: '', 사유: '' }];
  const cur = [{ 학생ID: 'S1', 상태: '출석', 사유: '' }, { 학생ID: 'S2', 상태: '', 사유: '' }];
  const fresh = [{ 학생ID: 'S1', 상태: '', 사유: '' }, { 학생ID: 'S2', 상태: '결석', 사유: '감기' }, { 학생ID: 'S3', 상태: '', 사유: '' }];
  assert.deepEqual(plain(V.mergeFresh(fresh, cur, snap)).map(m => [m.학생ID, m.상태]), [['S1', '출석'], ['S2', '결석'], ['S3', '']]);
});

test('cachePutSheet: 최근 8개 반 명단만 남긴다', () => {
  let c = null;
  for (let i = 1; i <= 10; i++) c = V.cachePutSheet(c, 'k' + i, { n: i });
  c = V.cachePutSheet(c, 'k3x', { n: 0 });
  assert.equal(plain(c).order.length, 8);
  assert.ok(!('k1' in c.items) && !('k3' in c.items));
  assert.deepEqual(plain(c).order.slice(-1), ['k3x']);
});

test('docs/는 src와 맞게 만들어져 있다 (화면을 고친 뒤 node dev/build-pwa.js를 잊지 않게)', () => {
  const out = buildAll(readConfig());
  for (const [rel, buf] of Object.entries(out)) {
    const file = path.join(OUT, rel);
    assert.ok(fs.existsSync(file), rel + ' 없음');
    assert.ok(fs.readFileSync(file).equals(buf), rel + '가 옛날 것이에요. node dev/build-pwa.js를 실행하세요.');
  }
});

test('PWA 화면: 설치용 태그와 manifest, 비밀번호 없음', () => {
  const html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
  for (const tag of ['rel="manifest"', 'apple-touch-icon', 'apple-mobile-web-app-capable', 'apple-mobile-web-app-title', 'theme-color', 'src="config.js"', "serviceWorker.register('sw.js')"]) {
    assert.ok(html.includes(tag), tag);
  }
  assert.ok(!html.includes('<?'));
  const manifest = JSON.parse(fs.readFileSync(path.join(OUT, 'manifest.json'), 'utf8'));
  assert.equal(manifest.name, '중등부 출석부');
  assert.equal(manifest.display, 'standalone');
  assert.ok(manifest.icons.some(i => i.purpose === 'maskable'));
  for (const f of fs.readdirSync(OUT)) {
    const p = path.join(OUT, f);
    if (fs.statSync(p).isFile()) assert.ok(!/ADMIN_PASSWORD\s*=|VIEWER_PASSWORD\s*=/.test(fs.readFileSync(p, 'utf8')), f);
  }
  assert.match(fs.readFileSync(path.join(OUT, 'sw.js'), 'utf8'), /var VERSION = '[0-9a-f]{12}'/);
});

test('옛 화면이 남지 않게: 새로 받기, 서버 주소는 인터넷 먼저, 새 버전이면 한 번 새로 고침', () => {
  const sw = fs.readFileSync(path.join(OUT, 'sw.js'), 'utf8');
  assert.ok(sw.includes("cache: 'reload'"), '설치할 때 HTTP 캐시를 쓰지 않음');
  assert.ok(sw.includes("url.pathname.slice(-10) === '/config.js'") && sw.includes("cache: 'no-store'"), 'config.js는 인터넷 먼저');
  new Function(sw);
  const html = fs.readFileSync(path.join(OUT, 'index.html'), 'utf8');
  assert.ok(html.includes("addEventListener('controllerchange'") && html.includes('reg.update()'));
});

test('서버 주소도 google.script.run도 없으면 알기 쉬운 문구 (google is not defined 대신)', async () => {
  await assert.rejects(V.callServerOnce('getAppInfo', ['']), { message: V.MISSING_SERVER_MESSAGE });
});
