const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const V = load(['src/App.html', 'src/Dashboard.html']);

test('formatRate, monthLabel, shortDate, historyMark', () => {
  assert.equal(V.formatRate(92), '92%');
  assert.equal(V.formatRate(0), '0%');
  assert.equal(V.formatRate(null), '—');
  assert.equal(V.monthLabel('2026-10'), '10월');
  assert.equal(V.monthLabel('2027-01'), '1월');
  assert.equal(V.shortDate('2026-10-04'), '10/04');
  assert.deepEqual(['출석', '결석', '미입력', '집계 제외'].map(V.historyMark), ['●', '○', '–', '◇']);
});
test('알림 줄 문구', () => {
  assert.equal(V.streakLine({ 이름: '강현성', 반: '2학년 1반', 연속: 3, 마지막출석: '2026-09-13' }), '강현성 · 2학년 1반 · 3주 연속 · 마지막 출석 9월 13일');
  assert.equal(V.streakLine({ 이름: '강현성', 반: '2학년 1반', 연속: 5, 마지막출석: '' }), '강현성 · 2학년 1반 · 5주 연속 · 마지막 출석 없음');
  assert.equal(V.promoteLine({ 이름: '서태아', 학년: '1학년', 출석: 3 }), '서태아 · 1학년 · 출석 3회');
});
test('관리자 열쇠는 브라우저 저장소가 막혀도 이 화면에서는 기억한다', () => {
  V.adminKey.clear();
  assert.equal(V.adminKey.get(), null);
  V.adminKey.set('token-1');
  assert.equal(V.adminKey.get(), 'token-1');
  V.adminKey.clear();
  assert.equal(V.adminKey.get(), null);
});
test('streakLine은 표시이름을 쓴다', () => {
  assert.equal(V.streakLine({ 이름: '김하윤', 표시이름: '김하윤 (2학년)', 반: '새친구반', 연속: 3, 마지막출석: '' }),
    '김하윤 (2학년) · 새친구반 · 3주 연속 · 마지막 출석 없음');
});
test('buildFilter', () => {
  const base = { tab: '요약', period: 'year', from: '2026-09-01', to: '2026-09-30', classKey: '1학년', includeInactive: false };
  assert.deepEqual(plain(V.buildFilter(base)), { period: 'year', classKey: '1학년', kind: '학생', includeInactive: false });
  assert.deepEqual(plain(V.buildFilter(Object.assign({}, base, { period: 'custom' }))),
    { period: 'custom', from: '2026-09-01', to: '2026-09-30', classKey: '1학년', kind: '학생', includeInactive: false });
  assert.deepEqual(plain(V.buildFilter(Object.assign({}, base, { tab: '행정팀' }))), { period: 'year', classKey: '', kind: '행정교사', includeInactive: false });
});
test('chartSeries는 집계 제외 주를 뺀다', () => {
  const w = (날짜, excluded, 출석) => ({ 날짜, excluded, total: { 출석, 결석: 0, 미입력: 0 }, classes: [] });
  assert.deepEqual(plain(V.chartSeries([w('2026-09-27', null, 150), w('2026-10-04', '수련회', 40), w('2026-10-11', null, 148)])),
    { labels: ['09/27', '10/11'], values: [150, 148] });
});
test('monthlyLine과 weekLine', () => {
  assert.equal(V.monthlyLine({ 월: '2026-10', 평균: 142.5, 주일수: 2 }), '10월 평균 142.5명');
  assert.equal(V.weekLine({ 출석: 150, 결석: 20, 미입력: 9 }), '출석 150 · 결석 20 · 미입력 9');
});
test('기간과 탭 목록', () => {
  assert.deepEqual(plain(V.PERIOD_OPTIONS).map(o => o.label), ['이번 달', '최근 3개월', '올해', '직접 선택']);
  assert.deepEqual(plain(V.DASHBOARD_TABS), ['요약', '출석 인원', '출석률', '행정팀']);
});
