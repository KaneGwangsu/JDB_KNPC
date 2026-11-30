const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const V = load(['src/App.html', 'src/Admin.html']);

const person = (id, kind, name, cls, extra) => Object.assign(
  { 학생ID: id, 구분: kind, 이름: name, 표시이름: name, 학년: '1학년', 반: cls, 뺀주일: '', 장기결석: false }, extra);

test('탭 목록', () => {
  assert.deepEqual(plain(V.ADMIN_TABS).map(t => t.label), ['명단', '예외인정', '예외주차', '출석 그룹', '명단 교체']);
});
test('관리자 열쇠는 App에 있다', () => {
  V.adminKey.clear();
  assert.equal(V.adminKey.get(), null);
  V.adminKey.set('t');
  assert.equal(V.adminKey.get(), 't');
  V.adminKey.clear();
});
test('isReloginError', () => {
  assert.equal(V.isReloginError(new Error('다시 로그인해 주세요')), true);
  assert.equal(V.isReloginError(new Error('다른 오류')), false);
  assert.equal(V.isReloginError(null), false);
});
test('peopleOfClass: 담임 → 이름순 → 장기결석, 뺀 사람과 다른 반 제외', () => {
  const data = { people: [
    person('S3', '학생', '다은', '1학년 4반'),
    person('S1', '학생', '가온', '1학년 4반', { 장기결석: true }),
    person('T1', '담임교사', '박교사', '1학년 4반'),
    person('S2', '학생', '나래', '1학년 4반'),
    person('S4', '학생', '빠진', '1학년 4반', { 뺀주일: '2026-10-04' }),
    person('S5', '학생', '딴반', '1학년 5반'),
  ] };
  assert.deepEqual(V.peopleOfClass(data, '1학년 4반').map(p => p.학생ID), ['T1', 'S2', 'S3', 'S1']);
});
test('removedPeople: 뺀 주일 내림차순', () => {
  const data = { people: [
    person('S1', '학생', 'a', 'x', { 뺀주일: '2026-09-06' }),
    person('S2', '학생', 'b', 'x'),
    person('S3', '학생', 'c', 'x', { 뺀주일: '2026-10-11' }),
  ] };
  assert.deepEqual(V.removedPeople(data).map(p => p.학생ID), ['S3', 'S1']);
});
test('moveConfirm', () => {
  assert.equal(V.moveConfirm({ 표시이름: '김하윤 (2학년)' }, '1학년 3반', '2026-11-01'),
    '김하윤 (2학년)을 11월 1일 주일부터 1학년 3반(으)로 옮길까요?');
});
test('exceptionRows', () => {
  const item = (id, date, cls, reason, exception) => ({ 날짜: date, 학생ID: id, 이름: id, 표시이름: id, 반: cls, 사유: reason, 예외: exception });
  const data = {
    items: [
      item('S1', '2026-10-18', 'A', '감기', false),
      item('S2', '2026-10-18', 'A', '', false),
      item('S1', '2026-10-11', 'A', '', true),
      item('S1', '2026-10-04', 'A', '', true),
      item('S3', '2026-10-18', 'B', '여행', false),
    ],
    counts: { S1: 2 },
  };
  const hidden = plain(V.exceptionRows(data, '', false));
  assert.deepEqual(hidden.todo.map(r => r.학생ID), ['S1', 'S3']);
  assert.deepEqual(hidden.done.map(r => r.날짜), ['2026-10-11', '2026-10-04']);
  assert.equal(hidden.todo[0].count, 2);
  assert.equal(hidden.todo[0].canApprove, false);
  assert.equal(hidden.todo[1].canApprove, true);
  assert.deepEqual(plain(V.exceptionRows(data, '', true)).todo.map(r => r.학생ID), ['S1', 'S2', 'S3']);
  assert.deepEqual(plain(V.exceptionRows(data, 'B', true)).todo.map(r => r.학생ID), ['S3']);
  assert.equal(V.exceptionConfirm({ 표시이름: '가온', 날짜: '2026-10-18', count: 1 }), '가온 10월 18일 결석을 출석으로 인정할까요? (인정 2/2)');
});
test('rowsFromSheet: 빈 줄·공백·숫자 학년', () => {
  const aoa = [['구분', '이름 ', '학년', '반', '담당교사'], ['학생', ' 가 ', '1', '1반', '김선생'], ['', '', '', '', ''], ['행정교사', '나', '', '행정팀', '나']];
  assert.deepEqual(plain(V.rowsFromSheet(aoa)), [
    { 구분: '학생', 이름: '가', 학년: '1학년', 반: '1반', 담당교사: '김선생', _row: 2 },
    { 구분: '행정교사', 이름: '나', 학년: '', 반: '행정팀', 담당교사: '나', _row: 4 },
  ]);
});
test('rowsFromPaste: 열 이름 줄이 있어도 없어도', () => {
  assert.equal(V.rowsFromPaste('구분\t이름\t학년\t반\t담당교사\n학생\t가\t1학년\t1반\t김').length, 1);
  assert.equal(V.rowsFromPaste('학생\t가\t1학년\t1반\t김\n학생\t나\t1학년\t1반\t김\n').length, 2);
  assert.deepEqual(plain(V.rowsFromPaste('학생\t가\t2\t1반\t김\r\n')), [{ 구분: '학생', 이름: '가', 학년: '2학년', 반: '1반', 담당교사: '김', _row: 1 }]);
});
test('XLSX_URL', () => {
  assert.equal(V.XLSX_URL, 'https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js');
});
test('명단 교체 문구', () => {
  const counts = { 학생: 179, 행정교사: 10, 담임교사: 26, 반: 27 };
  assert.equal(V.rosterCountsText(counts), '학생 179명, 행정교사 10명, 담임교사 26명, 반 27개');
  assert.equal(V.replaceConfirm('2026', { 학년도: '2027', 시작주일: '2027-01-03' }, counts),
    '지금 파일을 "2026 출석부(보관)"으로 복사해 둔 뒤, 학생·반·출석·변경이력·집계 제외 주를 모두 비우고 새 명단(학생 179명, 행정교사 10명, 담임교사 26명, 반 27개)을 넣어요. 2027학년도는 1월 3일 주일부터예요. 바꿀까요?');
});
test('clearedRosterRead: 새 파일을 고르거나 읽기에 실패하면 읽은 명단과 미리 확인을 지운다', () => {
  const state = { year: '2027', start: '2027-03-07', source: 'a.xlsx', rows: [{}], preview: { errors: [], counts: {} }, paste: false, pasteText: '', archiveUrl: '' };
  assert.deepEqual(plain(V.clearedRosterRead(state)), Object.assign({}, state, { source: '', rows: null, preview: null }));
  assert.equal(state.rows.length, 1);
});
test('열쇠와 함께 역할도 기억하고, 관리자 화면은 관리자 역할만', () => {
  V.adminKey.clear();
  assert.equal(V.adminKey.role(), null);
  V.adminKey.set('t1', 'viewer');
  assert.deepEqual([V.adminKey.get(), V.adminKey.role()], ['t1', 'viewer']);
  assert.equal(V.canUseAdminScreen(), false);
  V.adminKey.set('t2', 'admin');
  assert.equal(V.canUseAdminScreen(), true);
  V.adminKey.set('t3');
  assert.equal(V.adminKey.role(), 'admin');
  V.adminKey.clear();
  assert.deepEqual([V.adminKey.get(), V.adminKey.role()], [null, null]);
  assert.equal(V.canUseAdminScreen(), false);
});
test('tabBarHtml: 탭 4개, 지금 화면에 aria-current', () => {
  V.BASE_URL = 'https://x/exec';
  const html = V.tabBarHtml('dashboard');
  assert.equal((html.match(/class="tab"/g) || []).length, 4);
  assert.match(html, /\?page=dashboard" aria-current="page"/);
  assert.ok(!/\?page=admin" aria-current/.test(html));
  assert.match(html, /출석 체크.*게시판.*출석 현황.*관리/s);
});
test('gradeCsv: BOM, 쉼표·따옴표 감싸기, 줄마다 CRLF', () => {
  assert.equal(V.gradeCsv([['이름', '반'], ['가"온', 'a,b'], [1, '']]), '\ufeff이름,반\r\n"가""온","a,b"\r\n1,\r\n');
});
test('gradeFileName', () => {
  assert.equal(V.gradeFileName({ 학년도: '2026', 최근주일: '2026-10-18' }, 'xlsx'), '2026 출석 그룹 (' + V.formatShortDate('2026-10-18') + '까지).xlsx');
});
test('isBusyError: 저장 잠금·동시 실행 초과만 다시 보낸다', () => {
  assert.equal(V.isBusyError('다른 선생님이 저장 중이에요. 잠시 후 다시 눌러 주세요.'), true);
  assert.equal(V.isBusyError('Exception: Too many simultaneous invocations: Spreadsheets'), true);
  assert.equal(V.isBusyError('Service invoked too many times for one day'), true);
  assert.equal(V.isBusyError('비밀번호를 30번 틀려서 10분 동안 막혔어요. 잠시 후 다시 해 주세요.'), false);
  assert.equal(V.isBusyError('다시 로그인해 주세요'), false);
});
test('hasRole: 높은 역할은 낮은 역할의 일을 한다', () => {
  V.adminKey.set('m', 'member');
  assert.deepEqual([V.hasRole('member'), V.hasRole('viewer'), V.hasRole('admin')], [true, false, false]);
  V.adminKey.set('v', 'viewer');
  assert.deepEqual([V.hasRole('member'), V.hasRole('viewer'), V.hasRole('admin')], [true, true, false]);
  V.adminKey.clear();
  assert.equal(V.hasRole('member'), false);
});
