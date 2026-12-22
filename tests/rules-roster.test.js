const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const R = load(['src/Rules.gs']);

const rows = [
  { 구분: '학생', 이름: '강현성', 학년: '1학년', 반: '1반', 담당교사: '김형석' },
  { 구분: '학생', 이름: '박나원', 학년: '1학년', 반: '1반', 담당교사: '김형석' },
  { 구분: '학생', 이름: '강현성', 학년: '2학년', 반: '3반', 담당교사: '권은정' },
  { 구분: '학생', 이름: '김하윤', 학년: '1학년', 반: '성경고사반', 담당교사: '조태호' },
  { 구분: '학생', 이름: '서태아', 학년: '1학년', 반: '새친구반', 담당교사: '신민규' },
  { 구분: '학생', 이름: '윤예서', 학년: '2학년', 반: '새친구반', 담당교사: '신민규' },
  { 구분: '행정교사', 이름: '정재현', 학년: '', 반: '행정팀', 담당교사: '정재현' },
];

test('classKeyOf', () => {
  assert.equal(R.classKeyOf('1학년', '1반'), '1학년 1반');
  assert.equal(R.classKeyOf('2학년', '10반'), '2학년 10반');
  assert.equal(R.classKeyOf('1학년', '성경고사반'), '1학년 성경고사반');
  assert.equal(R.classKeyOf('', '성경고사반'), '성경고사반');
  assert.equal(R.classKeyOf('2학년', '새친구반'), '새친구반');
  assert.equal(R.classKeyOf('', '행정팀'), '행정팀');
});
test('buildRoster: 반 순서, 학년과 상관없는 반, ID, 등록 이력', () => {
  const r = plain(R.buildRoster(rows, '2026-01-04', '2026-01-04 09:00'));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.classes.map(c => c.반), ['1학년 1반', '1학년 성경고사반', '2학년 3반', '새친구반', '행정팀']);
  assert.deepEqual(r.classes[1], { 반: '1학년 성경고사반', 학년: '1학년', 반이름: '성경고사반', 담당교사: '조태호', 구분: '학생', 순서: 2 });
  assert.equal(r.classes[4].구분, '행정교사');
  assert.deepEqual(r.students.map(s => s.학생ID), ['S0001', 'S0002', 'S0003', 'S0004', 'S0005', 'S0006', 'T0001', 'H0001', 'H0002', 'H0003', 'H0004']);
  assert.deepEqual(r.students[2], { 학생ID: 'S0003', 구분: '학생', 이름: '강현성', 학년: '2학년', 반: '2학년 3반', 뺀주일: '', 등록일: '2026-01-04' });
  assert.equal(r.history.length, 11);
  assert.deepEqual(r.history[0], { 처리일시: '2026-01-04 09:00', 학생ID: 'S0001', 이름: '강현성', 종류: '등록', 이전: '', 이후: '1학년 1반', 적용주일: '2026-01-04', 처리자: '명단' });
});
test('buildRoster: 앞뒤 공백과 빈 줄을 정리한다', () => {
  const r = plain(R.buildRoster([
    { 구분: ' 학생', 이름: ' 강현성 ', 학년: '1학년 ', 반: ' 1반', 담당교사: '김형석 ' },
    { 구분: '', 이름: '', 학년: '', 반: '', 담당교사: '' },
  ], '2026-01-04', '2026-01-04 09:00'));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.students.map(s => s.이름), ['강현성', '김형석']);
  assert.equal(r.students[0].반, '1학년 1반');
  assert.equal(r.classes[0].담당교사, '김형석');
});
test('buildRoster: 잘못된 줄을 줄 번호와 함께 알려 준다', () => {
  const base = { 구분: '학생', 이름: '가', 학년: '1학년', 반: '1반', 담당교사: '김형석' };
  const r = plain(R.buildRoster([
    Object.assign({}, base, { 이름: '', _row: 2 }),
    Object.assign({}, base, { 구분: '선생님', _row: 3 }),
    Object.assign({}, base, { 학년: '4학년', _row: 4 }),
    Object.assign({}, base, { 학년: '', 반: '2반', _row: 5 }),
    Object.assign({}, base, { 반: '', _row: 6 }),
    Object.assign({}, base, { _row: 7 }),
    Object.assign({}, base, { 담당교사: '이영희', _row: 8 }),
  ], '2026-01-04', '2026-01-04 09:00'));
  assert.deepEqual(r.errors, [
    '2번째 줄: 이름이 비어 있어요',
    "3번째 줄: 구분은 '학생' 또는 '행정교사'여야 해요",
    '4번째 줄: 학년은 1학년, 2학년, 3학년 중 하나여야 해요',
    '5번째 줄: 2반은 학년이 필요해요',
    '6번째 줄: 반이 비어 있어요',
    '1학년 1반: 담당교사가 줄마다 달라요 (김형석, 이영희)',
  ]);
  assert.deepEqual(r.students, []);
});
test('validateRosterHeader', () => {
  assert.deepEqual(plain(R.validateRosterHeader(['구분', '이름', '학년', '반', '담당교사', '비고'])), []);
  assert.deepEqual(plain(R.validateRosterHeader(['구분', '이름', '학년', '반'])), ["열 이름이 달라요: '담당교사' 열이 없어요"]);
});

test('buildRoster: 반마다 담임교사 한 명을 만든다', () => {
  const rows = [
    { 구분: '학생', 이름: '가', 학년: '1학년', 반: '1반', 담당교사: '김선생' },
    { 구분: '학생', 이름: '나', 학년: '1학년', 반: '2반', 담당교사: '이선생' },
    { 구분: '학생', 이름: '다', 학년: '2학년', 반: '1반', 담당교사: '김선생' },
    { 구분: '학생', 이름: '라', 학년: '1학년', 반: '새친구반', 담당교사: '박선생' },
    { 구분: '행정교사', 이름: '정팀장', 학년: '', 반: '행정팀', 담당교사: '정팀장' },
  ];
  const r = plain(R.buildRoster(rows, '2026-01-04', '2026-01-04 09:00'));
  const t = r.students.filter(s => s.구분 === '담임교사');
  assert.deepEqual(t.map(s => [s.학생ID, s.이름, s.반, s.학년]),
    [['H0001', '김선생', '1학년 1반', '1학년'], ['H0002', '이선생', '1학년 2반', '1학년'], ['H0003', '박선생', '새친구반', '']]);
  assert.ok(t.every(s => s.뺀주일 === '' && s.등록일 === '2026-01-04'));
  assert.ok(r.history.some(h => h.학생ID === 'H0003' && h.종류 === '등록' && h.이후 === '새친구반'));
  assert.deepEqual(r.students.slice(0, 5).map(s => s.학생ID), ['S0001', 'S0002', 'S0003', 'S0004', 'T0001']);
});
test('buildRoster: 엑셀 구분에 담임교사를 적으면 받지 않는다', () => {
  const r = R.buildRoster([{ 구분: '담임교사', 이름: '김', 학년: '1학년', 반: '1반', 담당교사: '김' }], '2026-01-04', 's');
  assert.deepEqual(plain(r.errors), ['2번째 줄: 담임교사는 담당교사 열에서 자동으로 만들어져요']);
});

test('buildRoster: 성경고사반은 학년마다 따로 (담당이 달라도 된다), 학년을 비우면 하나', () => {
  const r = plain(R.buildRoster([
    { 구분: '학생', 이름: '가', 학년: '1학년', 반: '성경고사반', 담당교사: '황보영' },
    { 구분: '학생', 이름: '나', 학년: '2학년', 반: '성경고사반', 담당교사: '정회덕' },
    { 구분: '학생', 이름: '다', 학년: '2학년', 반: '9반', 담당교사: '조안나' },
    { 구분: '학생', 이름: '라', 학년: '3학년', 반: '새친구반', 담당교사: '김예경' },
    { 구분: '학생', 이름: '마', 학년: '1학년', 반: '새친구반', 담당교사: '김예경' },
    { 구분: '행정교사', 이름: '이찬혁', 학년: '', 반: '행정/찬양팀', 담당교사: '이찬혁' },
  ], '2027-01-03', '2026-12-22 10:00'));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.classes.map(c => [c.반, c.학년, c.담당교사]), [
    ['1학년 성경고사반', '1학년', '황보영'], ['2학년 9반', '2학년', '조안나'], ['2학년 성경고사반', '2학년', '정회덕'],
    ['새친구반', '', '김예경'], ['행정/찬양팀', '', '이찬혁'],
  ]);
  assert.deepEqual(r.students.filter(s => s.구분 === '담임교사').map(s => s.이름 + '/' + s.반),
    ['황보영/1학년 성경고사반', '조안나/2학년 9반', '정회덕/2학년 성경고사반', '김예경/새친구반']);
  const one = plain(R.buildRoster([{ 구분: '학생', 이름: '가', 학년: '', 반: '성경고사반', 담당교사: '조태호' }], '2027-01-03', 'x'));
  assert.deepEqual(one.classes.map(c => c.반), ['성경고사반']);
});
test('buildRoster: 구분·이름을 비우고 반·담당교사만 적으면 학생 없는 반을 만든다', () => {
  const r = plain(R.buildRoster([
    { 구분: '학생', 이름: '가', 학년: '3학년', 반: '1반', 담당교사: '김경애' },
    { 구분: '', 이름: '', 학년: '', 반: '새친구반', 담당교사: '김예경' },
    { 구분: '행정교사', 이름: '이찬혁', 학년: '', 반: '행정/찬양팀', 담당교사: '이찬혁' },
  ], '2027-01-03', 'x'));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.classes.map(c => [c.반, c.구분, c.담당교사]), [['3학년 1반', '학생', '김경애'], ['새친구반', '학생', '김예경'], ['행정/찬양팀', '행정교사', '이찬혁']]);
  assert.deepEqual(r.students.map(s => s.이름), ['가', '이찬혁', '김경애', '김예경']);
  assert.deepEqual(plain(R.buildRoster([{ 구분: '', 이름: '', 학년: '', 반: '3반', 담당교사: '나' }], '2027-01-03', 'x')).errors, ['2번째 줄: 3반은 학년이 필요해요']);
  assert.ok(plain(R.buildRoster([{ 구분: '', 이름: '', 학년: '', 반: '새친구반', 담당교사: '' }], '2027-01-03', 'x')).errors.length > 0);
});
