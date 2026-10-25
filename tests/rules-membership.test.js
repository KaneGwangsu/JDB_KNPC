const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const R = load(['src/Rules.gs']);

const st = (id, 이름, 반, 뺀주일, 등록일) => ({ 학생ID: id, 구분: '학생', 이름, 학년: '1학년', 반, 뺀주일, 등록일: 등록일 || '2026-01-04' });
const ev = (id, 종류, 이전, 이후, 적용주일) => ({ 처리일시: 적용주일 + ' 09:00', 학생ID: id, 이름: '', 종류, 이전, 이후, 적용주일 });
const data = {
  students: [
    st('S1', '강현성', '1학년 1반', ''),
    st('S2', '라온유', '1학년 3반', ''),
    st('S3', '다은비', '1학년 1반', ''),
    st('S4', '마서진', '1학년 1반', '2026-10-11'),
    st('S5', '나민준', '1학년 1반', '', '2026-10-11'),
    st('S6', '바하늘', '1학년 1반', '', '2026-10-18'),
  ],
  history: [
    ev('S1', '등록', '', '1학년 1반', '2026-01-04'),
    ev('S2', '등록', '', '1학년 2반', '2026-01-04'),
    ev('S2', '반이동', '1학년 2반', '1학년 3반', '2026-10-04'),
    ev('S3', '등록', '', '1학년 1반', '2026-01-04'),
    ev('S4', '등록', '', '1학년 1반', '2026-01-04'),
    ev('S4', '빼기', '', '', '2026-10-11'),
    ev('S5', '등록', '', '1학년 1반', '2026-10-11'),
  ],
  attendance: [
    { 날짜: '2026-10-11', 학생ID: 'S1', 이름: '강현성', 반: '1학년 1반', 구분: '학생', 상태: '출석', 사유: '', 저장시각: '' },
    { 날짜: '2026-10-18', 학생ID: 'S4', 이름: '마서진', 반: '1학년 1반', 구분: '학생', 상태: '결석', 사유: '이사', 저장시각: '' },
  ],
};
const eventsOf = id => data.history.filter(e => e.학생ID === id);
const ids = list => plain(list).map(m => m.학생ID);

test('membershipAt: 반 이동 전후', () => {
  const s2 = data.students[1];
  assert.deepEqual(plain(R.membershipAt(s2, eventsOf('S2'), '2026-09-27')), { 반: '1학년 2반' });
  assert.deepEqual(plain(R.membershipAt(s2, eventsOf('S2'), '2026-10-04')), { 반: '1학년 3반' });
});
test('membershipAt: 등록 전이면 null (이력이 없으면 등록일로 판단)', () => {
  assert.equal(R.membershipAt(data.students[4], eventsOf('S5'), '2026-10-04'), null);
  assert.equal(R.membershipAt(data.students[5], [], '2026-10-11'), null);
});
test('membershipAt: 빼기·다시넣기 앞뒤', () => {
  const s = { 학생ID: 'S9', 반: '1학년 1반', 뺀주일: '', 등록일: '2026-01-04' };
  const evs = [ev('S9', '빼기', '', '', '2026-10-11'), ev('S9', '다시넣기', '', '', '2026-10-25')];
  assert.deepEqual(plain(R.membershipAt(s, evs, '2026-10-04')), { 반: '1학년 1반' });
  assert.equal(R.membershipAt(s, evs, '2026-10-18'), null);
  assert.deepEqual(plain(R.membershipAt(s, evs, '2026-10-25')), { 반: '1학년 1반' });
  const gone = Object.assign({}, s, { 뺀주일: '2026-10-11' });
  assert.equal(R.membershipAt(gone, [ev('S9', '빼기', '', '', '2026-10-11')], '2026-10-11'), null);
  assert.equal(R.membershipAt(Object.assign({}, s, { 등록일: '2026-10-18' }), [ev('S9', '새친구추가', '', '1학년 1반', '2026-10-18')], '2026-10-11'), null);
});
test('rosterAt: 등록 시점을 따르고, 뺀 사람은 그 주부터 빠진다', () => {
  assert.deepEqual(ids(R.rosterAt(data, '1학년 1반', '2026-10-04')), ['S1', 'S3', 'S4']);
  const oct11 = plain(R.rosterAt(data, '1학년 1반', '2026-10-11'));
  assert.deepEqual(oct11.map(m => m.학생ID), ['S1', 'S5', 'S3']);
  assert.equal(oct11[0].상태, '출석');
  assert.equal(oct11[1].상태, '');
  assert.ok(oct11.every(m => m.장기결석 === false));
});
test('rosterAt: 그날 기록의 예외 표시', () => {
  const d2 = Object.assign({}, data, { attendance: [{ 날짜: '2026-10-04', 학생ID: 'S1', 이름: '강현성', 반: '1학년 1반', 구분: '학생', 상태: '출석', 사유: '병원', 예외: '예외' }] });
  const m = plain(R.rosterAt(d2, '1학년 1반', '2026-10-04')).find(x => x.학생ID === 'S1');
  assert.deepEqual([m.상태, m.예외], ['출석', true]);
});
test('rosterAt: 뺀 사람도 그날 기록이 있으면 보인다', () => {
  const m = plain(R.rosterAt(data, '1학년 1반', '2026-10-18')).find(x => x.학생ID === 'S4');
  assert.deepEqual([m.상태, m.사유], ['결석', '이사']);
});
test('rosterAt: 반 이동 전 날짜는 이전 반 명단에 있다', () => {
  assert.deepEqual(ids(R.rosterAt(data, '1학년 2반', '2026-09-27')), ['S2']);
  assert.deepEqual(ids(R.rosterAt(data, '1학년 2반', '2026-10-04')), []);
});
test('addDisplayNames', () => {
  const m = (id, 이름, 학년) => ({ 학생ID: id, 이름, 학년 });
  assert.deepEqual(plain(R.addDisplayNames([m('S7', '김하윤', '2학년'), m('S8', '김하윤', '3학년'), m('S1', '강현성', '1학년')])).map(x => x.표시이름),
    ['김하윤 (2학년)', '김하윤 (3학년)', '강현성']);
  assert.deepEqual(plain(R.addDisplayNames([m('S7', '김하윤', '2학년'), m('S8', '김하윤', '2학년')])).map(x => x.표시이름),
    ['김하윤 (S7)', '김하윤 (S8)']);
});
test('rosterAt: 담임교사가 맨 위', () => {
  const d2 = Object.assign({}, data, { students: data.students.concat([{ 학생ID: 'H1', 구분: '담임교사', 이름: '하선생', 학년: '1학년', 반: '1학년 1반', 뺀주일: '', 등록일: '2026-01-04' }]) });
  assert.equal(R.rosterAt(d2, '1학년 1반', '2026-10-04')[0].학생ID, 'H1');
});

test('membershipAt: 같은 주일·같은 분에 빼고 다시 넣으면 앞 주에는 그대로 그 반이다', () => {
  const s = st('S9', '가', '3학년 6반', '');
  const out = { 처리일시: '2026-10-24 15:00', 학생ID: 'S9', 이름: '가', 종류: '빼기', 이전: '', 이후: '', 적용주일: '2026-10-18' };
  const back = Object.assign({}, out, { 종류: '다시넣기' });
  // _row가 없으면 배열 뒤쪽이 나중에 쓴 것
  assert.deepEqual(plain(R.membershipAt(s, [out, back], '2026-10-11')), { 반: '3학년 6반' });
  assert.deepEqual(plain(R.membershipAt(s, [out, back], '2026-10-18')), { 반: '3학년 6반' });
  // _row가 있으면 큰 줄 번호가 나중에 쓴 것 (배열 순서와 상관없이)
  const rows = [Object.assign({}, back, { _row: 9 }), Object.assign({}, out, { _row: 8 })];
  assert.deepEqual(plain(R.membershipAt(s, rows, '2026-10-11')), { 반: '3학년 6반' });
});
