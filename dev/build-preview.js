// 컴퓨터 브라우저에서 화면을 미리 보는 파일(dev/out/index.html)을 만든다.
// Apps Script 템플릿 조각을 실제 내용으로 바꾸고, 서버 코드와 가짜 서버(dev/mock-run.js)를 끼워 넣는다.
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..');
const SERVER_FILES = ['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs', 'src/Data.gs', 'src/Setup.gs', 'src/Auth.gs', 'src/Api.gs', 'src/AdminApi.gs', 'src/BoardApi.gs', 'dev/fake-data.js', 'dev/mock-run.js'];

function read(rel) {
  return fs.readFileSync(path.join(ROOT, rel), 'utf8');
}

function buildPreview() {
  let html = read('src/Index.html');
  html = html.replace(/<\?!= include\('(\w+)'\) \?>/g, (_, name) => read('src/' + name + '.html'));
  html = html.replace('<?!= JSON.stringify(page) ?>', () => '"attendance"');
  html = html.replace('<?!= JSON.stringify(baseUrl) ?>', () => '"index.html"');
  // 실제 웹앱에서는 Code.gs의 addMetaTag가 붙이는 태그
  html = html.replace('<meta charset="utf-8">', (tag) => tag + '\n  <meta name="viewport" content="width=device-width, initial-scale=1">');
  const bundle = '<script>\n' + SERVER_FILES.map(read).join('\n;\n') + '\n</script>';
  html = html.replace(/<script>var PAGE[^\n]*<\/script>/, (line) => line + '\n' + bundle);
  const outDir = path.join(ROOT, 'dev', 'out');
  fs.mkdirSync(outDir, { recursive: true });
  const outFile = path.join(outDir, 'index.html');
  fs.writeFileSync(outFile, html);
  return outFile;
}

if (require.main === module) console.log(buildPreview());

module.exports = { buildPreview };
