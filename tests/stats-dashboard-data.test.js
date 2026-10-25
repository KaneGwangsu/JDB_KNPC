const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const { makeData, makeArgs, testData: d } = require('./helpers/dash-data');
const data = makeData();
const person = id => data.roster.find(p => p.id === id);

test('머리 정보', () => {
  assert.deepEqual([data.학년도, data.시작주일, data.최근주일, data.기준시각], ['2026', '2026-08-30', '2026-10-18', '2026-10-24 15:00']);
  assert.deepEqual(data.기준, { 장기결석: 3, 등반: 3 });
  assert.equal(data.weeks.length, 8);
  assert.deepEqual(data.excluded, [{ week: '2026-10-04', reason: '테스트 수련회' }]);
  assert.deepEqual(data.classes[0], { key: '1학년 1반', grade: 1, name: '1반', teacher: d.classes[0].담당교사, kind: '학생', order: 1 });
  assert.equal(data.classes.find(c => c.key === '행정팀').grade, null);
});
test('사람 한 줄: 1/0/칸 없음', () => {
  const s = person(d.cases.streak);
  assert.deepEqual([s.role, s.grade, s.cls, s.removed], ['학생', 2, '2학년 1반', '']);
  assert.deepEqual(data.weeks.map(w => (w in s ? s[w] : '없음')), [1, 1, 1, 0, '없음', 0, 0, 0]);
  assert.ok(!('clsAt' in s));
  assert.deepEqual(s.moves, [{ from: '2026-08-30', cls: '2학년 1반' }]);
  assert.ok(!('status' in s));
  assert.equal(data.roster.filter(p => p.role === '담임교사').length, 26);
  assert.equal(data.roster.filter(p => p.role === '행정교사').length, 10);
  const t = data.roster.find(p => p.role === '담임교사' && p.cls === '2학년 1반');
  assert.equal(t.grade, 2);
  assert.equal(data.roster.find(p => p.role === '담임교사' && p.cls === '새친구반').grade, null);
});
test('반 이동과 명단에서 뺀 학생', () => {
  const m = person(d.cases.moved);
  assert.deepEqual(m.clsAt, { '2026-08-30': '1학년 2반', '2026-09-06': '1학년 2반', '2026-09-13': '1학년 2반' });
  assert.deepEqual(m.moves, [{ from: '2026-08-30', cls: '1학년 2반' }, { from: '2026-09-20', cls: '1학년 3반' }]);
  const gone = person(d.cases.removed);
  assert.equal(gone.removed, '2026-10-11');
  assert.deepEqual(gone.moves, [{ from: '2026-08-30', cls: '2학년 2반' }, { from: '2026-10-11', cls: '' }]);
  assert.equal(person(d.cases.longAbsent).removed, '');
});
test('같은 반 동명이인은 display로 구분', () => {
  const names = d.cases.sameNameSameClass.map(id => person(id).display).sort();
  assert.deepEqual(names, ['김하윤 (2학년)', '김하윤 (3학년)']);
});
test('사유는 펼친 데이터에 없다', () => {
  const json = JSON.stringify(data);
  assert.ok(!json.includes('병원') && !json.includes('감기') && !json.includes('사유'));
});
test('시작주일이 잘못되면 주가 비어 있다', () => {
  const S = load(['src/Rules.gs', 'src/Stats.gs']);
  const p = plain(S.buildDashboardData({ settings: { 학년도: '2026', 시작주일: '', 장기결석기준: 3, 등반기준: 3 }, endSunday: '2026-10-18', stamp: 's',
    classes: d.classes, students: d.students, history: d.history, attendance: d.attendance, excluded: [] }));
  assert.deepEqual(p.weeks, []);
  assert.ok(p.roster.length > 0 && p.roster.every(x => !('2026-10-18' in x)));
});
test('buildAbsenceReasons', () => {
  const S = load(['src/Rules.gs', 'src/Stats.gs']);
  const list = plain(S.buildAbsenceReasons(d.students, d.attendance, '2026-08-30'));
  const sr = d.cases.specialReason;
  assert.deepEqual(list.find(r => r.person === sr.학생ID && r.week === sr.날짜),
    { id: sr.학생ID + '_' + sr.날짜, person: sr.학생ID, name: d.students.find(s => s.학생ID === sr.학생ID).이름, week: sr.날짜, reason: '<b>병원</b> & "검사"', exception: false });
  assert.ok(list.length > 10 && list.every(r => r.reason !== ''));
  assert.ok(list.every((r, i) => i === 0 || list[i - 1].week <= r.week));
  assert.deepEqual(plain(S.buildAbsenceReasons(d.students, d.attendance, '2026-10-19')), []);
});

test('예외인정은 1이고 exceptions에 날짜가 있다', () => {
  const S = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs']);
  const base = makeArgs();
  const att = d.attendance.map(a => a.학생ID === d.cases.streak && a.날짜 === '2026-10-18' ? Object.assign({}, a, { 상태: '출석', 예외: '예외' }) : a);
  const p = plain(S.buildDashboardData(Object.assign({}, base, { attendance: att })));
  const s = p.roster.find(x => x.id === d.cases.streak);
  assert.equal(s['2026-10-18'], 1);
  assert.deepEqual(s.exceptions, ['2026-10-18']);
  assert.ok(!('exceptions' in p.roster.find(x => x.id !== d.cases.streak && x.role === '학생')));
  const reasons = plain(S.buildAbsenceReasons(d.students, att, '2026-08-30'));
  assert.ok(reasons.some(r => r.person === d.cases.streak && r.week === '2026-10-18' && r.exception === true));
});
