// .gs 파일 11개를 한 파일(deploy/Code.gs)로 합친다. Apps Script에 붙여 넣는 파일 수를 줄이기 위한 것.
// 실행: node dev/build-deploy.js   (src를 고친 뒤에는 다시 실행해서 새로 만든다)
const fs = require('fs');
const path = require('path');
const ROOT = path.resolve(__dirname, '..');
const ORDER = ['Rules', 'Stats', 'TestData', 'Data', 'Auth', 'Api', 'AdminApi', 'BoardApi', 'Setup', 'Router', 'Code'];
const parts = ORDER.map((n) => `// ═══ ${n}.gs ═══\n` + fs.readFileSync(path.join(ROOT, 'src', n + '.gs'), 'utf8').replace(/\r\n/g, '\n'));
const out = '// 자동으로 합친 파일입니다. 고치려면 src/*.gs를 고치고 node dev/build-deploy.js를 다시 실행하세요.\n\n' + parts.join('\n');
fs.mkdirSync(path.join(ROOT, 'deploy'), { recursive: true });
fs.writeFileSync(path.join(ROOT, 'deploy', 'Code.gs'), out);
console.log('deploy/Code.gs', out.split('\n').length + '줄');
