const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const S = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs']);
const d = plain(S.buildTestData('2026-10-18', 8, 20261024));

test('같은 반 동명이인만 학년(학년도 같으면 학생ID)을 붙인다', () => {
  const map = plain(S.displayNameMap(d.students));
  const [a, b] = d.cases.sameNameSameClass;
  assert.deepEqual([map[a], map[b]], ['김하윤 (2학년)', '김하윤 (3학년)']);
  const [c, e] = d.cases.sameNameOtherClass;
  assert.deepEqual([map[c], map[e]], ['강현성', '강현성']);
  const same = [{ 학생ID: 'S1', 이름: '가', 학년: '1학년', 반: 'X' }, { 학생ID: 'S2', 이름: '가', 학년: '1학년', 반: 'X' }];
  assert.deepEqual(plain(S.displayNameMap(same)), { S1: '가 (S1)', S2: '가 (S2)' });
});
