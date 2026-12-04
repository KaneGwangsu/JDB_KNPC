// 대시보드 데이터 만들기. 시트를 건드리지 않는 순수 함수만 둔다.
// 컴퓨터에서 Node.js로 테스트한다 (tests/stats-*.test.js). 숫자 계산은 화면 쪽 DashCalc.html이 한다.

// 같은 반에 이름이 같은 사람이 있으면 학년(학년까지 같으면 학생ID)을 붙인 이름. 출석 화면과 같은 규칙.
function displayNameMap(students) {
  var map = {};
  var byClass = groupBy_(students, function (s) { return s.반; });
  Object.keys(byClass).forEach(function (k) {
    addDisplayNames(byClass[k]).forEach(function (m) { map[m.학생ID] = m.표시이름; });
  });
  return map;
}

// ── 대시보드 데이터 (reference 모양) ──────────────────
// 사람 한 명이 한 줄이고 주일 날짜 칸에 출석 1, 결석 0을 둔다. 기록이 없으면 칸이 없다(미입력).
// 화면(DashCalc.html)이 이것만으로 모든 숫자를 계산한다. 결석 사유는 절대 넣지 않는다.

function gradeNumber_(text) {
  var at = GRADES.indexOf(text);
  return at >= 0 ? at + 1 : null;
}

// 주마다 membershipAt으로 그날 소속을 구해, 바뀌는 주만 남긴다. 소속이 없으면 cls ''.
function movesOf_(student, events, weeks) {
  var moves = [];
  var prev = null;
  weeks.forEach(function (week) {
    var m = membershipAt(student, events, week);
    var cur = { cls: m ? m.반 : '' };
    if (!prev || prev.cls !== cur.cls) moves.push({ from: week, cls: cur.cls });
    prev = cur;
  });
  return moves;
}

function buildDashboardData(p) {
  var start = p.settings.시작주일;
  var weeks = isSundayKey(start) && start <= p.endSunday ? sundaysBetween(start, p.endSunday) : [];
  var inWeeks = {};
  weeks.forEach(function (w) { inWeeks[w] = true; });
  var classes = p.classes.slice()
    .sort(function (a, b) { return (Number(a.순서) || 0) - (Number(b.순서) || 0); })
    .map(function (c, i) {
      return { key: c.반, grade: gradeNumber_(c.학년), name: c.반이름, teacher: c.담당교사, kind: c.구분, order: i + 1 };
    });
  var classGrade = {};
  classes.forEach(function (c) { classGrade[c.key] = c.grade; });
  var eventsById = groupBy_(p.history, function (e) { return e.학생ID; });
  var recordsById = groupBy_(p.attendance, function (a) { return a.학생ID; });
  var names = displayNameMap(p.students);
  var roster = p.students.map(function (s) {
    var row = {
      id: s.학생ID, name: s.이름, display: names[s.학생ID] || s.이름, role: s.구분,
      grade: s.구분 === TEACHER_KIND ? (classGrade[s.반] === undefined ? null : classGrade[s.반]) : gradeNumber_(s.학년),
      cls: s.반, removed: s.뺀주일 || '',
    };
    var clsAt = {};
    var moved = false;
    var exceptions = [];
    (recordsById[s.학생ID] || []).forEach(function (a) {
      if (!inWeeks[a.날짜] || (a.상태 !== '출석' && a.상태 !== '결석')) return;
      row[a.날짜] = a.상태 === '출석' ? 1 : 0;
      if (a.예외 === '예외') exceptions.push(a.날짜);
      if (a.반 !== s.반) { clsAt[a.날짜] = a.반; moved = true; }
    });
    if (moved) row.clsAt = clsAt;
    if (exceptions.length) row.exceptions = exceptions.sort(compareText_);
    row.moves = movesOf_(s, eventsById[s.학생ID] || [], weeks);
    return row;
  });
  return {
    학년도: p.settings.학년도,
    시작주일: start,
    최근주일: p.endSunday,
    기준시각: p.stamp,
    기준: { 장기결석: p.settings.장기결석기준, 등반: p.settings.등반기준 },
    weeks: weeks,
    excluded: p.excluded.map(function (e) { return { week: e.날짜, reason: e.사유 }; }),
    classes: classes,
    roster: roster,
  };
}

// 출석 체크 화면의 "우리 반 출석 기록": 대시보드 데이터에서 dateKey 주일에 classKey 반이던 학생 줄만.
// 주는 dateKey까지만 남긴다(그 뒤 기록은 세지 않게). 결석 사유는 대시보드 데이터에 없으므로 여기에도 없다.
function classHistoryOf(data, classKey, dateKey) {
  var memberOf = function (row) {
    var found = null;
    (row.moves || []).forEach(function (m) { if (m.from <= dateKey) found = m; });
    return found ? found.cls : '';
  };
  return {
    시작주일: data.시작주일,
    weeks: data.weeks.filter(function (w) { return w <= dateKey; }),
    excluded: data.excluded,
    roster: data.roster.filter(function (r) { return r.role === '학생' && memberOf(r) === classKey; }),
  };
}

// 사유가 있는 결석과 예외인정 줄을 한 줄씩 (reference absence_reasons 모양 + person, exception). 관리자 열쇠를 확인한 뒤에만 쓴다.
function buildAbsenceReasons(students, attendance, startSunday) {
  var names = {};
  students.forEach(function (s) { names[s.학생ID] = s.이름; });
  return attendance
    .filter(function (a) { return a.날짜 >= startSunday && (a.예외 === '예외' || (a.상태 === '결석' && a.사유)); })
    .sort(function (a, b) { return compareText_(a.날짜, b.날짜) || compareText_(a.학생ID, b.학생ID); })
    .map(function (a) {
      return { id: a.학생ID + '_' + a.날짜, person: a.학생ID, name: names[a.학생ID] || a.이름, week: a.날짜, reason: a.사유 || '', exception: a.예외 === '예외' };
    });
}
