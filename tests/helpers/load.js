// Apps Script 파일(.gs)과 화면 파일(.html)의 스크립트를 한 vm 문맥에 올려
// 테스트에서 함수를 부를 수 있게 한다. Apps Script처럼 모든 파일이 전역을 함께 쓴다.
process.env.TZ = 'Asia/Seoul';

const fs = require('fs');
const path = require('path');
const vm = require('vm');

const ROOT = path.resolve(__dirname, '..', '..');

function scriptsOf(file, text) {
  if (!file.endsWith('.html')) return [text];
  const blocks = [];
  const re = /<script(\s[^>]*)?>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(text))) {
    if (m[1] && /\ssrc\s*=/.test(m[1])) continue;
    blocks.push(m[2]);
  }
  return blocks;
}

// globals: Apps Script 서비스 흉내(SpreadsheetApp 등)를 넣을 때 쓴다.
function load(files, globals) {
  const memory = {};
  const ctx = vm.createContext(Object.assign({
    console,
    setTimeout,
    clearTimeout,
    document: { addEventListener() {}, getElementById() { return null; } },
    window: { addEventListener() {}, removeEventListener() {} },
    localStorage: {
      getItem(k) { return Object.prototype.hasOwnProperty.call(memory, k) ? memory[k] : null; },
      setItem(k, v) { memory[k] = String(v); },
      removeItem(k) { delete memory[k]; },
    },
  }, globals || {}));
  for (const file of files) {
    const full = path.join(ROOT, file);
    const text = fs.readFileSync(full, 'utf8');
    for (const code of scriptsOf(file, text)) {
      vm.runInContext(code, ctx, { filename: full });
    }
  }
  return ctx;
}

function plain(value) {
  return JSON.parse(JSON.stringify(value));
}

module.exports = { load, plain };
