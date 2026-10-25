const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const R = load(['src/Rules.gs']);

const st = (id, 이름, 반, 상태, 등록일) => ({ 학생ID: id, 구분: '학생', 이름, 학년: '1학년', 반, 상태, 등록일: 등록일 || '2026-01-04' });
const ev = (id, 종류, 이전, 이후, 적용주일) => ({ 처리일시: 적용주일 + ' 09:00', 학생ID: id, 이름: '', 종류, 이전, 이후, 적용주일 });
const data = {
  students: [
    st('S1', '강현성', '1학년 1반', '재적'),
    st('S2', '라온유', '1학년 3반', '재적'),
    st('S3', '다은비', '1학년 1반', '장기결석'),
    st('S4', '마서진', '1학년 1반', '전출'),
    st('S5', '나민준', '1학년 1반', '재적', '2026-10-11'),
    st('S6', '바하늘', '1학년 1반', '재적', '2026-10-18'),
  ],
  history: [
    ev('S1', '등록', '', '1학년 1반', '2026-01-04'),
    ev('S2', '등록', '', '1학년 2반', '2026-01-04'),
    ev('S2', '반이동', '1학년 2반', '1학년 3반', '2026-10-04'),
    ev('S3', '등록', '', '1학년 1반', '2026-01-04'),
    ev('S3', '상태변경', '재적', '장기결석', '2026-10-11'),
    ev('S4', '등록', '', '1학년 1반', '2026-01-04'),
    ev('S4', '상태변경', '재적', '전출', '2026-10-11'),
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
  assert.deepEqual(plain(R.membershipAt(s2, eventsOf('S2'), '2026-09-27')), { 반: '1학년 2반', 상태: '재적' });
  assert.deepEqual(plain(R.membershipAt(s2, eventsOf('S2'), '2026-10-04')), { 반: '1학년 3반', 상태: '재적' });
});
test('membershipAt: 등록 전이면 null (이력이 없으면 등록일로 판단)', () => {
  assert.equal(R.membershipAt(data.students[4], eventsOf('S5'), '2026-10-04'), null);
  assert.equal(R.membershipAt(data.students[5], [], '2026-10-11'), null);
});
test('rosterAt: 상태 변경과 등록 시점을 따르고 장기결석은 맨 아래', () => {
  assert.deepEqual(ids(R.rosterAt(data, '1학년 1반', '2026-10-04')), ['S1', 'S3', 'S4']);
  const oct11 = plain(R.rosterAt(data, '1학년 1반', '2026-10-11'));
  assert.deepEqual(oct11.map(m => m.학생ID), ['S1', 'S5', 'S3']);
  assert.equal(oct11[2].장기결석, true);
  assert.equal(oct11[0].상태, '출석');
  assert.equal(oct11[1].상태, '');
});
test('rosterAt: 전출한 사람도 그날 기록이 있으면 보인다', () => {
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
  const d2 = Object.assign({}, data, { students: data.students.concat([{ 학생ID: 'H1', 구분: '담임교사', 이름: '하선생', 학년: '1학년', 반: '1학년 1반', 상태: '재적', 등록일: '2026-01-04' }]) });
  assert.equal(R.rosterAt(d2, '1학년 1반', '2026-10-04')[0].학생ID, 'H1');
});
