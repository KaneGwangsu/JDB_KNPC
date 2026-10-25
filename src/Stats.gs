// 대시보드 계산. 시트를 건드리지 않는 순수 함수만 둔다 (설계 문서 5.4~5.8).
// 컴퓨터에서 Node.js로 테스트한다 (tests/stats-*.test.js).

var NEWCOMER_CLASS = '새친구반';
var PERIOD_ERROR = '기간을 다시 골라 주세요';

// ── 기간 ─────────────────────────────────────────────

function firstOfMonth_(key, monthsBack) {
  var date = new Date(Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1 - monthsBack, 1));
  return utcToKey_(date);
}

function laterKey_(a, b) { return a > b ? a : b; }
function earlierKey_(a, b) { return a < b ? a : b; }

// 이번 달 / 최근 3개월 / 올해(학년도) / 직접 선택. 학년도 밖은 잘라 낸다.
function periodRange(key, endSunday, startSunday, from, to) {
  if (key === 'month') return { from: laterKey_(firstOfMonth_(endSunday, 0), startSunday), to: endSunday };
  if (key === 'quarter') return { from: laterKey_(firstOfMonth_(endSunday, 2), startSunday), to: endSunday };
  if (key === 'custom') {
    if (!parseDateKey_(from) || !parseDateKey_(to)) throw new Error(PERIOD_ERROR);
    var range = { from: laterKey_(from, startSunday), to: earlierKey_(to, endSunday) };
    if (range.from > range.to) throw new Error(PERIOD_ERROR);
    return range;
  }
  return { from: startSunday, to: endSunday };
}

function monthsBetween(fromKey, toKey) {
  var y = Number(fromKey.slice(0, 4));
  var m = Number(fromKey.slice(5, 7));
  var endY = Number(toKey.slice(0, 4));
  var endM = Number(toKey.slice(5, 7));
  var months = [];
  while (y < endY || (y === endY && m <= endM)) {
    months.push(y + '-' + pad2_(m));
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return months;
}

function excludedMap(rows) {
  var map = {};
  rows.forEach(function (r) { map[r.날짜] = r.사유; });
  return map;
}

function isExcluded_(excluded, dateKey) {
  return Object.prototype.hasOwnProperty.call(excluded, dateKey);
}

// ── 개인 출석률 ──────────────────────────────────────
// 출석일 ÷ (출석일 + 결석일). 집계 제외 주와 기간 밖 기록은 뺀다. 기록이 없으면 rate는 null.

function rateOf(records, excluded, from, to) {
  var counts = { 출석: 0, 결석: 0 };
  records.forEach(function (r) {
    if (isExcluded_(excluded, r.날짜)) return;
    if ((from && r.날짜 < from) || (to && r.날짜 > to)) return;
    if (r.상태 === '출석' || r.상태 === '결석') counts[r.상태] += 1;
  });
  var total = counts.출석 + counts.결석;
  return { 출석: counts.출석, 결석: counts.결석, rate: total ? Math.round(counts.출석 * 100 / total) : null };
}

function rateTable(p) {
  var recordsById = groupBy_(p.attendance, function (a) { return a.학생ID; });
  return p.people.map(function (s) {
    var records = recordsById[s.학생ID] || [];
    var byMonth = groupBy_(records, function (r) { return r.날짜.slice(0, 7); });
    return {
      학생ID: s.학생ID, 이름: s.이름, 학년: s.학년, 반: s.반, 상태: s.상태,
      연간: rateOf(records, p.excluded, p.yearFrom, p.yearTo).rate,
      월별: p.months.map(function (m) { return rateOf(byMonth[m] || [], p.excluded).rate; }),
    };
  });
}

// 같은 반에 이름이 같은 사람이 있으면 학년(학년까지 같으면 학생ID)을 붙인 이름. 출석 화면과 같은 규칙.
function displayNameMap(students) {
  var map = {};
  var byClass = groupBy_(students, function (s) { return s.반; });
  Object.keys(byClass).forEach(function (k) {
    addDisplayNames(byClass[k]).forEach(function (m) { map[m.학생ID] = m.표시이름; });
  });
  return map;
}

// ── 알림 ─────────────────────────────────────────────

// 최근 주부터 거꾸로 센다. 집계 제외 주와 기록 없는 주는 건너뛰고, 출석을 만나면 멈춘다.
function streakOf(records, excluded, startSunday, endSunday) {
  var byDate = {};
  records.forEach(function (r) { byDate[r.날짜] = r; });
  var sundays = sundaysBetween(startSunday, endSunday);
  var count = 0;
  for (var i = sundays.length - 1; i >= 0; i--) {
    var rec = byDate[sundays[i]];
    if (isExcluded_(excluded, sundays[i]) || !rec) continue;
    if (rec.상태 === '출석') return { 연속: count, 마지막출석: sundays[i] };
    if (rec.상태 === '결석') count += 1;
  }
  return { 연속: count, 마지막출석: '' };
}

// 지금 재적인 학생 중 연속 결석이 기준 이상인 사람. 많은 순 → 반 → 이름.
function streakAlerts(p) {
  var recordsById = groupBy_(p.attendance, function (a) { return a.학생ID; });
  return p.students
    .filter(function (s) { return s.구분 === '학생' && s.상태 === '재적'; })
    .map(function (s) {
      var streak = streakOf(recordsById[s.학생ID] || [], p.excluded, p.startSunday, p.endSunday);
      return { 학생ID: s.학생ID, 이름: s.이름, 반: s.반, 연속: streak.연속, 마지막출석: streak.마지막출석 };
    })
    .filter(function (a) { return a.연속 >= p.threshold; })
    .sort(function (a, b) { return (b.연속 - a.연속) || compareText_(a.반, b.반) || compareText_(a.이름, b.이름); });
}

// 지금 새친구반인 학생 중, 새친구반으로 출석한 횟수(집계 제외 주 뺌)가 기준 이상인 사람.
function promotionCandidates(p) {
  var counts = {};
  p.attendance.forEach(function (a) {
    if (a.반 === NEWCOMER_CLASS && a.상태 === '출석' && !isExcluded_(p.excluded, a.날짜)) {
      counts[a.학생ID] = (counts[a.학생ID] || 0) + 1;
    }
  });
  return p.students
    .filter(function (s) { return s.반 === NEWCOMER_CLASS && ACTIVE_STATUSES.indexOf(s.상태) >= 0; })
    .map(function (s) { return { 학생ID: s.학생ID, 이름: s.이름, 학년: s.학년, 출석: counts[s.학생ID] || 0 }; })
    .filter(function (c) { return c.출석 >= p.threshold; })
    .sort(function (a, b) { return (b.출석 - a.출석) || compareText_(a.이름, b.이름); });
}

// ── 출석 인원 ────────────────────────────────────────

// 주마다 반마다 출석·결석·미입력 인원. 반은 기록에 저장된 그날 소속 반으로 센다.
// 명단 인원은 1단계 rosterAt과 같은 규칙(그날 소속 재적·장기결석 + 그날 그 반 기록이 있는 사람)이고,
// 학생마다 주마다 membershipAt을 한 번만 계산해 190명 × 52주에서도 느려지지 않게 한다.
function weeklyCounts(p) {
  var eventsById = groupBy_(p.history, function (e) { return e.학생ID; });
  var recordsByDate = groupBy_(p.attendance, function (a) { return a.날짜; });
  return p.sundays.map(function (date) {
    var cells = {};
    p.classKeys.forEach(function (k) { cells[k] = { 출석: 0, 결석: 0, roster: 0 }; });
    var inRoster = {};
    p.students.forEach(function (s) {
      var m = membershipAt(s, eventsById[s.학생ID] || [], date);
      if (!m || !cells[m.반] || ACTIVE_STATUSES.indexOf(m.상태) < 0) return;
      cells[m.반].roster += 1;
      inRoster[s.학생ID + '|' + m.반] = true;
    });
    (recordsByDate[date] || []).forEach(function (a) {
      var cell = cells[a.반];
      if (!cell) return;
      if (!inRoster[a.학생ID + '|' + a.반]) {
        cell.roster += 1;
        inRoster[a.학생ID + '|' + a.반] = true;
      }
      if (a.상태 === '출석' || a.상태 === '결석') cell[a.상태] += 1;
    });
    var total = { 출석: 0, 결석: 0, 미입력: 0 };
    var classes = p.classKeys.map(function (k) {
      var c = cells[k];
      var row = { 반: k, 출석: c.출석, 결석: c.결석, 미입력: Math.max(0, c.roster - c.출석 - c.결석) };
      total.출석 += row.출석;
      total.결석 += row.결석;
      total.미입력 += row.미입력;
      return row;
    });
    return { 날짜: date, excluded: isExcluded_(p.excluded, date) ? p.excluded[date] : null, total: total, classes: classes };
  });
}

// 그 달 집계 제외가 아닌 주일들의 출석 인원 평균 (소수 첫째 자리).
function monthlyAverages(weekly) {
  var byMonth = groupBy_(weekly.filter(function (w) { return w.excluded === null; }), function (w) { return w.날짜.slice(0, 7); });
  return Object.keys(byMonth).sort().map(function (month) {
    var weeks = byMonth[month];
    var sum = weeks.reduce(function (n, w) { return n + w.total.출석; }, 0);
    return { 월: month, 평균: Math.round(sum / weeks.length * 10) / 10, 주일수: weeks.length };
  });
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
    var cur = m ? { cls: m.반, status: m.상태 } : { cls: '', status: '' };
    if (!prev || prev.cls !== cur.cls || prev.status !== cur.status) moves.push({ from: week, cls: cur.cls, status: cur.status });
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
      cls: s.반, status: s.상태,
    };
    var clsAt = {};
    var moved = false;
    (recordsById[s.학생ID] || []).forEach(function (a) {
      if (!inWeeks[a.날짜] || (a.상태 !== '출석' && a.상태 !== '결석')) return;
      row[a.날짜] = a.상태 === '출석' ? 1 : 0;
      if (a.반 !== s.반) { clsAt[a.날짜] = a.반; moved = true; }
    });
    if (moved) row.clsAt = clsAt;
    row.moves = movesOf_(s, eventsById[s.학생ID] || [], weeks);
    return row;
  });
  return {
    학년도: p.settings.학년도,
    시작주일: start,
    최근주일: p.endSunday,
    기준시각: p.stamp,
    기준: { 연속결석: p.settings.연속결석기준, 등반: p.settings.등반기준 },
    weeks: weeks,
    excluded: p.excluded.map(function (e) { return { week: e.날짜, reason: e.사유 }; }),
    classes: classes,
    roster: roster,
  };
}

// 사유가 있는 결석만 한 줄씩 (reference absence_reasons 모양 + person). 관리자 열쇠를 확인한 뒤에만 쓴다.
function buildAbsenceReasons(students, attendance, startSunday) {
  var names = {};
  students.forEach(function (s) { names[s.학생ID] = s.이름; });
  return attendance
    .filter(function (a) { return a.상태 === '결석' && a.사유 && a.날짜 >= startSunday; })
    .sort(function (a, b) { return compareText_(a.날짜, b.날짜) || compareText_(a.학생ID, b.학생ID); })
    .map(function (a) {
      return { id: a.학생ID + '_' + a.날짜, person: a.학생ID, name: names[a.학생ID] || a.이름, week: a.날짜, reason: a.사유 };
    });
}
