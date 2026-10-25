const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const { makeData, testData: d } = require('./helpers/dash-data');
const C = load(['src/DashCalc.html']);
const data = makeData();
const P = id => data.roster.find(p => p.id === id);

test('dcCount와 dcRate는 미입력·제외 주를 뺀다', () => {
  const s = P(d.cases.streak);
  assert.deepEqual(plain(C.dcCount(data, s, data.weeks)), { present: 3, total: 6 });
  assert.equal(C.dcRate(data, s), 50);
  assert.equal(C.dcRate(data, s, '2026-10-01', '2026-10-31'), 0);
  assert.equal(C.dcRate(data, s, '2026-12-01', '2026-12-31'), null);
});
test('dcMonths와 dcRateTable', () => {
  assert.deepEqual(plain(C.dcMonths(data.weeks)), ['2026-10', '2026-09', '2026-08']);
  const rows = plain(C.dcRateTable(data, { role: '학생', classKey: '2학년 1반', months: ['2026-10', '2026-09'], includeRemoved: false }));
  const r = rows.find(x => x.person.id === d.cases.streak);
  assert.deepEqual([r.year, r.months], [50, [0, 67]]);
  assert.equal(plain(C.dcRateTable(data, { role: '행정교사', classKey: '', months: [], includeRemoved: false })).length, 10);
  assert.equal(plain(C.dcRateTable(data, { role: '담임교사', classKey: '', months: [], includeRemoved: false })).length, 26);
  assert.ok(plain(C.dcRateTable(data, { role: '학생', classKey: '1학년', months: [] })).every(x => x.person.cls.startsWith('1학년 ')));
});
test('dcRateTable: 명단에서 뺀 사람은 포함할 때만', () => {
  const gone = JSON.parse(JSON.stringify(data));
  gone.roster.find(p => p.id === d.cases.streak).removed = '2026-10-11';
  const opt = { role: '학생', classKey: '2학년 1반', months: [] };
  assert.ok(!plain(C.dcRateTable(gone, Object.assign({ includeRemoved: false }, opt))).some(x => x.person.id === d.cases.streak));
  assert.ok(plain(C.dcRateTable(gone, Object.assign({ includeRemoved: true }, opt))).some(x => x.person.id === d.cases.streak));
});
test('dcStreaks: 기준 4주, 미입력·제외 주 건너뛰고', () => {
  const list = plain(C.dcStreaks(data));
  assert.deepEqual(list.map(x => x.person.id).sort(), [d.cases.longAbsent, d.cases.promoteYes].sort());
  assert.ok(!list.some(x => x.person.id === d.cases.streak));
  const s = list.find(x => x.person.id === d.cases.promoteYes);
  assert.equal(s.streak, 4);
  assert.equal(list.find(x => x.person.id === d.cases.longAbsent).streak, 5);
  assert.ok(list.every(x => x.person.role === '학생'));
  assert.ok(list.every((x, i) => i === 0 || list[i - 1].streak >= x.streak));
  // 기준을 3으로 낮추면 건너뛰기 사례(10/18 결, 10/11 결, 10/4 제외, 9/27 미입력, 9/20 결, 9/13 출석)가 들어온다.
  const low = JSON.parse(JSON.stringify(data));
  low.기준.장기결석 = 3;
  const t = plain(C.dcStreaks(low)).find(x => x.person.id === d.cases.streak);
  assert.deepEqual([t.streak, t.fromWeek, t.toWeek, t.fromNo, t.toNo, t.lastPresent, t.classLabel], [3, '2026-09-20', '2026-10-18', 4, 8, '2026-09-13', '2학년 1반']);
});
test('dcLongAbsentIds', () => {
  assert.deepEqual(plain(C.dcLongAbsentIds(data)), { [d.cases.longAbsent]: true, [d.cases.promoteYes]: true });
});
test('dcStreaks: 명단에서 뺀 사람은 제외', () => {
  const gone = JSON.parse(JSON.stringify(data));
  gone.roster.find(p => p.id === d.cases.longAbsent).removed = '2026-10-18';
  assert.ok(!plain(C.dcStreaks(gone)).some(x => x.person.id === d.cases.longAbsent));
});
test('예외인정 칸은 출석으로 세고 연속 결석을 끊는다', () => {
  const ex = JSON.parse(JSON.stringify(data));
  const p = ex.roster.find(x => x.id === d.cases.longAbsent);
  const last = ex.weeks[ex.weeks.length - 1];
  const before = plain(C.dcCount(ex, p, ex.weeks));
  p[last] = 1;
  p.exceptions = [last];
  assert.deepEqual(plain(C.dcCell(ex, p, last)), { state: 'o', excluded: false, exception: true });
  assert.equal(C.dcIsException(p, last), true);
  assert.equal(C.dcIsException(p, ex.weeks[0]), false);
  assert.equal(C.dcCount(ex, p, ex.weeks).present, before.present + 1);
  assert.ok(!plain(C.dcStreaks(ex)).some(x => x.person.id === d.cases.longAbsent));
  const shown = plain(C.dcPersonDetail(ex, p.id, ex.weeks, C.dcReasonMap([{ person: p.id, week: last, reason: '병원' }])));
  assert.ok(!shown.absences.some(a => a.week === last));
  assert.deepEqual(shown.exceptions, [{ week: last, weekNo: ex.weeks.length, reason: '병원' }]);
  assert.equal(shown.strip[shown.strip.length - 1].exception, true);
  assert.equal(plain(C.dcPersonDetail(ex, p.id, ex.weeks, null)).exceptions[0].reason, null);
});
test('dcPromotions는 제외 주 출석을 세지 않는다', () => {
  const list = plain(C.dcPromotions(data));
  assert.equal(list.find(x => x.person.id === d.cases.promoteYes).count, 3);
  assert.ok(!list.some(x => x.person.id === d.cases.promoteNo));
});
test('dcPersonDetail: 사유는 열쇠 있을 때만', () => {
  const sr = d.cases.specialReason;
  const none = plain(C.dcPersonDetail(data, sr.학생ID, data.weeks, null));
  assert.equal(none.reasonsShown, false);
  assert.ok(none.absences.length > 0 && none.absences.every(a => a.reason === null));
  const map = C.dcReasonMap([{ id: 'x', person: sr.학생ID, name: '', week: sr.날짜, reason: '<b>병원</b> & "검사"' }]);
  const shown = plain(C.dcPersonDetail(data, sr.학생ID, data.weeks, map));
  assert.equal(shown.reasonsShown, true);
  assert.equal(shown.absences.find(a => a.week === sr.날짜).reason, '<b>병원</b> & "검사"');
  assert.ok(shown.absences.every((a, i) => i === 0 || shown.absences[i - 1].week > a.week));
  assert.equal(shown.absences.find(a => a.week === sr.날짜).weekNo, 7);
  assert.equal(shown.strip.length, data.weeks.length);
  assert.equal(shown.present + shown.absent, shown.strip.filter(c => (c.state === 'o' || c.state === 'x') && !c.excluded).length);
});
test('dcRosterView: 반 카드 순서와 이동 학생', () => {
  const [card] = plain(C.dcRosterView(data, '1학년 4반', data.weeks));
  assert.equal(card.id, '1학년 4반');
  assert.equal(card.rows[0].person.role, '담임교사');
  assert.deepEqual(card.rows[1].count, plain(C.dcCount(data, card.rows[1].person, data.weeks)));
  const old = plain(C.dcRosterView(data, '1학년 2반', data.weeks))[0].rows.find(r => r.person.id === d.cases.moved);
  assert.ok(old.cells.slice(0, 3).every(c => c.state === 'o' || c.state === 'x'));
  assert.ok(old.cells.slice(3).every(c => c.state === null));
  const now = plain(C.dcRosterView(data, '1학년 3반', data.weeks))[0].rows.find(r => r.person.id === d.cases.moved);
  assert.ok(now.cells.slice(0, 3).every(c => c.state === null));
  const hot = plain(C.dcRosterView(data, '2학년 1반', data.weeks))[0].rows.find(r => r.person.id === d.cases.streak);
  assert.equal(hot.hot, false);
  const la = plain(C.dcRosterView(data, '1학년 4반', data.weeks))[0].rows;
  assert.equal(la[la.length - 1].person.id, d.cases.longAbsent);
  assert.equal(la[la.length - 1].hot, true);
  const all = plain(C.dcRosterView(data, 'all', data.weeks));
  assert.deepEqual(all.slice(0, 2).map(c => c.id), ['teachers', 'admin']);
  assert.deepEqual([all[0].withClass, all[0].rows.length, all[1].rows.length], [true, 26, 10]);
  assert.equal(all.length, 2 + data.classes.filter(c => c.kind === '학생').length);
  const nc = plain(C.dcRosterView(data, '새친구반', data.weeks))[0].rows.map(r => r.person.display);
  assert.ok(nc.includes('김하윤 (2학년)') && nc.includes('김하윤 (3학년)'));
});
