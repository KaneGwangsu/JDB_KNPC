// 자동으로 합친 파일입니다. 고치려면 src/*.gs를 고치고 node dev/build-deploy.js를 다시 실행하세요.

// ═══ Rules.gs ═══
// 계산 규칙 모음. 시트를 건드리지 않는 순수 함수만 둔다.
// 컴퓨터에서 Node.js로 테스트한다 (tests/ 폴더).

// ── 날짜 ─────────────────────────────────────────────
// 날짜는 'yyyy-MM-dd' 글자로 주고받는다. 계산은 UTC로 해서 시간대 영향을 받지 않게 한다.

function isDateValue_(value) {
  return Object.prototype.toString.call(value) === '[object Date]';
}

function pad2_(n) {
  return (n < 10 ? '0' : '') + n;
}

function toDateKey(date) {
  return date.getFullYear() + '-' + pad2_(date.getMonth() + 1) + '-' + pad2_(date.getDate());
}

function formatTimestamp(date) {
  return toDateKey(date) + ' ' + pad2_(date.getHours()) + ':' + pad2_(date.getMinutes());
}

// 시트 셀 값을 글자로 바꾼다. 날짜 형식 셀도 글자 날짜와 똑같이 읽힌다.
function normalizeCell(value) {
  if (value === null || value === undefined) return '';
  if (isDateValue_(value)) {
    return value.getHours() === 0 && value.getMinutes() === 0 ? toDateKey(value) : formatTimestamp(value);
  }
  return String(value).trim();
}

function parseDateKey_(key) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(key);
  if (!m) return null;
  var y = Number(m[1]), mo = Number(m[2]), d = Number(m[3]);
  var date = new Date(Date.UTC(y, mo - 1, d));
  if (date.getUTCFullYear() !== y || date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return null;
  return date;
}

function utcToKey_(date) {
  return date.getUTCFullYear() + '-' + pad2_(date.getUTCMonth() + 1) + '-' + pad2_(date.getUTCDate());
}

function addDays_(key, days) {
  var date = parseDateKey_(key);
  date.setUTCDate(date.getUTCDate() + days);
  return utcToKey_(date);
}

function isSundayKey(key) {
  var date = parseDateKey_(key);
  return !!date && date.getUTCDay() === 0;
}

function addWeeks(key, n) {
  return addDays_(key, 7 * n);
}

// 주일이면 그날, 월~토요일이면 지난 주일
function defaultSunday(todayKey) {
  return addDays_(todayKey, -parseDateKey_(todayKey).getUTCDay());
}

function sundaysBetween(startKey, endKey) {
  var start = parseDateKey_(startKey);
  if (!start || !parseDateKey_(endKey)) return [];
  var first = addDays_(startKey, (7 - start.getUTCDay()) % 7);
  var list = [];
  for (var key = first; key <= endKey; key = addWeeks(key, 1)) list.push(key);
  return list;
}

// ── 명단 ─────────────────────────────────────────────

var ROSTER_HEADERS = ['구분', '이름', '학년', '반', '담당교사'];
var GRADES = ['1학년', '2학년', '3학년'];
var KINDS = ['학생', '행정교사'];

// "1반"~"9반"처럼 숫자+반이면 학년별 반이다.
function isGradeClass_(className) {
  return /^\d+반$/.test(className);
}

function classKeyOf(grade, className) {
  return isGradeClass_(className) ? grade + ' ' + className : className;
}

function validateRosterHeader(headers) {
  var have = headers.map(normalizeCell);
  return ROSTER_HEADERS
    .filter(function (h) { return have.indexOf(h) < 0; })
    .map(function (h) { return "열 이름이 달라요: '" + h + "' 열이 없어요"; });
}

function rowErrors_(r, line) {
  var errors = [];
  if (!r.이름) errors.push(line + '번째 줄: 이름이 비어 있어요');
  if (KINDS.indexOf(r.구분) < 0) errors.push(line + "번째 줄: 구분은 '학생' 또는 '행정교사'여야 해요");
  if (r.학년 && GRADES.indexOf(r.학년) < 0) errors.push(line + '번째 줄: 학년은 1학년, 2학년, 3학년 중 하나여야 해요');
  if (!r.반) errors.push(line + '번째 줄: 반이 비어 있어요');
  else if (isGradeClass_(r.반) && !r.학년) errors.push(line + '번째 줄: ' + r.반 + '은 학년이 필요해요');
  return errors;
}

function pad4_(n) {
  return ('000' + n).slice(-4);
}

// 반 순서: 학년별 반(학년, 반 번호 순) → 학년과 상관없는 학생 반 → 행정교사 반 (뒤의 둘은 처음 나온 순)
function compareClasses_(a, b) {
  if (a.rank !== b.rank) return a.rank - b.rank;
  if (a.rank === 0) {
    var g = GRADES.indexOf(a.학년) - GRADES.indexOf(b.학년);
    if (g !== 0) return g;
    return parseInt(a.반이름, 10) - parseInt(b.반이름, 10);
  }
  return a.first - b.first;
}

// 엑셀 명단 줄(구분, 이름, 학년, 반, 담당교사)을 반·학생·변경이력 줄로 바꾼다.
function buildRoster(rows, startSunday, stamp) {
  var errors = [];
  var valid = [];
  rows.forEach(function (raw, i) {
    var r = {};
    ROSTER_HEADERS.forEach(function (h) { r[h] = normalizeCell(raw[h]); });
    if (ROSTER_HEADERS.every(function (h) { return r[h] === ''; })) return;
    var lineErrors = rowErrors_(r, raw._row || i + 2);
    if (lineErrors.length) {
      errors = errors.concat(lineErrors);
      return;
    }
    r.key = classKeyOf(r.학년, r.반);
    valid.push(r);
  });

  var byKey = {};
  var order = [];
  valid.forEach(function (r) {
    var c = byKey[r.key];
    if (!c) {
      c = byKey[r.key] = {
        반: r.key, 학년: isGradeClass_(r.반) ? r.학년 : '', 반이름: r.반,
        teachers: [], hasStudent: false, first: order.length,
      };
      order.push(c);
    }
    if (r.담당교사 && c.teachers.indexOf(r.담당교사) < 0) c.teachers.push(r.담당교사);
    if (r.구분 === '학생') c.hasStudent = true;
  });
  order.forEach(function (c) {
    if (c.teachers.length > 1) errors.push(c.반 + ': 담당교사가 줄마다 달라요 (' + c.teachers.join(', ') + ')');
  });
  if (errors.length) return { errors: errors, classes: [], students: [], history: [] };

  order.forEach(function (c) { c.rank = isGradeClass_(c.반이름) ? 0 : (c.hasStudent ? 1 : 2); });
  var classes = order.slice().sort(compareClasses_).map(function (c, i) {
    return {
      반: c.반, 학년: c.학년, 반이름: c.반이름, 담당교사: c.teachers[0] || '',
      구분: c.hasStudent ? '학생' : '행정교사', 순서: i + 1,
    };
  });

  var counts = { S: 0, T: 0 };
  var students = valid.map(function (r) {
    var prefix = r.구분 === '학생' ? 'S' : 'T';
    counts[prefix] += 1;
    return {
      학생ID: prefix + pad4_(counts[prefix]), 구분: r.구분, 이름: r.이름, 학년: r.학년,
      반: r.key, 상태: '재적', 등록일: startSunday,
    };
  });
  var history = students.map(function (s) {
    return { 처리일시: stamp, 학생ID: s.학생ID, 이름: s.이름, 종류: '등록', 이전: '', 이후: s.반, 적용주일: startSunday };
  });
  return { errors: errors, classes: classes, students: students, history: history };
}

// ── 그날의 소속과 반 명단 ────────────────────────────

var ACTIVE_STATUSES = ['재적', '장기결석'];

// 한글 음절은 코드 순서가 가나다순이라 단순 비교로 정렬한다.
function compareText_(a, b) {
  return a < b ? -1 : (a > b ? 1 : 0);
}

// 학생 탭의 지금 상태에서 출발해, 그날보다 뒤에 효력이 생긴 변경을 최근 것부터 되돌린다.
function membershipAt(student, events, dateKey) {
  var state = { 반: student.반, 상태: student.상태 };
  var later = events
    .filter(function (e) { return e.적용주일 > dateKey; })
    .sort(function (a, b) { return compareText_(b.적용주일, a.적용주일) || compareText_(b.처리일시, a.처리일시); });
  for (var i = 0; i < later.length; i++) {
    var e = later[i];
    if (e.종류 === '등록') return null;
    if (e.종류 === '반이동') state.반 = e.이전;
    if (e.종류 === '상태변경') state.상태 = e.이전;
  }
  var registered = events.some(function (e) { return e.종류 === '등록'; });
  if (!registered && student.등록일 > dateKey) return null;
  return state;
}

function groupBy_(list, keyOf) {
  var groups = {};
  list.forEach(function (item) {
    var key = keyOf(item);
    (groups[key] = groups[key] || []).push(item);
  });
  return groups;
}

// 반 C의 D일 명단 = D일에 C 소속인 재적·장기결석 학생 + D일 기록의 반이 C인 사람
function rosterAt(data, classKey, dateKey) {
  var eventsById = groupBy_(data.history, function (e) { return e.학생ID; });
  var recordById = {};
  data.attendance.forEach(function (a) {
    if (a.날짜 === dateKey && a.반 === classKey) recordById[a.학생ID] = a;
  });
  var members = [];
  var seen = {};
  data.students.forEach(function (s) {
    var m = membershipAt(s, eventsById[s.학생ID] || [], dateKey);
    var rec = recordById[s.학생ID];
    var inClass = !!m && m.반 === classKey && ACTIVE_STATUSES.indexOf(m.상태) >= 0;
    if (!inClass && !rec) return;
    seen[s.학생ID] = true;
    members.push({
      학생ID: s.학생ID, 이름: s.이름, 학년: s.학년, 구분: s.구분,
      장기결석: !!m && m.상태 === '장기결석',
      상태: rec ? rec.상태 : '', 사유: rec ? (rec.사유 || '') : '',
    });
  });
  Object.keys(recordById).forEach(function (id) {
    if (seen[id]) return;
    var rec = recordById[id];
    members.push({ 학생ID: id, 이름: rec.이름, 학년: '', 구분: rec.구분, 장기결석: false, 상태: rec.상태, 사유: rec.사유 || '' });
  });
  return members.sort(function (a, b) {
    return (a.장기결석 - b.장기결석) || compareText_(a.이름, b.이름) || compareText_(a.학생ID, b.학생ID);
  });
}

// 같은 이름이 있으면 학년(학년도 같으면 학생ID)을 붙여 구분한다.
function addDisplayNames(members) {
  var byName = groupBy_(members, function (m) { return m.이름; });
  return members.map(function (m) {
    var same = byName[m.이름];
    var label = m.이름;
    if (same.length > 1) {
      var grades = same.map(function (x) { return x.학년; });
      var distinct = grades.every(function (g, i) { return g && grades.indexOf(g) === i; });
      label = m.이름 + ' (' + (distinct ? m.학년 : m.학생ID) + ')';
    }
    return Object.assign({}, m, { 표시이름: label });
  });
}

// ── 저장 ─────────────────────────────────────────────

var MAX_REASON = 100;
var ATTENDANCE_STATUSES = ['출석', '결석'];

function validateSunday(dateKey, startSunday, todayKey) {
  if (!isSundayKey(dateKey)) return '주일 날짜가 아니에요';
  if (dateKey < startSunday) return '학년도 시작(' + startSunday + ') 전 날짜예요';
  if (dateKey > defaultSunday(todayKey)) return '아직 오지 않은 주일이에요';
  return null;
}

// 화면이 보낸 반 명단 전체의 상태를 기존 기록과 비교해, 바뀐 줄만 새로 쓰기·고치기로 나눈다.
// 미입력으로 보낸 학생은 결석으로 저장한다. 단, 그날 다른 반에 기록이 있는 학생을 미입력으로 보내면
// 이 반 선생님이 손대지 않은 것이므로 그 기록을 그대로 둔다. 잘못된 값이 하나라도 있으면 아무것도 바꾸지 않는다.
function planSave(p) {
  var rosterById = {};
  p.roster.forEach(function (m) { rosterById[m.학생ID] = m; });
  var existingById = {};
  p.existing.forEach(function (a) { existingById[a.학생ID] = a; });

  var errors = [];
  var changes = [];
  p.entries.forEach(function (e) {
    var m = rosterById[e.학생ID];
    if (!m) { errors.push('명단에 없는 학생이 있어요 (' + e.학생ID + ')'); return; }
    var asked = e.상태 || '';
    if (asked !== '' && ATTENDANCE_STATUSES.indexOf(asked) < 0) {
      errors.push('출석 상태 값이 잘못됐어요 (' + e.학생ID + ')');
      return;
    }
    var status = asked || '결석';
    var reason = asked === '결석' ? normalizeCell(e.사유) : '';
    if (reason.length > MAX_REASON) {
      errors.push('사유는 ' + MAX_REASON + '자까지 쓸 수 있어요 (' + m.이름 + ')');
      return;
    }
    changes.push({ member: m, status: status, reason: reason, unmarked: asked === '' });
  });
  if (errors.length) return { errors: errors, inserts: [], updates: [], saved: 0 };

  var plan = { errors: [], inserts: [], updates: [], saved: 0 };
  changes.forEach(function (c) {
    var old = existingById[c.member.학생ID];
    if (old && c.unmarked && old.반 !== p.classKey) return;
    plan.saved += 1;
    if (old) {
      if (old.반 !== p.classKey || old.상태 !== c.status || (old.사유 || '') !== c.reason) {
        plan.updates.push(Object.assign({}, old, { 반: p.classKey, 상태: c.status, 사유: c.reason, 저장시각: p.savedAt }));
      }
      return;
    }
    plan.inserts.push({
      날짜: p.dateKey, 학생ID: c.member.학생ID, 이름: c.member.이름, 반: p.classKey,
      구분: c.member.구분, 상태: c.status, 사유: c.reason, 저장시각: p.savedAt,
    });
  });
  return plan;
}

// ── 시트 구조 ────────────────────────────────────────
// 탭 이름과 열 이름. 시트를 처음 만들 때와 가짜 저장소가 쓴다. 코드는 열 이름으로 값을 찾는다.

var TABLES = {
  학생: ['학생ID', '구분', '이름', '학년', '반', '상태', '등록일'],
  반: ['반', '학년', '반이름', '담당교사', '구분', '순서'],
  출석: ['날짜', '학생ID', '이름', '반', '구분', '상태', '사유', '저장시각'],
  변경이력: ['처리일시', '학생ID', '이름', '종류', '이전', '이후', '적용주일'],
  집계제외주: ['날짜', '사유'],
  설정: ['항목', '값'],
  명단붙여넣기: ROSTER_HEADERS,
};

// ═══ Stats.gs ═══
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

// ═══ TestData.gs ═══
// 테스트 데이터. 고정 시드로 예시 명단과 같은 구성의 가짜 명단과 출석을 만든다.
// 연속 결석, 등반, 반 이동 같은 상황을 일부러 넣어 둔다 (cases).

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
    streak: idAt('2학년 1반', 0),
    promoteYes: idAt('새친구반', 0),
    promoteNo: idAt('새친구반', 2),
    specialReason: { 학생ID: idAt('3학년 1반', 0), 날짜: W[6], 반: '3학년 1반' },
    emptyClass: '3학년 6반',
    partialClass: '3학년 5반',
  };

  // 반 이동 (W4부터 1학년 3반)과 장기결석 (W3부터)
  byId[cases.moved].반 = '1학년 3반';
  history.push({ 처리일시: W[3] + ' 13:00', 학생ID: cases.moved, 이름: byId[cases.moved].이름, 종류: '반이동', 이전: '1학년 2반', 이후: '1학년 3반', 적용주일: W[3] });
  byId[cases.longAbsent].상태 = '장기결석';
  history.push({ 처리일시: W[2] + ' 13:00', 학생ID: cases.longAbsent, 이름: byId[cases.longAbsent].이름, 종류: '상태변경', 이전: '재적', 이후: '장기결석', 적용주일: W[2] });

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
      if (s.학생ID === cases.longAbsent) {
        if (wi < 2) addRecord(s, date, P, '');
        else if (wi < 4) addRecord(s, date, A, '연락 안 됨');
        return;
      }
      if (wi === last && (s.반 === cases.emptyClass || skipLast[s.학생ID])) return;
      var present = rand() < 0.85;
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

// ═══ Data.gs ═══
// 시트 읽기·쓰기. 다른 파일은 여기 있는 함수만 쓴다.
// 실제로는 구글 시트를 쓰고, 테스트와 화면 미리보기에서는 가짜 저장소(dev/fake-data.js)를 끼운다.
// 함수 이름 끝의 _는 웹 화면(google.script.run)에서 부를 수 없게 막는 표시다. 지우지 말 것.

var DB_BACKEND = null;
var LOCK_BUSY_MESSAGE = '다른 선생님이 저장 중이에요. 잠시 후 다시 눌러 주세요.';
var SETTING_ORDER = ['학년도', '시작주일', '연속결석기준', '등반기준'];

function backend_() {
  if (!DB_BACKEND) DB_BACKEND = createSheetBackend_();
  return DB_BACKEND;
}

function readTable_(name) { return backend_().readTable(name); }
function readHeader_(name) { return backend_().readHeader(name); }
function appendRows_(name, records) { return backend_().appendRows(name, records); }
function updateRows_(name, records) { return backend_().updateRows(name, records); }
function deleteRows_(name, rowNumbers) { return backend_().deleteRows(name, rowNumbers); }
function replaceRows_(name, records) { return backend_().replaceRows(name, records); }
function withLock_(fn) { return backend_().withLock(fn); }
function todayKey_() { return backend_().todayKey(); }
function nowStamp_() { return backend_().nowStamp(); }
function getSecret_(name) { return backend_().getSecret(name); }
function cacheGet_(key) { return backend_().cacheGet(key); }
function cachePut_(key, value, seconds) { return backend_().cachePut(key, value, seconds); }
function cacheRemove_(key) { return backend_().cacheRemove(key); }
function newToken_() { return backend_().newToken(); }

function readSettings_() {
  var values = {};
  readTable_('설정').forEach(function (r) { values[r.항목] = r.값; });
  return {
    학년도: values.학년도 || '',
    시작주일: values.시작주일 || '',
    연속결석기준: Number(values.연속결석기준) || 3,
    등반기준: Number(values.등반기준) || 3,
  };
}

function writeSettings_(values) {
  var rows = readTable_('설정').map(function (r) { return { 항목: r.항목, 값: r.값 }; });
  Object.keys(values).forEach(function (key) {
    var row = rows.find(function (r) { return r.항목 === key; });
    if (row) row.값 = String(values[key]);
    else rows.push({ 항목: key, 값: String(values[key]) });
  });
  var rank = function (row, i) {
    var at = SETTING_ORDER.indexOf(row.항목);
    return (at < 0 ? SETTING_ORDER.length : at) * 1000 + i;
  };
  var ranked = rows.map(function (row, i) { return { row: row, rank: rank(row, i) }; });
  ranked.sort(function (a, b) { return a.rank - b.rank; });
  replaceRows_('설정', ranked.map(function (x) { return x.row; }));
}

// 구글 시트 저장소. 값은 모두 글자로 쓰고, 셀 서식도 글자(@)로 맞춰 날짜 자동 변환을 막는다.
// =로 시작하는 값은 앞에 '를 붙여 수식으로 실행되지 않게 한다 (시트에는 '가 보이지 않음).
function createSheetBackend_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();

  function sheetOf(name) {
    var sheet = ss.getSheetByName(name);
    if (!sheet) throw new Error("'" + name + "' 탭이 없어요. 시트 메뉴에서 \"출석부 → 시트 처음 만들기\"를 눌러 주세요.");
    return sheet;
  }
  function headerOf(sheet) {
    var lastCol = sheet.getLastColumn();
    if (lastCol === 0) return [];
    return sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(normalizeCell);
  }
  function toRow(headers, record) {
    return headers.map(function (h) {
      var v = record[h];
      var text = v === undefined || v === null ? '' : String(v);
      return text.charAt(0) === '=' ? "'" + text : text;
    });
  }
  function readTable(name) {
    var values = sheetOf(name).getDataRange().getValues();
    if (values.length < 2) return [];
    var headers = values[0].map(normalizeCell);
    var out = [];
    for (var i = 1; i < values.length; i++) {
      var rec = { _row: i + 1 };
      var empty = true;
      headers.forEach(function (h, c) {
        if (!h) return;
        var v = normalizeCell(values[i][c]);
        if (v !== '') empty = false;
        rec[h] = v;
      });
      if (!empty) out.push(rec);
    }
    return out;
  }
  function appendRows(name, records) {
    if (!records.length) return;
    var sheet = sheetOf(name);
    var headers = headerOf(sheet);
    sheet.getRange(sheet.getLastRow() + 1, 1, records.length, headers.length)
      .setNumberFormat('@')
      .setValues(records.map(function (r) { return toRow(headers, r); }));
  }
  function updateRows(name, records) {
    var sheet = sheetOf(name);
    var headers = headerOf(sheet);
    records.forEach(function (r) {
      sheet.getRange(r._row, 1, 1, headers.length).setNumberFormat('@').setValues([toRow(headers, r)]);
    });
  }
  function deleteRows(name, rowNumbers) {
    var sheet = sheetOf(name);
    rowNumbers.slice().sort(function (a, b) { return b - a; }).forEach(function (n) { sheet.deleteRow(n); });
  }
  function replaceRows(name, records) {
    var sheet = sheetOf(name);
    var lastRow = sheet.getLastRow();
    if (lastRow > 1) sheet.getRange(2, 1, lastRow - 1, sheet.getMaxColumns()).clearContent();
    appendRows(name, records);
  }
  function withLock(fn) {
    var lock = LockService.getScriptLock();
    if (!lock.tryLock(20000)) throw new Error(LOCK_BUSY_MESSAGE);
    try {
      return fn();
    } finally {
      // 시트 쓰기는 모아 두었다가 나중에 반영되므로, 다음 저장이 읽기 전에 모두 내보낸다.
      SpreadsheetApp.flush();
      lock.releaseLock();
    }
  }

  return {
    readTable: readTable,
    readHeader: function (name) { return headerOf(sheetOf(name)); },
    appendRows: appendRows,
    updateRows: updateRows,
    deleteRows: deleteRows,
    replaceRows: replaceRows,
    withLock: withLock,
    todayKey: function () { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd'); },
    nowStamp: function () { return Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy-MM-dd HH:mm'); },
    getSecret: function (name) { return PropertiesService.getScriptProperties().getProperty(name); },
    cacheGet: function (key) { return CacheService.getScriptCache().get(key); },
    cachePut: function (key, value, seconds) { CacheService.getScriptCache().put(key, value, seconds); },
    cacheRemove: function (key) { CacheService.getScriptCache().remove(key); },
    newToken: function () { return Utilities.getUuid(); },
  };
}

// ═══ Auth.gs ═══
// 관리자 로그인. 비밀번호는 스크립트 속성 ADMIN_PASSWORD에 둔다 (시트에는 두지 않음).
// 맞으면 6시간 쓰는 임시 열쇠를 준다. 로그인이 없는 앱이라 누가 틀렸는지 알 수 없어서, 잠금은 전체에 건다.

var TOKEN_SECONDS = 21600;
var LOCK_SECONDS = 600;
var MAX_FAILURES = 5;
var LOCKED_MESSAGE = '비밀번호를 5번 틀려서 10분 동안 막혔어요. 잠시 후 다시 해 주세요.';

function adminLogin(password) {
  var secret = normalizeCell(getSecret_('ADMIN_PASSWORD'));
  if (!secret) throw new Error('관리자 비밀번호가 아직 설정되지 않았어요. 배포 안내 문서를 봐 주세요.');
  var given = normalizeCell(password);
  if (!given) throw new Error('비밀번호를 넣어 주세요.');
  // 잠금 확인과 틀린 횟수 세기를 한 번에 하나씩 해서, 동시에 여러 번 보내도 5번 제한을 넘지 못하게 한다.
  return withLock_(function () {
    if (cacheGet_('login-lock')) throw new Error(LOCKED_MESSAGE);
    if (given !== secret) {
      var failures = Number(cacheGet_('login-fail') || 0) + 1;
      if (failures >= MAX_FAILURES) {
        cacheRemove_('login-fail');
        cachePut_('login-lock', '1', LOCK_SECONDS);
        throw new Error(LOCKED_MESSAGE);
      }
      cachePut_('login-fail', String(failures), LOCK_SECONDS);
      throw new Error('비밀번호가 맞지 않아요.');
    }
    cacheRemove_('login-fail');
    var token = newToken_();
    cachePut_('token:' + token, '1', TOKEN_SECONDS);
    return { token: token };
  });
}

function isAdminToken_(token) {
  if (!token) return false;
  return !!cacheGet_('token:' + token);
}

// ═══ Api.gs ═══
// 화면이 google.script.run으로 부르는 서버 함수.
// 돌려주는 값에는 글자·숫자·불리언·배열·객체만 담는다 (Date 금지).

function sortedClasses_() {
  return readTable_('반')
    .map(function (c) { return { c: c, order: Number(c.순서) || 0 }; })
    .sort(function (a, b) { return a.order - b.order; })
    .map(function (x) {
      return { 반: x.c.반, 학년: x.c.학년, 반이름: x.c.반이름, 담당교사: x.c.담당교사, 구분: x.c.구분 };
    });
}

function excludedWeeks_() {
  return readTable_('집계제외주').map(function (r) { return { 날짜: r.날짜, 사유: r.사유 }; });
}

function findClass_(classKey) {
  var found = sortedClasses_().find(function (c) { return c.반 === classKey; });
  if (!found) throw new Error('없는 반이에요. 반을 다시 골라 주세요.');
  return found;
}

function checkSunday_(dateKey) {
  var problem = validateSunday(dateKey, readSettings_().시작주일, todayKey_());
  if (problem) throw new Error(problem);
}

function rosterData_() {
  return { students: readTable_('학생'), history: readTable_('변경이력'), attendance: readTable_('출석') };
}

function getAppInfo() {
  var settings = readSettings_();
  var sunday = defaultSunday(todayKey_());
  return {
    학년도: settings.학년도,
    시작주일: settings.시작주일,
    defaultSunday: sunday,
    sundays: sundaysBetween(settings.시작주일, sunday),
    classes: sortedClasses_(),
    excluded: excludedWeeks_(),
  };
}

function getClassSheet(classKey, dateKey) {
  var cls = findClass_(classKey);
  checkSunday_(dateKey);
  var excluded = excludedWeeks_().find(function (e) { return e.날짜 === dateKey; });
  return {
    반: cls.반,
    담당교사: cls.담당교사,
    날짜: dateKey,
    excluded: excluded ? excluded.사유 : null,
    members: addDisplayNames(rosterAt(rosterData_(), classKey, dateKey)),
  };
}

// 잠금 안에서 표를 새로 읽어, 두 휴대폰이 같은 반을 저장해도 한 학생의 한 주일은 한 줄로 남게 한다.
function saveClassSheet(classKey, dateKey, entries) {
  return withLock_(function () {
    findClass_(classKey);
    checkSunday_(dateKey);
    var data = rosterData_();
    var savedAt = nowStamp_();
    var plan = planSave({
      dateKey: dateKey,
      classKey: classKey,
      roster: rosterAt(data, classKey, dateKey),
      existing: data.attendance.filter(function (a) { return a.날짜 === dateKey; }),
      entries: entries || [],
      savedAt: savedAt,
    });
    if (plan.errors.length) throw new Error(plan.errors.join('\n'));
    if (plan.updates.length) updateRows_('출석', plan.updates);
    if (plan.inserts.length) appendRows_('출석', plan.inserts);
    return { saved: plan.saved, savedAt: savedAt };
  });
}

// ── 대시보드 ─────────────────────────────────────────
// 계산은 Stats.gs에서 하고 결과만 보낸다. 결석 사유는 getDashboard에 절대 넣지 않는다.

var ZERO_COUNTS = { 출석: 0, 결석: 0, 미입력: 0 };

// 반 필터: ''는 그 구분의 모든 반, 학년 이름은 그 학년 학년별 반, 그 밖에는 그 반 하나.
function chosenClasses_(classes, kind, value) {
  var mine = classes.filter(function (c) { return c.구분 === kind; });
  if (!value) return mine;
  if (GRADES.indexOf(value) >= 0) return mine.filter(function (c) { return c.학년 === value; });
  var one = mine.filter(function (c) { return c.반 === value; });
  if (!one.length) throw new Error('없는 반이에요. 반을 다시 골라 주세요.');
  return one;
}

function classOptions_(classes, kind) {
  var mine = classes.filter(function (c) { return c.구분 === kind; });
  var options = [{ value: '', label: '전체' }];
  GRADES.forEach(function (g) {
    if (mine.some(function (c) { return c.학년 === g; })) options.push({ value: g, label: g + ' 전체' });
  });
  mine.forEach(function (c) { options.push({ value: c.반, label: c.반 }); });
  return options;
}

function sumCounts_(rows) {
  return rows.reduce(function (t, c) {
    return { 출석: t.출석 + c.출석, 결석: t.결석 + c.결석, 미입력: t.미입력 + c.미입력 };
  }, ZERO_COUNTS);
}

function getDashboard(filter) {
  filter = filter || {};
  var kind = filter.kind === '행정교사' ? '행정교사' : '학생';
  var settings = readSettings_();
  var start = settings.시작주일;
  var endSunday = defaultSunday(todayKey_());
  var classes = sortedClasses_();
  var chosen = chosenClasses_(classes, kind, filter.classKey || '');
  var base = {
    students: readTable_('학생'),
    history: readTable_('변경이력'),
    attendance: readTable_('출석'),
    excluded: excludedMap(excludedWeeks_()),
  };
  var ready = isSundayKey(start) && start <= endSunday;
  var range = ready ? periodRange(filter.period, endSunday, start, filter.from, filter.to) : { from: start, to: endSunday };

  var weekly = weeklyCounts(Object.assign({
    sundays: ready ? sundaysBetween(range.from, range.to) : [],
    classKeys: chosen.map(function (c) { return c.반; }),
  }, base));

  var classOrder = {};
  classes.forEach(function (c, i) { classOrder[c.반] = i; });
  var chosenSet = {};
  chosen.forEach(function (c) { chosenSet[c.반] = true; });
  var people = ready ? base.students
    .filter(function (s) {
      return s.구분 === kind && chosenSet[s.반] && (filter.includeInactive || ACTIVE_STATUSES.indexOf(s.상태) >= 0);
    })
    .sort(function (a, b) {
      return (classOrder[a.반] - classOrder[b.반]) || compareText_(a.이름, b.이름) || compareText_(a.학생ID, b.학생ID);
    }) : [];
  var months = ready ? monthsBetween(range.from, range.to).reverse() : [];

  // 요약의 학생 인원과 알림은 고른 반만 본다 (반 필터가 요약에서도 통하게). 행정팀 인원은 늘 전체.
  var kindOf = {};
  classes.forEach(function (c) { kindOf[c.반] = c.구분; });
  var counted = function (c) { return kindOf[c.반] === '행정교사' || kind !== '학생' || chosenSet[c.반]; };
  var thisWeek = ready ? weeklyCounts(Object.assign({ sundays: [endSunday], classKeys: Object.keys(kindOf) }, base))[0] : null;
  var weekOf = function (k) {
    return thisWeek ? sumCounts_(thisWeek.classes.filter(function (c) { return kindOf[c.반] === k && counted(c); })) : ZERO_COUNTS;
  };

  var names = displayNameMap(base.students);
  var withName = function (row) { return Object.assign(row, { 표시이름: names[row.학생ID] || row.이름 }); };
  var alertsOn = ready && kind === '학생';
  var alertBase = Object.assign({}, base, { students: base.students.filter(function (s) { return chosenSet[s.반]; }) });
  return {
    학년도: settings.학년도,
    시작주일: start,
    defaultSunday: endSunday,
    range: range,
    classOptions: classOptions_(classes, kind),
    summary: {
      날짜: endSunday,
      excluded: thisWeek ? thisWeek.excluded : null,
      학생: weekOf('학생'),
      행정팀: weekOf('행정교사'),
    },
    alerts: {
      streak: alertsOn ? streakAlerts(Object.assign({ startSunday: start, endSunday: endSunday, threshold: settings.연속결석기준 }, alertBase)).map(withName) : [],
      promote: alertsOn ? promotionCandidates(Object.assign({ threshold: settings.등반기준 }, alertBase)).map(withName) : [],
    },
    weekly: weekly,
    monthly: monthlyAverages(weekly),
    rates: {
      months: months,
      rows: rateTable({ people: people, attendance: base.attendance, excluded: base.excluded, months: months, yearFrom: start, yearTo: endSunday }).map(withName),
    },
    thresholds: { 연속결석: settings.연속결석기준, 등반: settings.등반기준 },
  };
}

// 한 사람의 주별 이력. 결석 사유는 관리자 열쇠가 맞을 때만 넣는다.
function getPersonHistory(studentId, token) {
  var students = readTable_('학생');
  var person = students.find(function (s) { return s.학생ID === studentId; });
  if (!person) throw new Error('없는 학생이에요.');
  var settings = readSettings_();
  var endSunday = defaultSunday(todayKey_());
  var events = readTable_('변경이력').filter(function (e) { return e.학생ID === studentId; });
  var records = readTable_('출석').filter(function (a) { return a.학생ID === studentId; });
  var excluded = excludedMap(excludedWeeks_());
  var showReasons = isAdminToken_(token);
  var byDate = {};
  records.forEach(function (r) { byDate[r.날짜] = r; });

  var weeks = [];
  sundaysBetween(settings.시작주일, endSunday).reverse().forEach(function (date) {
    var rec = byDate[date];
    var m = membershipAt(person, events, date);
    var active = !!m && ACTIVE_STATUSES.indexOf(m.상태) >= 0;
    if (!rec && !active) return;
    var week = { 날짜: date, 상태: rec ? rec.상태 : '미입력', 반: rec ? rec.반 : m.반 };
    if (isExcluded_(excluded, date)) {
      week.상태 = '집계 제외';
      week.제외사유 = excluded[date];
    } else if (showReasons && rec && rec.상태 === '결석' && rec.사유) {
      week.사유 = rec.사유;
    }
    weeks.push(week);
  });

  return {
    학생ID: person.학생ID,
    이름: person.이름,
    표시이름: displayNameMap(students)[person.학생ID],
    학년: person.학년,
    반: person.반,
    상태: person.상태,
    연간: rateOf(records, excluded, settings.시작주일, endSunday).rate,
    reasonsShown: showReasons,
    weeks: weeks,
  };
}

// ═══ Setup.gs ═══
// 시트 준비, 명단 가져오기, 테스트 데이터 넣기. 시트 메뉴 "출석부"에서 부른다.

var TEST_DATA_SEED = 20261024;

// 명단 줄로 반·학생·변경이력을 새로 채우고 출석 기록을 비운다. 집계제외주는 그대로 둔다.
function importRoster_(rows) {
  return withLock_(function () {
    var start = readSettings_().시작주일;
    var built = buildRoster(rows, start, nowStamp_());
    if (built.errors.length) return { errors: built.errors, students: 0, classes: 0 };
    if (!isSundayKey(start)) {
      return { errors: ['설정 탭의 시작주일을 주일 날짜(예: 2026-01-04)로 적어 주세요'], students: 0, classes: 0 };
    }
    replaceRows_('반', built.classes);
    replaceRows_('학생', built.students);
    replaceRows_('변경이력', built.history);
    replaceRows_('출석', []);
    return { errors: [], students: built.students.length, classes: built.classes.length };
  });
}

// 오늘 기준 지난 8주의 가짜 데이터로 모든 탭을 덮어쓴다.
function loadTestData_() {
  return withLock_(function () {
    var d = buildTestData(defaultSunday(todayKey_()), 8, TEST_DATA_SEED);
    writeSettings_(d.settings);
    replaceRows_('반', d.classes);
    replaceRows_('학생', d.students);
    replaceRows_('변경이력', d.history);
    replaceRows_('출석', d.attendance);
    replaceRows_('집계제외주', d.excluded);
    return { students: d.students.length, attendance: d.attendance.length };
  });
}

// 없는 탭만 만들고 열 이름을 쓴다. 이미 있는 데이터는 건드리지 않는다. 알릴 말을 돌려준다.
function setupSheets_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone('Asia/Seoul');
  Object.keys(TABLES).forEach(function (name) {
    if (ss.getSheetByName(name)) return;
    var sheet = ss.insertSheet(name);
    var headers = TABLES[name];
    sheet.getRange(1, 1, sheet.getMaxRows(), sheet.getMaxColumns()).setNumberFormat('@');
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight('bold');
    sheet.setFrozenRows(1);
  });
  ['시트1', 'Sheet1'].forEach(function (name) {
    var sheet = ss.getSheetByName(name);
    if (sheet && sheet.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(sheet);
  });
  if (readTable_('설정').length === 0) {
    var year = Utilities.formatDate(new Date(), 'Asia/Seoul', 'yyyy');
    writeSettings_({ 학년도: year, 시작주일: sundaysBetween(year + '-01-01', year + '-01-07')[0], 연속결석기준: 3, 등반기준: 3 });
  }
  var warnings = [];
  if (Session.getScriptTimeZone() !== 'Asia/Seoul') {
    warnings.push('Apps Script 프로젝트 설정에서 시간대를 서울로 바꿔 주세요.');
  }
  return warnings;
}

function errorSummary_(errors) {
  var shown = errors.slice(0, 10).join('\n');
  return errors.length > 10 ? shown + '\n외 ' + (errors.length - 10) + '개' : shown;
}

// 메뉴 함수는 웹 화면에서도 부를 수 있으므로, 맨 먼저 시트 화면을 잡아 웹에서는 아무것도 하기 전에 멈추게 한다.
function menuSetup() {
  var ui = SpreadsheetApp.getUi();
  var warnings = setupSheets_();
  ui.alert(['시트 준비가 끝났어요.'].concat(warnings).join('\n\n'));
}

function menuImportRoster() {
  var ui = SpreadsheetApp.getUi();
  var headerErrors = validateRosterHeader(readHeader_('명단붙여넣기'));
  if (headerErrors.length) {
    ui.alert(errorSummary_(headerErrors));
    return;
  }
  var count = readTable_('출석').length;
  var answer = ui.alert('명단 가져오기',
    '학생·반·출석·변경이력 탭을 비우고 새 명단을 넣어요. 출석 기록 ' + count + '줄도 지워져요. 계속할까요?',
    ui.ButtonSet.YES_NO);
  if (answer !== ui.Button.YES) return;
  var result = importRoster_(readTable_('명단붙여넣기'));
  if (result.errors.length) {
    ui.alert(errorSummary_(result.errors));
    return;
  }
  ui.alert('명단을 넣었어요: ' + result.students + '명, 반 ' + result.classes + '개');
}

function menuLoadTestData() {
  var ui = SpreadsheetApp.getUi();
  var answer = ui.alert('테스트 데이터 만들기',
    '테스트 데이터로 모든 탭을 덮어써요. 진짜 명단이 있다면 지워져요. 계속할까요?',
    ui.ButtonSet.YES_NO);
  if (answer !== ui.Button.YES) return;
  var result = loadTestData_();
  ui.alert('테스트 데이터를 넣었어요: ' + result.students + '명, 출석 ' + result.attendance + '줄');
}

// ═══ Code.gs ═══
// 웹앱 진입점과 시트 메뉴.

var PAGES = ['attendance', 'dashboard', 'admin'];

// 링크 뒤의 ?page= 값으로 화면을 고른다. 없거나 모르는 값이면 출석 입력.
function doGet(e) {
  var asked = e && e.parameter ? e.parameter.page : '';
  var template = HtmlService.createTemplateFromFile('Index');
  template.page = PAGES.indexOf(asked) >= 0 ? asked : 'attendance';
  template.baseUrl = ScriptApp.getService().getUrl();
  // HtmlService는 HTML 안의 viewport 태그를 무시하므로 여기서 붙여야 휴대폰 글자가 작아지지 않는다.
  return template.evaluate()
    .setTitle('중등부 출석부')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

function onOpen() {
  SpreadsheetApp.getUi().createMenu('출석부')
    .addItem('시트 처음 만들기', 'menuSetup')
    .addItem('명단 가져오기', 'menuImportRoster')
    .addItem('테스트 데이터 만들기', 'menuLoadTestData')
    .addToUi();
}
