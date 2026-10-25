// reference/attendance_2026.json을 getDashboardData 모양으로 바꾼다 (이름을 id로, 교사는 담임교사로).
const fs = require('fs');
const path = require('path');

const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', '..', 'reference', 'attendance_2026.json'), 'utf8'));

function fromReference(rows) {
  const weeks = Object.keys(rows[0]).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
  const cls = c => c.split('-')[0] + '학년 ' + c.split('-')[1] + '반';
  const roster = rows.map(r => Object.assign({}, r, {
    id: r.name, display: r.name, role: r.role === '교사' ? '담임교사' : '학생', cls: cls(r.cls), status: '재적',
    moves: [{ from: weeks[0], cls: cls(r.cls), status: '재적' }],
  }));
  const keys = [...new Set(roster.map(r => r.cls))].sort();
  return {
    시작주일: weeks[0], 최근주일: weeks[weeks.length - 1], weeks, excluded: [], 기준: { 연속결석: 3, 등반: 3 },
    classes: keys.map((k, i) => ({ key: k, grade: Number(k[0]), name: k.slice(4), teacher: '', kind: '학생', order: i + 1 })),
    roster,
  };
}

module.exports = { raw, fromReference };
