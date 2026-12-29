const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const V = load(['src/App.html', 'src/Attendance.html', 'src/DashCalc.html']);

const cls = (반, 학년, 반이름) => ({ 반, 학년, 반이름, 담당교사: 't', 구분: '학생' });
const classes = [cls('1학년 1반', '1학년', '1반'), cls('2학년 1반', '2학년', '1반'), cls('성경고사반', '', '성경고사반'), cls('행정팀', '', '행정팀')];
const m = (id, 상태, 사유, 장기결석) => ({ 학생ID: id, 이름: id, 표시이름: id, 학년: '1학년', 구분: '학생', 장기결석: !!장기결석, 상태, 사유: 사유 || '' });

test('groupClasses', () => {
  assert.deepEqual(plain(V.groupClasses(classes)).map(g => [g.title, g.items.map(c => c.반)]),
    [['1학년', ['1학년 1반']], ['2학년', ['2학년 1반']], ['그 외', ['성경고사반', '행정팀']]]);
});
test('pickStartClass: 기억해 둔 반이 없어졌으면 반 선택으로', () => {
  assert.equal(V.pickStartClass('2학년 1반', classes), '2학년 1반');
  assert.equal(V.pickStartClass('1학년 9반', classes), null);
  assert.equal(V.pickStartClass(null, classes), null);
});
test('toggleStatus', () => {
  assert.deepEqual(plain(V.toggleStatus(m('S1', '결석', '감기'), '결석')).상태, '');
  assert.deepEqual(plain(V.toggleStatus(m('S1', '결석', '감기'), '출석')), Object.assign(m('S1', '출석', ''), { 예외: false }));
  assert.equal(V.toggleStatus(m('S1', '', ''), '결석').상태, '결석');
});
test('모두 출석으로 기능은 없다', () => {
  assert.equal(typeof V.markAllPresent, 'undefined');
});
const ex = (상태, 사유, 예외, 횟수) => Object.assign(m('S1', 상태, 사유), { 예외, 예외횟수: 횟수 });
test('toggleException과 canException', () => {
  assert.equal(V.toggleException(ex('결석', '병원', false, 0)).예외, true);
  assert.equal(V.toggleException(ex('결석', '병원', false, 0)).상태, '결석');
  assert.deepEqual(plain(V.toggleException(ex('결석', '병원', true, 1))), plain(ex('결석', '병원', false, 1)));
  assert.equal(V.canException(ex('결석', ' ', false, 0)), false);
  assert.equal(V.canException(ex('결석', '병원', false, 2)), false);
  assert.equal(V.canException(ex('결석', '병원', false, 1)), true);
  assert.equal(V.canException(ex('출석', '', false, 0)), false);
  assert.equal(V.canException(ex('결석', '병원', true, 2)), true);
  assert.deepEqual(plain(V.toggleException(ex('결석', '병원', false, 2))), plain(ex('결석', '병원', false, 2)));
  assert.deepEqual(plain(V.toggleException(ex('결석', '', false, 0))), plain(ex('결석', '', false, 0)));
});
test('exceptionLabel', () => {
  assert.equal(V.exceptionLabel(ex('결석', '병원', false, 1)), '예외인정 (1/2 사용)');
  assert.equal(V.exceptionLabel(ex('결석', '병원', true, 1)), '예외 취소');
});
test('예외 줄은 출석으로 세고, 출석·결석 버튼은 예외를 푼다', () => {
  assert.deepEqual(plain(V.countStatuses([ex('결석', '병원', true, 0), m('S2', '결석')])), { 출석: 1, 결석: 1, 미입력: 0 });
  assert.equal(V.toggleStatus(ex('결석', '병원', true, 0), '출석').예외, false);
  assert.equal(V.toggleStatus(ex('결석', '병원', true, 0), '출석').상태, '출석');
  const abs = plain(V.toggleStatus(ex('결석', '병원', true, 0), '결석'));
  assert.deepEqual([abs.상태, abs.사유, abs.예외], ['결석', '병원', false]);
});
test('예외 여부는 저장 항목과 미저장 판정에 들어간다', () => {
  const list = [ex('결석', '병원', true, 0)];
  assert.deepEqual(plain(V.toEntries(list)), [{ 학생ID: 'S1', 상태: '결석', 사유: '병원', 예외: true }]);
  assert.equal(V.isDirty(list, [ex('결석', '병원', false, 0)]), true);
  assert.equal(V.isDirty(list, [ex('결석', '병원', true, 0)]), false);
});
test('countStatuses와 pendingCount', () => {
  const list = [m('S1', '출석'), m('S2', '결석'), m('S3', ''), m('S4', '', '', true)];
  assert.deepEqual(plain(V.countStatuses(list)), { 출석: 1, 결석: 1, 미입력: 2 });
  assert.equal(V.pendingCount(list), 1);
});
test('isDirty와 toEntries', () => {
  const snap = [m('S1', '출석'), m('S2', '결석', '감기')];
  assert.equal(V.isDirty([m('S1', '출석'), m('S2', '결석', ' 감기 ')], snap), false);
  assert.equal(V.isDirty([m('S1', ''), m('S2', '결석', '감기')], snap), true);
  assert.deepEqual(plain(V.toEntries(snap)), [{ 학생ID: 'S1', 상태: '출석', 사유: '', 예외: false }, { 학생ID: 'S2', 상태: '결석', 사유: '감기', 예외: false }]);
});
test('shouldRefresh: 3시간 넘게 가려져 있었고 저장 안 한 내용이 없을 때만 새로 불러온다', () => {
  const t = Date.UTC(2026, 9, 18, 3, 0);
  const H = 60 * 60 * 1000;
  assert.equal(V.shouldRefresh(t, t + 3 * H + 60000, false), true);
  assert.equal(V.shouldRefresh(t, t + 7 * 24 * H, false), true);
  assert.equal(V.shouldRefresh(t, t + 3 * H - 60000, false), false);
  assert.equal(V.shouldRefresh(t, t + 7 * 24 * H, true), false);
  assert.equal(V.shouldRefresh(null, t, false), false);
});
test('정해진 문구', () => {
  assert.equal(V.savedMessage('1학년 1반', '2026-10-25', 6), '저장됐어요 · 1학년 1반 · 10월 25일 · 6명');
  assert.equal(V.pendingMessage(2), '2명이 아직 미입력이에요. 결석으로 저장할까요?');
  assert.equal(V.excludedMessage('여름수련회'), '이 주는 집계 제외 주예요 (여름수련회). 입력은 할 수 있어요.');
});
test('memberTag', () => {
  assert.equal(V.memberTag(Object.assign(m('H1', ''), { 구분: '담임교사' })), '담임');
  assert.equal(V.memberTag(m('S1', '', '', true)), '장기결석');
  assert.equal(V.memberTag(m('S1', '')), '');
});

test('newFriendConfirm', () => {
  assert.equal(V.newFriendConfirm('김새봄', '1학년 4반', '2026-10-25'), '김새봄 학생을 1학년 4반 명단에 넣을까요? (10월 25일 주일부터)');
});
test('mergeMembers: 눌러 둔 값은 유지하고 새 사람은 미입력', () => {
  const fresh = [m('S1', ''), m('S2', ''), m('S3', '')];
  const current = [m('S1', '출석'), m('S2', '결석', '감기')];
  const merged = plain(V.mergeMembers(fresh, current));
  assert.deepEqual(merged.map(x => [x.학생ID, x.상태, x.사유]), [['S1', '출석', ''], ['S2', '결석', '감기'], ['S3', '', '']]);
});

test('cleanTypedName: 앞뒤 공백을 지우고 안의 공백은 하나로', () => {
  assert.equal(V.cleanTypedName('  Jessica  Kim '), 'Jessica Kim');
  assert.equal(V.cleanTypedName('김 새봄'), '김 새봄');
  assert.equal(V.cleanTypedName('Ssss'), 'Ssss');
  assert.equal(V.cleanTypedName('   '), '');
});
const bulkClasses = [
  { 반: '1학년 1반', members: [{ 학생ID: 'H1', 이름: '담임', 표시이름: '담임', 상태: '' }, { 학생ID: 'S1', 이름: '강현성', 표시이름: '강현성', 상태: '출석' }, { 학생ID: 'S2', 이름: '김하윤', 표시이름: '김하윤', 상태: '결석' }] },
  { 반: '1학년 2반', members: [{ 학생ID: 'S3', 이름: '박나원', 표시이름: '박나원', 상태: '' }] },
];
test('bulkFilter: 이름으로 거르고 빈 반은 뺀다', () => {
  assert.equal(V.bulkFilter(bulkClasses, '').length, 2);
  const f = plain(V.bulkFilter(bulkClasses, ' 하윤 '));
  assert.deepEqual(f.map(c => [c.반, c.members.map(m => m.학생ID)]), [['1학년 1반', ['S2']]]);
  assert.deepEqual(plain(V.bulkFilter(bulkClasses, '없는이름')), []);
});
test('bulkSummary: 미입력이면서 새로 체크한 사람만 센다 (출석·결석으로 저장된 사람은 빼고)', () => {
  const s = plain(V.bulkSummary(bulkClasses, { S1: true, S2: true, S3: true }));
  assert.deepEqual(s, { ids: ['S3'] });
  assert.deepEqual(plain(V.bulkSummary(bulkClasses, {})), { ids: [] });
});
test('bulkConfirmMessage', () => {
  assert.equal(V.bulkConfirmMessage(3), '3명을 출석으로 저장할까요?');
});
test('bulkLocked: 담임이 저장한 칸(출석·결석)은 잠긴다', () => {
  assert.equal(V.bulkLocked({ 상태: '출석' }), true);
  assert.equal(V.bulkLocked({ 상태: '결석' }), true);
  assert.equal(V.bulkLocked({ 상태: '' }), false);
});
test('bulkGrid: 학년별 반을 옆으로, 그 외 반은 행정팀 먼저 한 줄로', () => {
  const c = (반, 학년, 구분) => ({ 반, 학년, 구분, 반이름: 반, members: [] });
  const g = plain(V.bulkGrid([c('1학년 1반', '1학년', '학생'), c('1학년 2반', '1학년', '학생'), c('2학년 1반', '2학년', '학생'),
    c('성경고사반', '', '학생'), c('새친구반', '', '학생'), c('행정팀', '', '행정교사')]));
  assert.deepEqual(g.rows.map(r => [r.title, r.classes.map(x => x.반)]), [
    ['1학년', ['1학년 1반', '1학년 2반']],
    ['2학년', ['2학년 1반']],
    ['그 외', ['행정팀', '성경고사반', '새친구반']],
  ]);
});
test('progressText', () => {
  assert.deepEqual(plain(V.progressText({ 출석: 5, 결석: 1, 미입력: 3 })), { present: 5, total: 9, pct: 56 });
  assert.deepEqual(plain(V.progressText({ 출석: 0, 결석: 0, 미입력: 0 })), { present: 0, total: 0, pct: 0 });
});
test('localSunday: 주일이면 그날, 아니면 지난 주일', () => {
  assert.equal(V.localSunday(new Date(2026, 10, 29, 9, 0)), '2026-11-29');
  assert.equal(V.localSunday(new Date(2026, 11, 5, 23, 0)), '2026-11-29');
  assert.equal(V.localSunday(new Date(2027, 0, 2, 8, 0)), '2026-12-27');
});

// ── 우리 반 출석 기록 ──
const W = ['2026-09-06', '2026-09-13', '2026-09-20', '2026-09-27', '2026-10-04', '2026-10-11', '2026-10-18', '2026-10-25', '2026-11-01', '2026-11-08', '2026-11-15'];
const hist = {
  시작주일: W[0],
  weeks: W,
  excluded: [{ week: W[3], reason: '수련회' }],
  roster: [
    { id: 'S1', role: '학생', moves: [{ from: W[0], cls: '1학년 1반' }], [W[0]]: 1, [W[1]]: 0, [W[2]]: 1, [W[3]]: 0, [W[4]]: 1, [W[5]]: 1, [W[7]]: 0, [W[8]]: 1, [W[9]]: 1, [W[10]]: 0 },
    { id: 'S2', role: '학생', moves: [{ from: W[0], cls: '' }, { from: W[9], cls: '1학년 1반' }], [W[9]]: 1, [W[10]]: 1 },
    { id: 'S3', role: '학생', moves: [{ from: W[0], cls: '1학년 1반' }] },
  ],
};
const mem = (id, extra) => Object.assign({ 학생ID: id, 구분: '학생', 표시이름: '이름' + id, 장기결석: false }, extra);

test('historyRows: 학생만, 명단 순서, 제외 주 빼고 최근 8주, 그 주일까지만', () => {
  const rows = plain(V.historyRows(hist, [mem('T1', { 구분: '담임교사' }), mem('S3'), mem('S1', { 장기결석: true }), mem('S2')], W[10]));
  assert.deepEqual(rows.map(r => r.학생ID), ['S3', 'S1', 'S2']);
  const s1 = rows.find(r => r.학생ID === 'S1');
  // 제외 주 W[3]을 빼면 W[0..2],W[4..10] = 10주 → 최근 8주 = W[2],W[4..10]
  assert.deepEqual(s1.dots, ['o', 'o', 'o', '-', 'x', 'o', 'o', 'x']);
  assert.equal(s1.장기결석, true);
  assert.equal(s1.이름, '이름S1');
  assert.equal(s1.rate, V.dcRate(hist, hist.roster[0], null, W[10]));
  const past = plain(V.historyRows(hist, [mem('S1')], W[5]))[0];
  assert.deepEqual(past.dots, ['o', 'x', 'o', 'o', 'o']);
  assert.equal(past.rate, 80);
});

test('historyRows: 새친구는 들어온 뒤 주만, 기록 없는 학생은 점 없이 —', () => {
  const rows = plain(V.historyRows(hist, [mem('S2'), mem('S3'), mem('S9')], W[10]));
  assert.deepEqual(rows[0].dots, ['o', 'o']);
  assert.equal(rows[0].rate, 100);
  assert.deepEqual(rows[1].dots, ['-', '-', '-', '-', '-', '-', '-', '-']);
  assert.equal(rows[1].rate, null);
  assert.deepEqual([rows[2].dots, rows[2].rate], [[], null]);
});

test('historyRange: 점이 찍힌 첫 주 ~ 끝 주', () => {
  assert.equal(V.historyRange(hist, W[10]), '9/20 ~ 11/15');
  assert.equal(V.historyRange({ weeks: [], excluded: [] }, W[10]), '');
});

test('historyNeedsFetch: 5분 안에 받은 기록은 다시 받지 않는다 (저장 뒤에는 다시)', () => {
  const now = 1000000000;
  assert.equal(V.historyNeedsFetch(null, now, false), true);
  assert.equal(V.historyNeedsFetch({ data: {} }, now, false), true, '예전 모양(받은 시각 없음)');
  assert.equal(V.historyNeedsFetch({ at: now - 60000, data: {} }, now, false), false);
  assert.equal(V.historyNeedsFetch({ at: now - 6 * 60000, data: {} }, now, false), true);
  assert.equal(V.historyNeedsFetch({ at: now - 60000, data: {} }, now, true), true);
});
test('nameMatches: 초성만, 초성과 글자 섞어서, 이름 중간부터도 찾는다', () => {
  assert.equal(V.nameMatches('강현성', 'ㄱㅎㅅ'), true);
  assert.equal(V.nameMatches('강현성', 'ㅎㅅ'), true);
  assert.equal(V.nameMatches('강현성', '강ㅎ'), true);
  assert.equal(V.nameMatches('강현성', 'ㄱ현'), true);
  assert.equal(V.nameMatches('강현성', 'ㄱㅅ'), false);
  assert.equal(V.nameMatches('김하윤', 'ㄲ'), false);
  assert.equal(V.nameMatches('꼬마', 'ㄲ'), true);
  assert.equal(V.nameMatches('강현성 (1학년)', '1학'), true);
});
test('bulkFilter: 초성으로도 거른다', () => {
  const f = plain(V.bulkFilter(bulkClasses, 'ㄱㅎ'));
  assert.deepEqual(f.map(c => c.members.map(m => m.학생ID)), [['S1', 'S2']]);
  assert.deepEqual(plain(V.bulkFilter(bulkClasses, 'ㅂ ㄴ')).map(c => c.반), ['1학년 2반']);
});
test('upcomingStart: 출석 주일이 아직 없고 시작주일이 있으면 그 날짜 (명단만 보기)', () => {
  assert.equal(V.upcomingStart({ sundays: [], 시작주일: '2027-01-03' }), '2027-01-03');
  assert.equal(V.upcomingStart({ sundays: ['2027-01-03'], 시작주일: '2027-01-03' }), '');
  assert.equal(V.upcomingStart({ sundays: [], 시작주일: '' }), '');
  assert.match(V.previewNotice('2027-01-03'), /^1월 3일 \(주일\)부터 출석을 입력할 수 있어요/);
});
test('canAddFriend: 학생 반은 모두, 행정/찬양팀만 빼고', () => {
  assert.equal(V.canAddFriend({ 반: '새친구반', 구분: '학생' }), true);
  assert.equal(V.canAddFriend({ 반: '2학년 성경고사반', 구분: '학생' }), true);
  assert.equal(V.canAddFriend({ 반: '행정/찬양팀', 구분: '행정교사' }), false);
  assert.equal(V.canAddFriend(undefined), false);
});
