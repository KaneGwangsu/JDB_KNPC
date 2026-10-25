// 대시보드 계산 테스트용 데이터. 테스트 데이터를 서버가 보내는 모양(getDashboardData)으로 펼친다.
const { load, plain } = require('./load');

const S = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs']);
const testData = plain(S.buildTestData('2026-10-18', 8, 20261024));

function makeArgs() {
  return {
    settings: { 학년도: '2026', 시작주일: '2026-08-30', 장기결석기준: 3, 등반기준: 3 },
    endSunday: '2026-10-18',
    stamp: '2026-10-24 15:00',
    classes: testData.classes,
    students: testData.students,
    history: testData.history,
    attendance: testData.attendance,
    excluded: testData.excluded,
  };
}

function makeData() {
  return plain(S.buildDashboardData(makeArgs()));
}

module.exports = { makeData, makeArgs, testData };
