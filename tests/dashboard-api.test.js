const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const d = plain(load(['src/Rules.gs', 'src/TestData.gs']).buildTestData('2026-10-18', 8, 20261024));
const SPECIAL = '<b>병원</b> & "검사"';

function fresh() {
  const ctx = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs', 'src/Data.gs', 'src/Setup.gs', 'src/Auth.gs', 'src/Api.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-10-24', now: '2026-10-24 15:00', secrets: { ADMIN_PASSWORD: 'pw1234' } });
  ctx.loadTestData_();
  return ctx;
}
const all = { period: 'year', classKey: '', kind: '학생', includeInactive: false };

test('getDashboard: 기간, 달, 요약, 알림', () => {
  const p = plain(fresh().getDashboard(all));
  assert.deepEqual(p.range, { from: '2026-08-30', to: '2026-10-18' });
  assert.equal(p.weekly.length, 8);
  assert.deepEqual(p.rates.months, ['2026-10', '2026-09', '2026-08']);
  assert.equal(p.rates.rows.find(r => r.학생ID === d.cases.streak).연간, 50);
  assert.ok(p.rates.rows.every(r => r.학생ID.startsWith('S')));
  assert.equal(p.summary.날짜, '2026-10-18');
  const t = p.summary.행정팀;
  assert.equal(t.출석 + t.결석 + t.미입력, 10);
  assert.ok(p.alerts.streak.some(a => a.학생ID === d.cases.streak));
  assert.ok(p.alerts.promote.some(a => a.학생ID === d.cases.promoteYes));
  assert.deepEqual(p.thresholds, { 연속결석: 3, 등반: 3 });
  assert.deepEqual(p.classOptions.slice(0, 2), [{ value: '', label: '전체' }, { value: '1학년', label: '1학년 전체' }]);
  assert.ok(p.classOptions.some(o => o.value === '성경고사반'));
  assert.ok(!p.classOptions.some(o => o.value === '행정팀'));
});
test('대시보드 응답에는 사유가 없다', () => {
  const json = JSON.stringify(fresh().getDashboard(all));
  assert.ok(!json.includes('병원'));
  assert.ok(!json.includes('사유'));
});
test('getDashboard: 학년 필터, 행정팀, 졸업·전출 포함, 없는 반', () => {
  const ctx = fresh();
  const g1 = plain(ctx.getDashboard(Object.assign({}, all, { classKey: '1학년' })));
  assert.ok(g1.weekly[0].classes.every(c => c.반.startsWith('1학년 ')));
  assert.ok(g1.rates.rows.every(r => r.반.startsWith('1학년 ')));
  const staff = plain(ctx.getDashboard(Object.assign({}, all, { kind: '행정교사' })));
  assert.equal(staff.rates.rows.length, 10);
  assert.deepEqual([staff.alerts.streak, staff.alerts.promote], [[], []]);
  assert.deepEqual(staff.weekly[0].classes.map(c => c.반), ['행정팀']);
  const row = ctx.DB_BACKEND.tables['학생'].find(s => s.학생ID === d.cases.streak);
  row.상태 = '전출';
  assert.ok(!plain(ctx.getDashboard(all)).rates.rows.some(r => r.학생ID === d.cases.streak));
  assert.ok(plain(ctx.getDashboard(Object.assign({}, all, { includeInactive: true }))).rates.rows.some(r => r.학생ID === d.cases.streak));
  assert.throws(() => ctx.getDashboard(Object.assign({}, all, { classKey: '9학년 9반' })), /없는 반이에요/);
});
test('getDashboard: 이번 달', () => {
  const p = plain(fresh().getDashboard(Object.assign({}, all, { period: 'month' })));
  assert.deepEqual(p.range, { from: '2026-10-01', to: '2026-10-18' });
  assert.deepEqual(p.weekly.map(w => w.날짜), ['2026-10-04', '2026-10-11', '2026-10-18']);
  assert.deepEqual(p.rates.months, ['2026-10']);
});
test('같은 반 동명이인은 표시이름으로 구분한다', () => {
  const ctx = fresh();
  const p = plain(ctx.getDashboard(Object.assign({}, all, { classKey: '새친구반' })));
  const [a, b] = d.cases.sameNameSameClass;
  const labels = p.rates.rows.filter(r => r.학생ID === a || r.학생ID === b).map(r => r.표시이름).sort();
  assert.deepEqual(labels, ['김하윤 (2학년)', '김하윤 (3학년)']);
  assert.equal(plain(ctx.getPersonHistory(a)).표시이름, '김하윤 (2학년)');
  assert.ok(plain(ctx.getDashboard(all)).alerts.streak.every(x => typeof x.표시이름 === 'string'));
});
test('요약: 반을 고르면 알림과 이번 주 학생 인원도 그 반만', () => {
  const ctx = fresh();
  const p = plain(ctx.getDashboard(Object.assign({}, all, { classKey: '2학년 1반' })));
  assert.ok(p.alerts.streak.length > 0 && p.alerts.streak.every(a => a.반 === '2학년 1반'));
  assert.ok(p.alerts.streak.some(a => a.학생ID === d.cases.streak));
  assert.deepEqual(p.alerts.promote, []);
  assert.deepEqual(p.summary.학생, p.weekly[p.weekly.length - 1].total);
  assert.ok(plain(ctx.getDashboard(all)).summary.학생.출석 > p.summary.학생.출석);
  assert.ok(plain(ctx.getDashboard(Object.assign({}, all, { classKey: '새친구반' }))).alerts.promote.some(c => c.학생ID === d.cases.promoteYes));
});
test('열쇠 없이는 사유를 주지 않는다', () => {
  const h = plain(fresh().getPersonHistory(d.cases.specialReason.학생ID));
  assert.equal(h.reasonsShown, false);
  assert.ok(!JSON.stringify(h).includes('병원'));
  assert.ok(h.weeks.every(w => !('사유' in w)));
});
test('맞는 열쇠면 사유를 주고, 틀린 열쇠면 사유 없이 reasonsShown이 false', () => {
  const ctx = fresh();
  const { token } = ctx.adminLogin('pw1234');
  const sr = d.cases.specialReason;
  const h = plain(ctx.getPersonHistory(sr.학생ID, token));
  assert.equal(h.reasonsShown, true);
  assert.equal(h.weeks.find(w => w.날짜 === sr.날짜).사유, SPECIAL);
  const bad = plain(ctx.getPersonHistory(sr.학생ID, 'token-999'));
  assert.equal(bad.reasonsShown, false);
  assert.ok(!JSON.stringify(bad).includes('병원'));
});
test('개인 이력: 최근 주부터, 미입력, 집계 제외, 그때 반', () => {
  const ctx = fresh();
  const h = plain(ctx.getPersonHistory(d.cases.streak));
  assert.deepEqual([h.반, h.연간, h.weeks.length], ['2학년 1반', 50, 8]);
  assert.deepEqual(h.weeks[0], { 날짜: '2026-10-18', 상태: '결석', 반: '2학년 1반' });
  assert.deepEqual(h.weeks.find(w => w.날짜 === '2026-10-04'), { 날짜: '2026-10-04', 상태: '집계 제외', 반: '2학년 1반', 제외사유: '테스트 수련회' });
  assert.equal(h.weeks.find(w => w.날짜 === '2026-09-27').상태, '미입력');
  const m = plain(ctx.getPersonHistory(d.cases.moved));
  assert.equal(m.weeks.find(w => w.날짜 === '2026-09-13').반, '1학년 2반');
  assert.equal(m.weeks.find(w => w.날짜 === '2026-09-20').반, '1학년 3반');
  assert.throws(() => ctx.getPersonHistory('S9999'), { message: '없는 학생이에요.' });
});
