// 테스트 데이터. 고정 시드로 예시 명단과 같은 구성의 가짜 명단과 출석을 만든다.
// 장기결석, 연속 결석, 등반, 반 이동, 명단에서 빼기 같은 상황을 일부러 넣어 둔다 (cases).

var TEST_SURNAMES = ['김', '이', '박', '최', '정', '강', '조', '윤', '장', '임', '한', '오', '서', '신', '권', '황', '안', '송', '류', '홍'];
var TEST_SYLLABLES = ['민', '서', '지', '하', '윤', '도', '현', '준', '예', '채', '수', '은', '유', '시', '나', '다', '연', '우', '주', '태', '아', '린', '율', '결', '람', '빈', '원', '호', '희', '성'];
var TEST_REASONS = ['감기', '가족 행사', '학원', '늦잠', ''];
var TEST_SPECIAL_REASON = '<b>병원</b> & "검사"';
var TEST_NEWCOMER_GRADES = ['1학년', '2학년', '2학년', '2학년', '2학년', '2학년', '3학년', '3학년', '3학년'];

// 같은 시드면 같은 수열을 내는 난수 (mulberry32)
function seededRandom_(seed) {
  var a = seed >>> 0;
  return function () {
    a = (a + 0x6D2B79F5) >>> 0;
    var t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function buildTestData(endSunday, weeks, seed) {
  if (weeks < 8) throw new Error('테스트 데이터는 8주 이상이어야 해요');
  var rand = seededRandom_(seed);
  var pick = function (list) { return list[Math.floor(rand() * list.length)]; };
  var used = { '강현성': true, '김하윤': true };
  var newName = function () {
    for (;;) {
      var name = pick(TEST_SURNAMES) + pick(TEST_SYLLABLES) + pick(TEST_SYLLABLES);
      if (!used[name]) { used[name] = true; return name; }
    }
  };

  var W = [];
  for (var i = 0; i < weeks; i++) W.push(addWeeks(endSunday, i - (weeks - 1)));
  var last = weeks - 1;

  // 명단 줄 만들기. rowsOf[반이름 키]에 그 반의 줄 번호를 모아 둔다.
  var rows = [];
  var rowsOf = {};
  var addRow = function (구분, 이름, 학년, 반, 담당교사) {
    var key = classKeyOf(학년, 반);
    (rowsOf[key] = rowsOf[key] || []).push(rows.length);
    rows.push({ 구분: 구분, 이름: 이름, 학년: 학년, 반: 반, 담당교사: 담당교사 });
  };
  var classIndex = 0;
  GRADES.forEach(function (grade, gi) {
    var count = [9, 9, 6][gi];
    for (var k = 1; k <= count; k++) {
      var teacher = newName();
      var size = 6 + (classIndex % 3);
      classIndex += 1;
      for (var s = 0; s < size; s++) {
        var forced = s === 0 && ((grade === '1학년' && k === 1) || (grade === '2학년' && k === 3));
        addRow('학생', forced ? '강현성' : newName(), grade, k + '반', teacher);
      }
    }
  });
  var bibleTeacher = newName();
  for (var b = 0; b < 8; b++) addRow('학생', newName(), '1학년', '성경고사반', bibleTeacher);
  var newcomerTeacher = newName();
  TEST_NEWCOMER_GRADES.forEach(function (grade, n) {
    addRow('학생', n === 1 || n === 6 ? '김하윤' : newName(), grade, '새친구반', newcomerTeacher);
  });
  var admins = [];
  for (var t = 0; t < 10; t++) admins.push(newName());
  admins.forEach(function (name) { addRow('행정교사', name, '', '행정팀', admins[0]); });

  var built = buildRoster(rows, W[0], W[0] + ' 09:00');
  if (built.errors.length) throw new Error(built.errors.join('\n'));
  var students = built.students;
  var history = built.history;
  var idAt = function (key, n) { return students[rowsOf[key][n]].학생ID; };
  var lastIn = function (key) { return idAt(key, rowsOf[key].length - 1); };
  var byId = {};
  students.forEach(function (s) { byId[s.학생ID] = s; });

  var cases = {
    sameNameOtherClass: [idAt('1학년 1반', 0), idAt('2학년 3반', 0)],
    sameNameSameClass: [idAt('새친구반', 1), idAt('새친구반', 6)],
    moved: lastIn('1학년 2반'),
    longAbsent: lastIn('1학년 4반'),
    removed: lastIn('2학년 2반'),
    streak: idAt('2학년 1반', 0),
    promoteYes: idAt('새친구반', 0),
    promoteNo: idAt('새친구반', 2),
    specialReason: { 학생ID: idAt('3학년 1반', 0), 날짜: W[6], 반: '3학년 1반' },
    emptyClass: '3학년 6반',
    partialClass: '3학년 5반',
  };

  // 반 이동 (W4부터 1학년 3반)과 명단에서 빼기 (W6부터)
  byId[cases.moved].반 = '1학년 3반';
  history.push({ 처리일시: W[3] + ' 13:00', 학생ID: cases.moved, 이름: byId[cases.moved].이름, 종류: '반이동', 이전: '1학년 2반', 이후: '1학년 3반', 적용주일: W[3] });
  byId[cases.removed].뺀주일 = W[6];
  history.push({ 처리일시: W[6] + ' 13:00', 학생ID: cases.removed, 이름: byId[cases.removed].이름, 종류: '빼기', 이전: '', 이후: '', 적용주일: W[6], 처리자: '관리자' });

  // 정해 둔 출석 모양 (W1~W8). 8주보다 길면 마지막 값이 이어진다. ''은 기록 없음.
  var P = '출석', A = '결석', N = '';
  var patterns = {};
  patterns[cases.streak] = [P, P, P, A, N, A, A, A];
  patterns[cases.promoteYes] = [P, P, P, A, A, A, A, A];
  patterns[cases.promoteNo] = [A, P, A, A, A, P, P, A];
  var skipLast = {};
  rowsOf[cases.partialClass].slice(0, 2).forEach(function (row) { skipLast[students[row].학생ID] = true; });

  var eventsById = groupBy_(history, function (e) { return e.학생ID; });
  var attendance = [];
  var addRecord = function (s, date, status, reason) {
    var m = membershipAt(s, eventsById[s.학생ID] || [], date);
    attendance.push({ 날짜: date, 학생ID: s.학생ID, 이름: s.이름, 반: m.반, 구분: s.구분, 상태: status, 사유: reason, 저장시각: date + ' 12:30' });
  };
  W.forEach(function (date, wi) {
    students.forEach(function (s) {
      var pattern = patterns[s.학생ID];
      if (pattern) {
        var status = pattern[Math.min(wi, pattern.length - 1)];
        if (status) addRecord(s, date, status, '');
        return;
      }
      // 장기결석: W2부터 끝까지 계속 결석 (집계 제외 주 포함)
      if (s.학생ID === cases.longAbsent) {
        addRecord(s, date, wi < 2 ? P : A, wi < 2 ? '' : '연락 안 됨');
        return;
      }
      if (s.학생ID === cases.removed && wi >= 6) return;
      if (wi === last && (s.반 === cases.emptyClass || skipLast[s.학생ID])) return;
      var present = rand() < (s.구분 === TEACHER_KIND ? 0.9 : 0.85);
      var reason = present ? '' : pick(TEST_REASONS);
      if (s.학생ID === cases.specialReason.학생ID && date === cases.specialReason.날짜) {
        present = false;
        reason = TEST_SPECIAL_REASON;
      }
      addRecord(s, date, present ? P : A, reason);
    });
  });

  return {
    settings: { 학년도: W[0].slice(0, 4), 시작주일: W[0] },
    classes: built.classes,
    students: students,
    history: history,
    attendance: attendance,
    excluded: [{ 날짜: W[5], 사유: '테스트 수련회' }],
    cases: cases,
  };
}
