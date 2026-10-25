const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const V = load(['src/App.html', 'src/Attendance.html']);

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
  assert.deepEqual(plain(V.toggleStatus(m('S1', '결석', '감기'), '출석')), m('S1', '출석', ''));
  assert.equal(V.toggleStatus(m('S1', '', ''), '결석').상태, '결석');
});
test('모두 출석으로 기능은 없다', () => {
  assert.equal(typeof V.markAllPresent, 'undefined');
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
  assert.deepEqual(plain(V.toEntries(snap)), [{ 학생ID: 'S1', 상태: '출석', 사유: '' }, { 학생ID: 'S2', 상태: '결석', 사유: '감기' }]);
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
