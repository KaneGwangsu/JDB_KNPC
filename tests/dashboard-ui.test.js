const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const { makeData } = require('./helpers/dash-data');
const V = load(['src/App.html', 'src/DashCalc.html', 'src/Dashboard.html']);

test('날짜 표시', () => {
  assert.equal(V.md('2026-10-04'), '10/4');
  assert.equal(V.dotDate('2026-10-04'), '2026.10.04');
  assert.equal(V.rangeLabel(['2026-08-23', '2026-10-25']), '2026.08.23부터 2026.10.25까지 주일 2회');
  assert.equal(V.rangeLabel([]), '선택한 기간에 기록된 주일이 없어요');
  assert.equal(V.stampLabel('2026-10-24 15:00'), '오후 3:00 기준');
  assert.equal(V.stampLabel('2026-10-24 09:05'), '오전 9:05 기준');
  assert.equal(V.stampLabel('2026-10-24 12:30'), '오후 12:30 기준');
});
test('summaryLine', () => {
  const s = plain(V.summaryLine(makeData()));
  assert.equal(s.week, '10/18');
  assert.ok(s.enrolled > 170 && s.present < s.enrolled);
  assert.ok(s.longAbsent >= 2);
  assert.equal(s.threshold, 4);
  assert.equal(s.excluded, null);
});
test('탭 목록', () => {
  assert.deepEqual(plain(V.DASH_TABS).map(t => t.label), ['주차별 출석 현황', '반별 출석부', '개인별 출석률', '장기결석자 관리']);
  assert.equal(V.D3_URL, 'https://cdnjs.cloudflare.com/ajax/libs/d3/7.8.5/d3.min.js');
});
test('cellHtml', () => {
  assert.match(V.cellHtml({ state: 'o' }, false), /is-o/);
  assert.equal(V.cellHtml({ state: 'x' }, true), '<span class="dash-badge is-x has-reason" aria-label="결석">결</span>');
  assert.equal(V.cellHtml({ state: 'x' }, false), '<span class="dash-badge is-x" aria-label="결석">결</span>');
  assert.match(V.cellHtml({ state: '-' }, false), /–/);
  assert.equal(V.cellHtml({ state: null }, false), '');
  assert.equal(V.cellHtml({ state: 'o', exception: true }, false), '<span class="dash-badge is-o is-exception" aria-label="출석(예외인정)"><small>예외</small></span>');
});
test('countLabel, rateLabel, streakRow', () => {
  assert.equal(V.countLabel({ present: 3, total: 6 }), '3/6');
  assert.equal(V.countLabel({ present: 0, total: 0 }), '—');
  assert.equal(V.rateLabel(50), '50%');
  assert.equal(V.rateLabel(null), '—');
  const row = { person: { display: '강현성' }, classLabel: '2학년 1반', streak: 4, fromNo: 4, toNo: 8, fromWeek: '2026-09-20', toWeek: '2026-10-18', lastPresent: '2026-09-13' };
  assert.deepEqual(plain(V.streakRow(row)), ['강현성', '2학년 1반', '4주 연속', '4주차부터 8주차까지', '9/20~10/18', '9/13']);
  assert.equal(V.streakRow(Object.assign({}, row, { lastPresent: '' }))[5], '없음');
});
test('applyReasonsError', () => {
  V.adminKey.set('t');
  const st = { reasons: {} };
  assert.equal(V.applyReasonsError(st, new Error('다시 로그인해 주세요')), true);
  assert.equal(V.adminKey.get(), null);
  assert.equal(st.reasons, null);
  V.adminKey.set('t');
  st.reasons = {};
  assert.equal(V.applyReasonsError(st, new Error('인터넷 연결을 확인해 주세요')), false);
  assert.equal(V.adminKey.get(), 't');
  assert.equal(st.reasons, null);
  V.adminKey.clear();
});
test('summaryLine은 설정의 장기결석 기준을 쓴다', () => {
  const data = makeData();
  assert.equal(V.summaryLine(data).threshold, 4);
  data.기준.장기결석 = 3;
  assert.equal(V.summaryLine(data).threshold, 3);
});
test('rosterViewMemo는 같은 데이터·보기·기간이면 다시 계산하지 않는다', () => {
  const data = makeData();
  const a = V.rosterViewMemo(data, 'all', data.weeks);
  assert.equal(V.rosterViewMemo(data, 'all', data.weeks.slice()), a);
  assert.notEqual(V.rosterViewMemo(data, 'all', data.weeks.slice(-3)), a);
  assert.notEqual(V.rosterViewMemo(makeData(), 'all', data.weeks), a);
});
test('emptyWeeksMessage: 새 학년도가 아직 안 시작했는지 가린다', () => {
  assert.equal(V.emptyWeeksMessage({ 시작주일: '2027-03-07', 최근주일: '2026-10-25' }), '새 학년도는 3월 7일 주일부터 시작해요');
  assert.equal(V.emptyWeeksMessage({ 시작주일: '', 최근주일: '2026-10-25' }), '설정 탭에서 시작주일을 확인해 주세요');
  assert.equal(V.emptyWeeksMessage({ 시작주일: '2027-03-08', 최근주일: '2026-10-25' }), '설정 탭에서 시작주일을 확인해 주세요');
  assert.equal(V.emptyWeeksMessage({ 시작주일: '2026-10-04', 최근주일: '2026-10-25' }), '설정 탭에서 시작주일을 확인해 주세요');
});
test('대시보드 머리: 관리자만 관리자 화면 링크', () => {
  V.adminKey.set('t', 'viewer');
  assert.equal(V.showAdminLink(), false);
  V.adminKey.set('t', 'admin');
  assert.equal(V.showAdminLink(), true);
  V.adminKey.clear();
  assert.equal(V.showAdminLink(), false);
});
