const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const { asMember } = require('./helpers/member');
const d = plain(load(['src/Rules.gs', 'src/TestData.gs']).buildTestData('2026-10-18', 8, 20261024));
const W8 = '2026-10-18';

function fresh() {
  const ctx = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs', 'src/Data.gs', 'src/Setup.gs', 'src/Auth.gs', 'src/Api.gs', 'src/AdminApi.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-10-24', now: '2026-10-24 15:00', secrets: { ADMIN_PASSWORD: 'pw1234' } });
  ctx.loadTestData_();
  return asMember(ctx);
}
const token = ctx => ctx.adminLogin('pw1234').token;
const person = (ctx, id) => ctx.readTable_('학생').find(s => s.학생ID === id);
const classRow = (ctx, key) => ctx.readTable_('반').find(c => c.반 === key);
const inSheet = (ctx, cls, date, id) => plain(ctx.getClassSheet(cls, date)).members.some(m => m.학생ID === id);
// 3학년 6반은 마지막 주(W8) 기록이 없어서, 명단 변화가 그 주 출석 화면에 그대로 보인다.
const emptyClassStudent = ctx => plain(ctx.getClassSheet(d.cases.emptyClass, W8)).members.find(m => m.구분 === '학생').학생ID;

test('관리자 함수는 열쇠 없이 막힌다', () => {
  const ctx = fresh();
  for (const [name, args] of [['getAdminData', []], ['adminAddPerson', [{}, W8]], ['adminMovePerson', ['S0001', '1학년 2반', W8]],
    ['adminRemovePerson', ['S0001', W8]], ['adminRestorePerson', ['S0001', W8]], ['adminRenamePerson', ['S0001', '가']],
    ['getExceptionData', []], ['setException', ['S0001', W8, true]], ['addExcludedWeek', [W8, '수련회']], ['removeExcludedWeek', [W8]]]) {
    assert.throws(() => ctx[name]('bad', ...args), { message: '다시 로그인해 주세요' }, name);
  }
});

test('planMove: 같은 반은 막고, 학생 학년과 담임 담당교사를 맞춘다', () => {
  const ctx = load(['src/Rules.gs']);
  const classRows = [
    { 반: '1학년 1반', 학년: '1학년', 담당교사: '김담임', 구분: '학생', _row: 2 },
    { 반: '2학년 1반', 학년: '2학년', 담당교사: '이담임', 구분: '학생', _row: 3 },
    { 반: '새친구반', 학년: '', 담당교사: '박담임', 구분: '학생', _row: 4 },
    { 반: '행정팀', 학년: '', 담당교사: '박담임', 구분: '행정교사', _row: 7 },
  ];
  const kid = { 학생ID: 'S0001', 구분: '학생', 이름: '가', 학년: '1학년', 반: '1학년 1반', _row: 5 };
  const base = { classRows, dateKey: W8, stamp: '2026-10-24 15:00' };
  assert.deepEqual(plain(ctx.planMove(Object.assign({ person: kid, target: classRows[0] }, base))).errors, ['이미 그 반이에요']);
  const toGrade = plain(ctx.planMove(Object.assign({ person: kid, target: classRows[1] }, base)));
  assert.deepEqual([toGrade.student.반, toGrade.student.학년, toGrade.classUpdates.length], ['2학년 1반', '2학년', 0]);
  assert.deepEqual(toGrade.history, { 처리일시: '2026-10-24 15:00', 학생ID: 'S0001', 이름: '가', 종류: '반이동', 이전: '1학년 1반', 이후: '2학년 1반', 적용주일: W8, 처리자: '관리자' });
  assert.equal(plain(ctx.planMove(Object.assign({ person: kid, target: classRows[2] }, base))).student.학년, '1학년');
  assert.deepEqual(plain(ctx.planMove(Object.assign({ person: kid, target: classRows[3] }, base))).errors, ['그 반에는 학생을(를) 넣을 수 없어요']);
  const teacher = { 학생ID: 'H0001', 구분: '담임교사', 이름: '김담임', 학년: '1학년', 반: '1학년 1반', _row: 6 };
  const moved = plain(ctx.planMove(Object.assign({ person: teacher, target: classRows[2] }, base)));
  assert.equal(moved.student.학년, '');
  assert.deepEqual(moved.classUpdates.map(c => [c.반, c.담당교사, c._row]), [['1학년 1반', '', 2], ['새친구반', '김담임', 4]]);
});

test('반 이동 뒤에도 지난 주 반별 인원은 그대로', () => {
  const ctx = fresh(); const T = token(ctx);
  const before6 = plain(ctx.getClassSheet('3학년 6반', '2026-10-11')).members.length;
  const id = emptyClassStudent(ctx);
  ctx.adminMovePerson(T, id, '3학년 5반', W8);
  assert.equal(plain(ctx.getClassSheet('3학년 6반', '2026-10-11')).members.length, before6);
  assert.ok(inSheet(ctx, '3학년 5반', W8, id));
  assert.ok(!inSheet(ctx, '3학년 6반', W8, id));
  const h = ctx.readTable_('변경이력').find(e => e.학생ID === id && e.종류 === '반이동');
  assert.deepEqual([h.이전, h.이후, h.적용주일, h.처리자], ['3학년 6반', '3학년 5반', W8, '관리자']);
  assert.throws(() => ctx.adminMovePerson(T, id, '3학년 5반', W8), { message: '이미 그 반이에요' });
  assert.throws(() => ctx.adminMovePerson(T, id, '1학년 1반', '2026-10-12'), { message: '학년도 안의 주일을 골라 주세요' });
});

test('담임 반 이동은 담당교사도 바꾼다', () => {
  const ctx = fresh(); const T = token(ctx);
  const h = ctx.readTable_('학생').find(s => s.구분 === '담임교사' && s.반 === '1학년 1반');
  ctx.adminMovePerson(T, h.학생ID, '2학년 1반', W8);
  assert.equal(classRow(ctx, '2학년 1반').담당교사, h.이름);
  assert.equal(classRow(ctx, '1학년 1반').담당교사, '');
  assert.equal(person(ctx, h.학생ID).학년, '2학년');
  assert.equal(plain(ctx.getClassSheet('2학년 1반', W8)).담당교사, h.이름);
});

test('관리자 추가: 구분별 ID, 반 학년, 담임이면 담당교사', () => {
  const ctx = fresh(); const T = token(ctx);
  const s = plain(ctx.adminAddPerson(T, { 구분: '학생', 이름: ' 새 학생 ', 학년: '3학년', 반: '1학년 4반' }, W8));
  assert.match(s.학생ID, /^S\d{4}$/);
  assert.deepEqual([person(ctx, s.학생ID).이름, person(ctx, s.학생ID).학년, person(ctx, s.학생ID).등록일], ['새 학생', '1학년', W8]);
  assert.ok(inSheet(ctx, '1학년 4반', W8, s.학생ID));
  assert.ok(!inSheet(ctx, '1학년 4반', '2026-10-11', s.학생ID));
  const h = ctx.readTable_('변경이력').find(e => e.학생ID === s.학생ID);
  assert.deepEqual([h.종류, h.이후, h.적용주일, h.처리자], ['등록', '1학년 4반', W8, '관리자']);
  const t = plain(ctx.adminAddPerson(T, { 구분: '담임교사', 이름: '새 담임', 학년: '', 반: '새친구반' }, W8));
  assert.match(t.학생ID, /^H\d{4}$/);
  assert.equal(classRow(ctx, '새친구반').담당교사, '새 담임');
  const a = plain(ctx.adminAddPerson(T, { 구분: '행정교사', 이름: '새 행정', 학년: '', 반: '행정팀' }, W8));
  assert.match(a.학생ID, /^T\d{4}$/);
  assert.throws(() => ctx.adminAddPerson(T, { 구분: '학생', 이름: '', 학년: '1학년', 반: '1학년 4반' }, W8), /이름을 1~20글자로 넣어 주세요/);
  assert.throws(() => ctx.adminAddPerson(T, { 구분: '학생', 이름: '가', 학년: '', 반: '새친구반' }, W8), /학년을 골라 주세요/);
  assert.throws(() => ctx.adminAddPerson(T, { 구분: '학부모', 이름: '가', 학년: '1학년', 반: '1학년 4반' }, W8), /구분/);
  assert.throws(() => ctx.adminAddPerson(T, { 구분: '학생', 이름: '가', 학년: '1학년', 반: '없는반' }, W8), /없는 반이에요/);
  assert.throws(() => ctx.adminAddPerson(T, { 구분: '학생', 이름: '가', 학년: '1학년', 반: '1학년 4반' }, '2026-08-23'), { message: '학년도 안의 주일을 골라 주세요' });
});

test('빼기와 다시 넣기', () => {
  const ctx = fresh(); const T = token(ctx);
  const id = emptyClassStudent(ctx);
  const C = d.cases.emptyClass;
  ctx.adminRemovePerson(T, id, W8);
  assert.equal(person(ctx, id).뺀주일, W8);
  assert.ok(!inSheet(ctx, C, W8, id));
  assert.ok(inSheet(ctx, C, '2026-10-11', id));
  assert.throws(() => ctx.adminRemovePerson(T, id, W8), { message: '이미 명단에서 빠져 있어요' });
  ctx.adminRestorePerson(T, id, W8);
  assert.equal(person(ctx, id).뺀주일, '');
  assert.ok(inSheet(ctx, C, W8, id));
  assert.throws(() => ctx.adminRestorePerson(T, id, W8), { message: '명단에 있는 사람이에요' });
  const kinds = plain(ctx.readTable_('변경이력')).filter(e => e.학생ID === id && e.처리자 === '관리자').map(e => [e.종류, e.적용주일]);
  assert.deepEqual(kinds, [['빼기', W8], ['다시넣기', W8]]);
  // 마지막으로 바뀐 주일(뺀 주일)보다 앞 주일로 다시 넣으면 소속 계산이 꼬이므로 막는다.
  const r = d.cases.removed;
  assert.throws(() => ctx.adminRestorePerson(T, r, '2026-09-27'), /10월 11일 주일에 마지막으로 바뀌었어요/);
  ctx.adminRestorePerson(T, r, W8);
  assert.ok(inSheet(ctx, '2학년 2반', W8, r));
  assert.ok(!inSheet(ctx, '2학년 2반', '2026-10-11', r));
});

test('같은 주일·같은 분에 빼고 다시 넣어도 앞 주 명단은 그대로', () => {
  const ctx = fresh(); const T = token(ctx);
  const id = emptyClassStudent(ctx);
  ctx.adminRemovePerson(T, id, W8);
  ctx.adminRestorePerson(T, id, W8);
  // 출석 줄 없이 소속만으로 보도록 그 사람의 출석 기록은 빼고 본다.
  const data = { students: ctx.readTable_('학생'), history: ctx.readTable_('변경이력'), attendance: [] };
  assert.ok(plain(ctx.rosterAt(data, d.cases.emptyClass, '2026-10-11')).some(m => m.학생ID === id));
  assert.ok(plain(ctx.rosterAt(data, d.cases.emptyClass, W8)).some(m => m.학생ID === id));
});

test('마지막 소속 변경보다 앞 주일로는 옮기거나 빼지 못한다', () => {
  const ctx = fresh(); const T = token(ctx);
  const id = emptyClassStudent(ctx);
  ctx.adminMovePerson(T, id, '3학년 5반', W8);
  assert.throws(() => ctx.adminMovePerson(T, id, '3학년 4반', '2026-10-11'), /10월 18일 주일에 마지막으로 바뀌었어요/);
  assert.throws(() => ctx.adminRemovePerson(T, id, '2026-10-11'), /10월 18일 주일에 마지막으로 바뀌었어요/);
  assert.equal(person(ctx, id).반, '3학년 5반');
  const data = { students: ctx.readTable_('학생'), history: ctx.readTable_('변경이력'), attendance: [] };
  assert.ok(plain(ctx.rosterAt(data, '3학년 6반', '2026-09-06')).some(m => m.학생ID === id));
  ctx.adminMovePerson(T, id, '3학년 4반', W8);
  assert.equal(person(ctx, id).반, '3학년 4반');
});

test('학생은 행정교사 반에, 행정교사는 학생 반에 넣거나 옮길 수 없다', () => {
  const ctx = fresh(); const T = token(ctx);
  assert.throws(() => ctx.adminAddPerson(T, { 구분: '학생', 이름: '가', 학년: '1학년', 반: '행정팀' }, W8), /그 반에는 학생을\(를\) 넣을 수 없어요/);
  assert.throws(() => ctx.adminAddPerson(T, { 구분: '행정교사', 이름: '가', 학년: '', 반: '1학년 1반' }, W8), /그 반에는 행정교사을\(를\) 넣을 수 없어요/);
  const kid = emptyClassStudent(ctx);
  assert.throws(() => ctx.adminMovePerson(T, kid, '행정팀', W8), /그 반에는 학생을\(를\) 넣을 수 없어요/);
  const admin = ctx.readTable_('학생').find(s => s.구분 === '행정교사');
  assert.throws(() => ctx.adminMovePerson(T, admin.학생ID, '1학년 1반', W8), /그 반에는 행정교사을\(를\) 넣을 수 없어요/);
  const h = ctx.readTable_('학생').find(s => s.구분 === '담임교사' && s.반 === '1학년 1반');
  ctx.adminMovePerson(T, h.학생ID, '행정팀', W8);
  assert.equal(person(ctx, h.학생ID).반, '행정팀');
});

test('이름 고치기: 학생 탭만 바뀌고 지난 출석 줄 이름은 그대로', () => {
  const ctx = fresh(); const T = token(ctx);
  const s = d.cases.streak;
  const old = person(ctx, s).이름;
  ctx.adminRenamePerson(T, s, '  고친  이름 ');
  assert.equal(person(ctx, s).이름, '고친 이름');
  assert.ok(ctx.readTable_('출석').filter(a => a.학생ID === s).every(a => a.이름 === old));
  const h = ctx.readTable_('변경이력').find(e => e.학생ID === s && e.종류 === '이름고치기');
  assert.deepEqual([h.이전, h.이후, h.적용주일, h.처리자], [old, '고친 이름', W8, '관리자']);
  assert.throws(() => ctx.adminRenamePerson(T, s, ' '), { message: '이름을 1~20글자로 넣어 주세요' });
  assert.throws(() => ctx.adminRenamePerson(T, 'S9999', '가'), /없는 사람/);
});

test('예외인정: 2회 제한과 취소', () => {
  const ctx = fresh(); const T = token(ctx);
  const s = d.cases.streak;
  ctx.setException(T, s, '2026-10-18', true);
  ctx.setException(T, s, '2026-10-11', true);
  assert.throws(() => ctx.setException(T, s, '2026-09-20', true), /이미 2번 인정했어요/);
  ctx.setException(T, s, '2026-10-11', false);
  ctx.setException(T, s, '2026-09-20', true);
  const rec = ctx.readTable_('출석').find(a => a.학생ID === s && a.날짜 === '2026-10-18');
  assert.deepEqual([rec.상태, rec.예외], ['출석', '예외']);
  const back = ctx.readTable_('출석').find(a => a.학생ID === s && a.날짜 === '2026-10-11');
  assert.deepEqual([back.상태, back.예외], ['결석', '']);
  assert.throws(() => ctx.setException(T, s, '2026-08-30', true), /결석 기록만 인정할 수 있어요/);
  assert.throws(() => ctx.setException(T, s, '2026-10-11', false), /예외인정한 기록이 아니에요/);
  assert.throws(() => ctx.setException(T, s, '2026-09-27', true), /출석 기록이 없어요/);
  const data = plain(ctx.getDashboardData(ctx.adminLogin('pw1234').token));
  assert.deepEqual(data.roster.find(p => p.id === s).exceptions, ['2026-09-20', '2026-10-18']);
  assert.equal(plain(ctx.getExceptionData(T)).counts[s], 2);
  const kinds = plain(ctx.readTable_('변경이력')).filter(e => e.학생ID === s).map(e => [e.종류, e.이후, e.처리자]);
  assert.deepEqual(kinds.slice(1), [['예외인정', '2026-10-18', '관리자'], ['예외인정', '2026-10-11', '관리자'],
    ['예외취소', '2026-10-11', '관리자'], ['예외인정', '2026-09-20', '관리자']]);
});

test('getExceptionData: 학년도 결석·예외 줄 전부, 날짜 내림차순', () => {
  const ctx = fresh(); const T = token(ctx);
  ctx.setException(T, d.cases.streak, W8, true);
  const p = plain(ctx.getExceptionData(T));
  const absences = ctx.readTable_('출석').filter(a => a.상태 === '결석').length;
  assert.equal(p.items.length, absences + 1);
  assert.ok(p.items.some(x => x.사유 === '' && !x.예외));
  const dates = p.items.map(x => x.날짜);
  assert.deepEqual(dates, dates.slice().sort().reverse());
  const ex = p.items.find(x => x.학생ID === d.cases.streak && x.날짜 === W8);
  assert.deepEqual([ex.예외, ex.반, ex.이름, typeof ex.표시이름], [true, '2학년 1반', person(ctx, d.cases.streak).이름, 'string']);
  assert.equal(p.counts[d.cases.streak], 1);
});

test('예외주차 추가·삭제가 대시보드에 반영된다', () => {
  const ctx = fresh(); const T = token(ctx);
  ctx.addExcludedWeek(T, '2026-10-11', '가을 행사');
  assert.ok(plain(ctx.getDashboardData(ctx.adminLogin('pw1234').token)).excluded.some(e => e.week === '2026-10-11'));
  ctx.addExcludedWeek(T, '2026-10-11', '가을 소풍');
  assert.deepEqual(plain(ctx.readTable_('집계제외주')).filter(e => e.날짜 === '2026-10-11').map(e => e.사유), ['가을 소풍']);
  ctx.removeExcludedWeek(T, '2026-10-11');
  assert.ok(!plain(ctx.getDashboardData(ctx.adminLogin('pw1234').token)).excluded.some(e => e.week === '2026-10-11'));
  assert.ok(plain(ctx.getDashboardData(ctx.adminLogin('pw1234').token)).excluded.some(e => e.week === '2026-10-04'));
  assert.throws(() => ctx.addExcludedWeek(T, '2026-10-12', 'x'), { message: '학년도 안의 주일을 골라 주세요' });
  assert.throws(() => ctx.addExcludedWeek(T, '2026-08-23', 'x'), { message: '학년도 안의 주일을 골라 주세요' });
});

test('예외주차는 앞으로 올 주일도 미리 넣고 지울 수 있다', () => {
  const ctx = fresh(); const T = token(ctx);
  ctx.addExcludedWeek(T, '2026-11-15', '수련회');
  assert.ok(plain(ctx.getDashboardData(ctx.adminLogin('pw1234').token)).excluded.some(e => e.week === '2026-11-15'));
  assert.ok(plain(ctx.getAdminData(T)).excluded.some(e => e.날짜 === '2026-11-15'));
  ctx.removeExcludedWeek(T, '2026-11-15');
  assert.ok(!ctx.readTable_('집계제외주').some(e => e.날짜 === '2026-11-15'));
  assert.throws(() => ctx.addExcludedWeek(T, '2026-11-16', 'x'), { message: '학년도 안의 주일을 골라 주세요' });
  assert.throws(() => ctx.removeExcludedWeek(T, '2026-11-16'), { message: '학년도 안의 주일을 골라 주세요' });
  // 학생 일(반 이동 등)은 여전히 지난 주일까지만
  assert.throws(() => ctx.adminRemovePerson(T, d.cases.streak, '2026-10-25'), { message: '학년도 안의 주일을 골라 주세요' });
});

test('getAdminData: 예외주차 고르기용 다음 26주일', () => {
  const ctx = fresh();
  const p = plain(ctx.getAdminData(token(ctx)));
  assert.equal(p.upcomingSundays.length, 26);
  assert.deepEqual([p.upcomingSundays[0], p.upcomingSundays[25]], ['2026-10-25', '2027-04-18']);
});

test('getAdminData: 뺀 사람과 장기결석 표시', () => {
  const ctx = fresh(); const T = token(ctx);
  const p = plain(ctx.getAdminData(T));
  assert.equal(p.people.find(x => x.학생ID === d.cases.longAbsent).장기결석, true);
  assert.equal(p.people.find(x => x.학생ID === d.cases.removed).뺀주일, '2026-10-11');
  assert.equal(p.기준.장기결석, 4);
  assert.equal(p.기준.등반, 3);
  assert.deepEqual([p.학년도, p.시작주일, p.defaultSunday, p.sundays.length], ['2026', '2026-08-30', W8, 8]);
  assert.equal(p.classes.length, 27);
  assert.deepEqual(p.excluded, [{ 날짜: '2026-10-04', 사유: '테스트 수련회' }]);
  assert.equal(p.people.length, ctx.readTable_('학생').length);
  assert.deepEqual(Object.keys(p.people[0]).sort(), ['구분', '반', '뺀주일', '이름', '장기결석', '표시이름', '학년', '학생ID'].sort());
  // 최근 주일(W8)까지 센다: streak 학생의 W3를 결석으로 바꾸면 W3·W4·W7·W8 4주 연속(제외 주·미입력 건너뜀).
  const s = d.cases.streak;
  assert.equal(p.people.find(x => x.학생ID === s).장기결석, false);
  const w3 = ctx.readTable_('출석').find(a => a.학생ID === s && a.날짜 === '2026-09-13');
  ctx.updateRows_('출석', [Object.assign({}, w3, { 상태: '결석' })]);
  assert.equal(plain(ctx.getAdminData(T)).people.find(x => x.학생ID === s).장기결석, true);
});

// ── 최종 검토 보정 ───────────────────────────────────

test('관리자가 인정한 사유 없는 결석은 담임이 그대로 다시 저장해도 막히지 않는다', () => {
  const ctx = fresh(); const T = token(ctx);
  const C = d.cases.emptyClass;
  const ms = plain(ctx.getClassSheet(C, W8)).members;
  ctx.saveClassSheet(C, W8, ms.map(m => ({ 학생ID: m.학생ID, 상태: '결석', 사유: '' })));
  const id = ms[0].학생ID;
  ctx.setException(T, id, W8, true);
  const sheet = plain(ctx.getClassSheet(C, W8)).members;
  const mine = sheet.find(m => m.학생ID === id);
  assert.deepEqual([mine.상태, mine.예외, mine.사유], ['결석', true, '']);
  ctx.saveClassSheet(C, W8, sheet.map(m => ({ 학생ID: m.학생ID, 상태: m.상태, 사유: m.사유, 예외: m.예외 })));
  const row = ctx.readTable_('출석').find(a => a.학생ID === id && a.날짜 === W8);
  assert.deepEqual([row.상태, row.예외], ['출석', '예외']);
  // 새로 예외를 거는 것은 여전히 사유가 있어야 한다
  const other = sheet[1].학생ID;
  assert.throws(() => ctx.saveClassSheet(C, W8, [{ 학생ID: other, 상태: '결석', 사유: '', 예외: true }]), /예외인정은 사유가 있어야 해요/);
});

function failAppend(ctx, tab) {
  const orig = ctx.DB_BACKEND.appendRows;
  ctx.DB_BACKEND.appendRows = function (name, records) {
    if (name === tab) throw new Error('기록 실패');
    return orig.call(ctx.DB_BACKEND, name, records);
  };
}

test('변경이력을 먼저 쓴다: 이력 쓰기가 실패하면 학생·반 표는 그대로', () => {
  const ctx = fresh(); const T = token(ctx);
  const id = emptyClassStudent(ctx);
  const snap = () => JSON.stringify([ctx.readTable_('학생'), ctx.readTable_('반')]);
  const before = snap();
  failAppend(ctx, '변경이력');
  assert.throws(() => ctx.adminMovePerson(T, id, '3학년 5반', W8), /기록 실패/);
  assert.throws(() => ctx.adminRemovePerson(T, id, W8), /기록 실패/);
  assert.throws(() => ctx.adminRenamePerson(T, id, '새이름'), /기록 실패/);
  assert.throws(() => ctx.adminAddPerson(T, { 구분: '학생', 이름: '새친구', 학년: '1학년', 반: '1학년 1반' }, W8), /기록 실패/);
  const removed = d.cases.removed;
  assert.throws(() => ctx.adminRestorePerson(T, removed, W8), /기록 실패/);
  assert.equal(snap(), before);
});

test('이력은 쓰였는데 학생 표 쓰기가 멈춰도 지난 주 명단은 바뀌지 않는다', () => {
  const ctx = fresh(); const T = token(ctx);
  const id = emptyClassStudent(ctx);
  const weeks = ['2026-09-06', '2026-10-11', W8];
  const snap = () => JSON.stringify(weeks.map(w => ['3학년 6반', '3학년 5반'].map(c => plain(ctx.getClassSheet(c, w)).members.map(m => m.학생ID))));
  const before = snap();
  const orig = ctx.DB_BACKEND.updateRows;
  ctx.DB_BACKEND.updateRows = function (name, records) {
    if (name === '학생') throw new Error('학생 쓰기 실패');
    return orig.call(ctx.DB_BACKEND, name, records);
  };
  assert.throws(() => ctx.adminMovePerson(T, id, '3학년 5반', W8), /학생 쓰기 실패/);
  assert.equal(snap(), before);
});

test('시작주일이 아직 오지 않은 새 학년도: 그날을 골라 명단을 다룰 수 있다', () => {
  const ctx = fresh(); const T = token(ctx);
  const rows = [
    { 구분: '학생', 이름: '가', 학년: '1학년', 반: '1반', 담당교사: '김선생', _row: 2 },
    { 구분: '학생', 이름: '나', 학년: '1학년', 반: '1반', 담당교사: '김선생', _row: 3 },
    { 구분: '학생', 이름: '라', 학년: '1학년', 반: '새친구반', 담당교사: '신선생', _row: 4 },
    { 구분: '행정교사', 이름: '정팀장', 학년: '', 반: '행정팀', 담당교사: '정팀장', _row: 5 },
  ];
  const START = '2027-03-07';
  ctx.replaceRoster(T, rows, { 학년도: '2027', 시작주일: START });
  const p = plain(ctx.getAdminData(T));
  assert.deepEqual(p.sundays, [START]);
  const kids = p.people.filter(x => x.구분 === '학생');
  ctx.adminMovePerson(T, kids[0].학생ID, '새친구반', START);
  ctx.adminRemovePerson(T, kids[1].학생ID, START);
  ctx.adminRestorePerson(T, kids[1].학생ID, START);
  ctx.adminAddPerson(T, { 구분: '학생', 이름: '다', 학년: '1학년', 반: kids[0].반 }, START);
  assert.throws(() => ctx.adminRemovePerson(T, kids[1].학생ID, '2027-03-14'), { message: '학년도 안의 주일을 골라 주세요' });
});
