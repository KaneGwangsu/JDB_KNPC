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
var TEACHER_KIND = '담임교사';
var UPLOAD_KINDS = ['학생', '행정교사'];
// 담임교사는 엑셀에 적지 않고 담당교사 열에서 만든다.
var KINDS = UPLOAD_KINDS.concat([TEACHER_KIND]);

// "1반"~"9반"처럼 숫자+반이면 학년별 반이다.
function isGradeClass_(className) {
  return /^\d+반$/.test(className);
}

// 학년을 적으면 학년마다 따로 서는 반 (2027년부터 성경고사반이 1·2학년에 따로 있다. 2026-12-22 사용자 결정).
// 학년을 비우면 예전처럼 학년과 상관없는 반 하나다. 새친구반·행정/찬양팀은 늘 하나.
var PER_GRADE_CLASSES = ['성경고사반'];

// 이 줄의 반이 학년별 반인가 (숫자 반, 또는 학년을 적은 성경고사반)
function isPerGradeClass_(grade, className) {
  return isGradeClass_(className) || (!!grade && PER_GRADE_CLASSES.indexOf(className) >= 0);
}

function classKeyOf(grade, className) {
  return isPerGradeClass_(grade, className) ? grade + ' ' + className : className;
}

function validateRosterHeader(headers) {
  var have = headers.map(normalizeCell);
  return ROSTER_HEADERS
    .filter(function (h) { return have.indexOf(h) < 0; })
    .map(function (h) { return "열 이름이 달라요: '" + h + "' 열이 없어요"; });
}

// 구분·이름을 비우고 반·담당교사만 적은 줄: 아직 학생이 없는 반을 만든다 (예: 새친구반). 2026-12-22
function isClassOnlyRow_(r) {
  return !r.구분 && !r.이름 && !!r.반 && !!r.담당교사;
}

function rowErrors_(r, line) {
  var errors = [];
  if (isClassOnlyRow_(r)) {
    return isGradeClass_(r.반) && !r.학년 ? [line + '번째 줄: ' + r.반 + '은 학년이 필요해요'] : [];
  }
  if (!r.이름) errors.push(line + '번째 줄: 이름이 비어 있어요');
  if (r.구분 === TEACHER_KIND) return [line + '번째 줄: 담임교사는 담당교사 열에서 자동으로 만들어져요'];
  if (UPLOAD_KINDS.indexOf(r.구분) < 0) errors.push(line + "번째 줄: 구분은 '학생' 또는 '행정교사'여야 해요");
  if (r.학년 && GRADES.indexOf(r.학년) < 0) errors.push(line + '번째 줄: 학년은 1학년, 2학년, 3학년 중 하나여야 해요');
  if (!r.반) errors.push(line + '번째 줄: 반이 비어 있어요');
  else if (isGradeClass_(r.반) && !r.학년) errors.push(line + '번째 줄: ' + r.반 + '은 학년이 필요해요');
  return errors;
}

function pad4_(n) {
  return ('000' + n).slice(-4);
}

// 반 순서: 학년별 반(학년, 반 번호 순, 그 학년의 성경고사반은 맨 뒤) → 학년과 상관없는 학생 반 → 행정교사 반 (뒤의 둘은 처음 나온 순)
function compareClasses_(a, b) {
  if (a.rank !== b.rank) return a.rank - b.rank;
  if (a.rank === 0) {
    var g = GRADES.indexOf(a.학년) - GRADES.indexOf(b.학년);
    if (g !== 0) return g;
    var num = function (c) { return isGradeClass_(c.반이름) ? parseInt(c.반이름, 10) : 1000; };
    return (num(a) - num(b)) || (a.first - b.first);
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
        반: r.key, 학년: isPerGradeClass_(r.학년, r.반) ? r.학년 : '', 반이름: r.반,
        teachers: [], hasStudent: false, first: order.length,
      };
      order.push(c);
    }
    if (r.담당교사 && c.teachers.indexOf(r.담당교사) < 0) c.teachers.push(r.담당교사);
    // 반만 만드는 줄도 학생 반으로 본다
    if (r.구분 === '학생' || isClassOnlyRow_(r)) c.hasStudent = true;
  });
  order.forEach(function (c) {
    if (c.teachers.length > 1) errors.push(c.반 + ': 담당교사가 줄마다 달라요 (' + c.teachers.join(', ') + ')');
  });
  if (errors.length) return { errors: errors, classes: [], students: [], history: [] };

  order.forEach(function (c) { c.rank = c.학년 ? 0 : (c.hasStudent ? 1 : 2); });
  var classes = order.slice().sort(compareClasses_).map(function (c, i) {
    return {
      반: c.반, 학년: c.학년, 반이름: c.반이름, 담당교사: c.teachers[0] || '',
      구분: c.hasStudent ? '학생' : '행정교사', 순서: i + 1,
    };
  });

  var counts = { S: 0, T: 0 };
  var students = valid.filter(function (r) { return !isClassOnlyRow_(r); }).map(function (r) {
    var prefix = r.구분 === '학생' ? 'S' : 'T';
    counts[prefix] += 1;
    return {
      학생ID: prefix + pad4_(counts[prefix]), 구분: r.구분, 이름: r.이름, 학년: r.학년,
      반: r.key, 뺀주일: '', 등록일: startSunday,
    };
  });
  // 반마다 담당교사를 담임교사로 넣는다. 행정교사 줄이 있는 사람(행정팀장)과 두 번째 담당 반은 건너뛴다.
  var skip = {};
  valid.forEach(function (r) { if (r.구분 === '행정교사') skip[r.이름] = true; });
  var teacherCount = 0;
  classes.forEach(function (c) {
    if (!c.담당교사 || skip[c.담당교사]) return;
    skip[c.담당교사] = true;
    teacherCount += 1;
    students.push({
      학생ID: 'H' + pad4_(teacherCount), 구분: TEACHER_KIND, 이름: c.담당교사, 학년: c.학년,
      반: c.반, 뺀주일: '', 등록일: startSunday,
    });
  });
  var history = students.map(function (s) {
    return { 처리일시: stamp, 학생ID: s.학생ID, 이름: s.이름, 종류: '등록', 이전: '', 이후: s.반, 적용주일: startSunday, 처리자: '명단' };
  });
  return { errors: errors, classes: classes, students: students, history: history };
}

// ── 그날의 소속과 반 명단 ────────────────────────────

// 한글 음절은 코드 순서가 가나다순이라 단순 비교로 정렬한다.
function compareText_(a, b) {
  return a < b ? -1 : (a > b ? 1 : 0);
}

// 학생 탭의 지금 모습에서 출발해, 그날보다 뒤에 효력이 생긴 변경을 최근 것부터 되돌린다.
// 돌려주는 값: { 반 } (그날 명단에 있음) 또는 null (아직 등록 전이거나 명단에서 빠져 있음)
function membershipAt(student, events, dateKey) {
  var cls = student.반;
  var removed = !!student.뺀주일 && student.뺀주일 <= dateKey;
  // 적용주일과 처리일시(분 단위)가 같으면 나중에 쓴 것(시트 줄 번호가 큰 것, 없으면 배열 뒤쪽)부터 되돌린다.
  var later = events
    .map(function (e, i) { return { e: e, at: i }; })
    .filter(function (x) { return x.e.적용주일 > dateKey; })
    .sort(function (a, b) {
      return compareText_(b.e.적용주일, a.e.적용주일) || compareText_(b.e.처리일시, a.e.처리일시) ||
        (a.e._row && b.e._row ? b.e._row - a.e._row : b.at - a.at);
    })
    .map(function (x) { return x.e; });
  for (var i = 0; i < later.length; i++) {
    var e = later[i];
    if (e.종류 === '등록' || e.종류 === '새친구추가') return null;
    if (e.종류 === '반이동') cls = e.이전;
    if (e.종류 === '빼기') removed = false;
    if (e.종류 === '다시넣기') removed = true;
  }
  var registered = events.some(function (e) { return e.종류 === '등록' || e.종류 === '새친구추가'; });
  if (!registered && student.등록일 > dateKey) return null;
  return removed ? null : { 반: cls };
}

function groupBy_(list, keyOf) {
  var groups = {};
  list.forEach(function (item) {
    var key = keyOf(item);
    (groups[key] = groups[key] || []).push(item);
  });
  return groups;
}

// 반 C의 D일 명단 = D일에 C 소속으로 명단에 있는 사람 + D일 기록의 반이 C인 사람 (장기결석 표시는 markLongAbsent가 채운다)
// recordDate: 기록을 읽을 날짜. 보통은 dateKey와 같고, 연습 입력만 다르다(명단은 시작주일, 기록은 이번 주일).
function rosterAt(data, classKey, dateKey, recordDate) {
  var recDate = recordDate || dateKey;
  var eventsById = groupBy_(data.history, function (e) { return e.학생ID; });
  var recordById = {};
  data.attendance.forEach(function (a) {
    if (a.날짜 === recDate && a.반 === classKey) recordById[a.학생ID] = a;
  });
  var members = [];
  var seen = {};
  data.students.forEach(function (s) {
    var m = membershipAt(s, eventsById[s.학생ID] || [], dateKey);
    var rec = recordById[s.학생ID];
    var inClass = !!m && m.반 === classKey;
    if (!inClass && !rec) return;
    seen[s.학생ID] = true;
    members.push({
      학생ID: s.학생ID, 이름: s.이름, 학년: s.학년, 구분: s.구분,
      장기결석: false,
      상태: rec ? rec.상태 : '', 사유: rec ? (rec.사유 || '') : '', 예외: !!rec && rec.예외 === '예외',
    });
  });
  Object.keys(recordById).forEach(function (id) {
    if (seen[id]) return;
    var rec = recordById[id];
    members.push({ 학생ID: id, 이름: rec.이름, 학년: '', 구분: rec.구분, 장기결석: false, 상태: rec.상태, 사유: rec.사유 || '', 예외: rec.예외 === '예외' });
  });
  return sortMembers_(members);
}

// 명단 순서: 담임 → 장기결석이 아닌 사람 이름순 → 장기결석인 사람
function sortMembers_(members) {
  return members.slice().sort(function (a, b) {
    return ((b.구분 === TEACHER_KIND) - (a.구분 === TEACHER_KIND)) || (a.장기결석 - b.장기결석) ||
      compareText_(a.이름, b.이름) || compareText_(a.학생ID, b.학생ID);
  });
}

// 집계 제외 주 줄들을 { 날짜: 사유 } 맵으로
function excludedMap_(rows) {
  var map = {};
  rows.forEach(function (r) { map[r.날짜] = r.사유; });
  return map;
}

// endSunday(포함)부터 거꾸로 연속으로 결석한 주 수. 집계 제외 주와 기록이 없는 주는 건너뛰고, 출석(예외인정 포함)이면 멈춘다.
// records는 한 사람의 출석 줄들, excluded는 { 날짜: 사유 } 맵. 마지막출석은 멈춘 주일('' 이면 없음).
function longAbsenceStreak(records, excluded, startSunday, endSunday) {
  var byWeek = {};
  records.forEach(function (r) { byWeek[r.날짜] = r; });
  var streak = 0;
  var lastPresent = '';
  // 시작주일이 비었거나 주일이 아니면(설정 오류) 거꾸로 세다가 끝나지 않으므로 세지 않는다.
  if (!isSundayKey(startSunday) || !isSundayKey(endSunday)) return { 연속: 0, 마지막출석: '' };
  for (var week = endSunday; week >= startSunday; week = addWeeks(week, -1)) {
    if (Object.prototype.hasOwnProperty.call(excluded, week)) continue;
    var r = byWeek[week];
    if (!r) continue;
    if (r.상태 === '출석') { lastPresent = week; break; }
    streak += 1;
  }
  return { 연속: streak, 마지막출석: lastPresent };
}

// 학생이 그날 직전 주일까지 threshold주 이상 연속 결석이면 장기결석으로 표시하고 순서를 다시 매긴다.
function markLongAbsent(members, attendance, excluded, startSunday, dateKey, threshold) {
  var recordsById = groupBy_(attendance, function (a) { return a.학생ID; });
  var endSunday = addWeeks(dateKey, -1);
  return sortMembers_(members.map(function (m) {
    var long = m.구분 === '학생' &&
      longAbsenceStreak(recordsById[m.학생ID] || [], excluded, startSunday, endSunday).연속 >= threshold;
    return Object.assign({}, m, { 장기결석: long });
  }));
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

// ── 새 친구 추가 (담임) ─────────────────────────────────

var NAME_MAX = 20;

function cleanName_(name) {
  return String(name === null || name === undefined ? '' : name).replace(/\s+/g, ' ').trim();
}

// p = { cls(반 탭 줄), dateKey, name, grade, startSunday, today } → 오류 문구 배열
function validateNewFriend(p) {
  if (!p.cls || p.cls.구분 !== '학생') return ['없는 반이에요. 반을 다시 골라 주세요.'];
  var errors = [];
  // 학년도 시작 전에는 아직 오지 않은 시작주일부터 넣을 수 있다 (명단 보기 화면에서 추가).
  var isStart = isSundayKey(p.dateKey) && p.dateKey === p.startSunday;
  var problem = isStart ? null : validateSunday(p.dateKey, p.startSunday, p.today);
  if (problem) errors.push(problem);
  var name = cleanName_(p.name);
  if (name.length < 1 || name.length > NAME_MAX) errors.push('이름을 1~20글자로 넣어 주세요');
  if (p.cls.학년 === '' && GRADES.indexOf(p.grade) < 0) errors.push('학년을 골라 주세요');
  return errors;
}

// 같은 글자로 시작하는 학생ID 중 가장 큰 번호 다음 번호
function nextPersonId(students, prefix) {
  var max = 0;
  students.forEach(function (s) {
    var id = String(s.학생ID);
    if (id.indexOf(prefix) !== 0) return;
    var n = Number(id.slice(prefix.length));
    if (n > max) max = n;
  });
  return prefix + pad4_(max + 1);
}

// ── 명단 관리 (관리자) ─────────────────────────────────

// 구분마다 학생ID 앞 글자
var PERSON_PREFIX = { 학생: 'S', 담임교사: 'H', 행정교사: 'T' };

// 관리자가 넣는 사람 검사. p = { cls(반 탭 줄), 구분, 이름, 학년 } → 오류 문구 배열 (날짜는 따로 검사)
function validateAdminPerson(p) {
  var errors = [];
  if (!Object.prototype.hasOwnProperty.call(PERSON_PREFIX, p.구분)) errors.push('구분을 학생, 담임교사, 행정교사 중에서 골라 주세요');
  var name = cleanName_(p.이름);
  if (name.length < 1 || name.length > NAME_MAX) errors.push('이름을 1~20글자로 넣어 주세요');
  if (p.구분 === '학생' && p.cls.학년 === '' && GRADES.indexOf(p.학년) < 0) errors.push('학년을 골라 주세요');
  var wrongClass = kindClassError_(p.구분, p.cls);
  if (wrongClass) errors.push(wrongClass);
  return errors;
}

// 학생은 학생 반에만, 행정교사는 행정교사 반에만 들어간다. 담임교사는 어느 반이든 된다.
function kindClassError_(kind, cls) {
  if ((kind === '학생' || kind === '행정교사') && cls.구분 !== kind) return '그 반에는 ' + kind + '을(를) 넣을 수 없어요';
  return '';
}

// 'yyyy-MM-dd' → 'M월 D일'
function monthDayLabel_(key) {
  var parts = String(key).split('-');
  return Number(parts[1]) + '월 ' + Number(parts[2]) + '일';
}

// 그 사람의 소속을 바꾼 이력(등록·새친구추가·반이동·빼기·다시넣기) 중 가장 늦은 적용주일 ('' 이면 없음)
var MEMBERSHIP_KINDS = ['등록', '새친구추가', '반이동', '빼기', '다시넣기'];
function lastMembershipChange(events, personId) {
  var last = '';
  events.forEach(function (e) {
    if (e.학생ID === personId && MEMBERSHIP_KINDS.indexOf(e.종류) >= 0 && e.적용주일 > last) last = e.적용주일;
  });
  return last;
}

// 넣는 사람의 학년: 학년별 반이면 반의 학년, 아니면 학생만 고른 학년 (담임교사·행정교사는 빈칸)
function personGrade_(kind, cls, grade) {
  if (cls.학년) return cls.학년;
  return kind === '학생' ? grade : '';
}

// 반 이동 계획. p = { person(학생 탭 줄), target(옮겨 갈 반 탭 줄), classRows(반 탭 줄들), dateKey, stamp }
// → { errors, student(고친 학생 줄), classUpdates(담당교사를 고친 반 줄들), history(변경이력 줄) }
// 담임교사는 옮겨 간 반의 담당교사가 되고, 원래 반의 담당교사가 그 사람이면 비운다.
function planMove(p) {
  var from = p.person.반;
  var to = p.target.반;
  if (from === to) return { errors: ['이미 그 반이에요'], student: null, classUpdates: [], history: null };
  var wrongClass = kindClassError_(p.person.구분, p.target);
  if (wrongClass) return { errors: [wrongClass], student: null, classUpdates: [], history: null };
  var teacher = p.person.구분 === TEACHER_KIND;
  var grade = teacher ? p.target.학년 : (p.target.학년 || p.person.학년);
  var classUpdates = [];
  if (teacher) {
    p.classRows.forEach(function (c) {
      var next = c.담당교사;
      if (c.반 === to) next = p.person.이름;
      else if (c.반 === from && c.담당교사 === p.person.이름) next = '';
      if (next !== c.담당교사) classUpdates.push(Object.assign({}, c, { 담당교사: next }));
    });
  }
  return {
    errors: [],
    student: Object.assign({}, p.person, { 반: to, 학년: grade }),
    classUpdates: classUpdates,
    history: {
      처리일시: p.stamp, 학생ID: p.person.학생ID, 이름: p.person.이름, 종류: '반이동', 이전: from, 이후: to,
      적용주일: p.dateKey, 처리자: '관리자',
    },
  };
}

// 한 사람이 학년도 안에 예외인정을 받을 수 있는 최대 횟수.
var EXCEPTION_MAX = 2;

// 화면이 보낸 반 명단 전체의 상태를 기존 기록과 비교해, 바뀐 줄만 새로 쓰기·고치기로 나눈다.
// 미입력으로 보낸 학생은 결석으로 저장한다. 단, 그날 다른 반에 기록이 있는 학생을 미입력으로 보내면
// 이 반 선생님이 손대지 않은 것이므로 그 기록을 그대로 둔다. 잘못된 값이 하나라도 있으면 아무것도 바꾸지 않는다.
// entry의 예외가 true이면 결석+사유를 출석(예외)으로 저장한다. p.exceptionCounts는 { 학생ID: 이 날짜를 뺀 올해 예외 수 }.
function planSave(p) {
  var rosterById = {};
  p.roster.forEach(function (m) { rosterById[m.학생ID] = m; });
  var existingById = {};
  p.existing.forEach(function (a) { existingById[a.학생ID] = a; });

  var exceptionCounts = p.exceptionCounts || {};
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
    var exception = e.예외 === true;
    if (exception) {
      if (asked !== '결석') { errors.push('예외인정은 결석에만 할 수 있어요 (' + m.이름 + ')'); return; }
      // 사유는 담임이 새로 예외를 거는 때만 필요하다. 관리자가 이미 인정한 줄은 사유가 없어도 그대로 둔다.
      var already = !!existingById[e.학생ID] && existingById[e.학생ID].예외 === '예외';
      if (reason === '' && !already) { errors.push('예외인정은 사유가 있어야 해요 (' + m.이름 + ')'); return; }
      if ((exceptionCounts[e.학생ID] || 0) >= EXCEPTION_MAX) { errors.push((m.표시이름 || m.이름) + '은 이미 2번 인정했어요'); return; }
      status = '출석';
    }
    changes.push({ member: m, status: status, reason: reason, unmarked: asked === '', exception: exception });
  });
  if (errors.length) return { errors: errors, inserts: [], updates: [], saved: 0, exceptionEvents: [] };

  var plan = { errors: [], inserts: [], updates: [], saved: 0, exceptionEvents: [] };
  changes.forEach(function (c) {
    var old = existingById[c.member.학생ID];
    if (old && c.unmarked && old.반 !== p.classKey) return;
    plan.saved += 1;
    var exception = c.exception ? '예외' : '';
    var wasException = !!old && old.예외 === '예외';
    if (wasException !== c.exception) {
      plan.exceptionEvents.push({ 학생ID: c.member.학생ID, 이름: c.member.이름, 종류: c.exception ? '예외인정' : '예외취소' });
    }
    if (old) {
      if (old.반 !== p.classKey || old.상태 !== c.status || (old.사유 || '') !== c.reason || (old.예외 || '') !== exception) {
        plan.updates.push(Object.assign({}, old, { 반: p.classKey, 상태: c.status, 사유: c.reason, 예외: exception, 저장시각: p.savedAt }));
      }
      return;
    }
    plan.inserts.push({
      날짜: p.dateKey, 학생ID: c.member.학생ID, 이름: c.member.이름, 반: p.classKey,
      구분: c.member.구분, 상태: c.status, 사유: c.reason, 예외: exception, 저장시각: p.savedAt,
    });
  });
  return plan;
}

// 그 사람의 예외인정 횟수 (학년도 시작 주일부터).
function exceptionCount(attendance, personId, startSunday) {
  return attendance.filter(function (a) {
    return a.학생ID === personId && a.예외 === '예외' && a.날짜 >= startSunday;
  }).length;
}

// 행정팀 전체 반 출석 체크: 체크한 사람 중 그날 아직 기록이 없는(미입력) 사람만 출석으로 넣는다.
// 반 출석부가 우선이라, 담임이 이미 저장한 출석·결석은 그대로 둔다(skipped로 센다). (2026-11-03 사용자 결정)
// classOf: { 학생ID: { 반, 이름, 구분 } } — 그날 그 사람이 들어 있는 반. 잘못된 사람이 하나라도 있으면 아무것도 바꾸지 않는다.
function planBulkPresent(p) {
  var existingById = {};
  p.existing.forEach(function (a) { existingById[a.학생ID] = a; });
  var plan = { errors: [], inserts: [], updates: [], saved: 0, skipped: 0 };
  var seen = {};
  var ids = (p.ids || []).filter(function (id) {
    if (seen[id]) return false;
    seen[id] = true;
    return true;
  });
  ids.forEach(function (id) {
    if (!p.classOf[id]) plan.errors.push('명단에 없는 사람이 있어요 (' + id + ')');
  });
  if (plan.errors.length) return plan;
  ids.forEach(function (id) {
    var m = p.classOf[id];
    if (existingById[id]) {
      plan.skipped += 1;
      return;
    }
    plan.inserts.push({
      날짜: p.dateKey, 학생ID: id, 이름: m.이름, 반: m.반, 구분: m.구분,
      상태: '출석', 사유: '', 예외: '', 저장시각: p.savedAt,
    });
    plan.saved += 1;
  });
  return plan;
}

// ── 게시판 ───────────────────────────────────────────
// 글마다 구분이 '교사'(교사 공지) 또는 '행정'(행정 공지)이고, 화면은 이 구분으로 걸러 본다.
// 첫 화면 비밀번호가 있으면 누구나 읽고 쓴다. 글은 쓴 휴대폰(작성키)이나 관리자가 고치고, 지우기는 관리자만 한다.
// 사진 칸은 "큰사진ID:작은사진ID"를 쉼표로 이은 글자다. 사진 파일은 구글 드라이브 폴더에 있다.
// 파일 칸은 "파일ID:이름(%인코딩):바이트"를 쉼표로 이은 글자다 (PDF, 워드, 한글·한셀·한쇼, 엑셀, 파워포인트, txt, HTML).

var BOARD_KINDS = ['교사', '행정'];
var BOARD_LIMITS = { author: 20, title: 100, body: 5000, photos: 10, files: 5, fileBytes: 10 * 1024 * 1024, fileName: 100 };
var BOARD_FILE_TYPES = {
  pdf: 'application/pdf',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  hwp: 'application/x-hwp',
  hwpx: 'application/hwp+zip',
  hwt: 'application/x-hwt',
  hml: 'application/x-hwpml',
  cell: 'application/x-hcell',
  show: 'application/x-hshow',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  ppt: 'application/vnd.ms-powerpoint',
  pptx: 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
  txt: 'text/plain',
  html: 'text/html',
  htm: 'text/html',
};

// 파일 이름의 확장자(소문자). 받는 종류가 아니면 ''.
function boardFileType(name) {
  var m = /\.([A-Za-z0-9]+)$/.exec(String(name || ''));
  var ext = m ? m[1].toLowerCase() : '';
  return Object.prototype.hasOwnProperty.call(BOARD_FILE_TYPES, ext) ? ext : '';
}

function parseFiles(text) {
  return String(text || '').split(',').map(function (part) { return part.trim(); }).filter(Boolean).map(function (part) {
    var bits = part.split(':');
    var name = bits[1] || '';
    try { name = decodeURIComponent(name); } catch (e) { /* 그대로 쓴다 */ }
    return { id: bits[0], name: name, size: Number(bits[2]) || 0 };
  });
}

function filesText(list) {
  return list.map(function (f) { return f.id + ':' + encodeURIComponent(f.name) + ':' + (Number(f.size) || 0); }).join(',');
}

// 글의 구분. 예전(게시판ID로 나누던 때) 글은 B2면 행정, 나머지는 교사.
function postKind(row) {
  if (BOARD_KINDS.indexOf(row.구분) >= 0) return row.구분;
  return row.게시판ID === 'B2' ? '행정' : '교사';
}

function parsePhotos(text) {
  return String(text || '').split(',').map(function (pair) { return pair.trim(); }).filter(Boolean).map(function (pair) {
    var parts = pair.split(':');
    return { full: parts[0], thumb: parts[1] || parts[0] };
  });
}

function photosText(list) {
  return list.map(function (p) { return p.full + ':' + p.thumb; }).join(',');
}

// 'P12'처럼 접두어 뒤 숫자 중 가장 큰 것 + 1
function nextRowId(rows, field, prefix) {
  var max = 0;
  rows.forEach(function (r) {
    var id = String(r[field] || '');
    if (id.indexOf(prefix) !== 0) return;
    var n = Number(id.slice(prefix.length));
    if (n > max) max = n;
  });
  return prefix + (max + 1);
}

// p = { 구분, 작성자, 제목, 내용, photoCount, fileCount } → 오류 문구 배열
function validatePost(p) {
  var errors = [];
  if (BOARD_KINDS.indexOf(p.구분) < 0) errors.push('교사 공지인지 행정 공지인지 골라 주세요.');
  var author = cleanName_(p.작성자);
  if (!author) errors.push('이름을 넣어 주세요.');
  else if (author.length > BOARD_LIMITS.author) errors.push('이름은 ' + BOARD_LIMITS.author + '자까지예요.');
  var title = String(p.제목 || '').trim();
  if (!title) errors.push('제목을 넣어 주세요.');
  else if (title.length > BOARD_LIMITS.title) errors.push('제목은 ' + BOARD_LIMITS.title + '자까지예요.');
  if (String(p.내용 || '').length > BOARD_LIMITS.body) errors.push('내용은 ' + BOARD_LIMITS.body + '자까지예요.');
  if (p.photoCount > BOARD_LIMITS.photos) errors.push('사진은 한 글에 ' + BOARD_LIMITS.photos + '장까지예요.');
  if (p.fileCount > BOARD_LIMITS.files) errors.push('파일은 한 글에 ' + BOARD_LIMITS.files + '개까지예요.');
  return errors;
}

// ── 시트 구조 ────────────────────────────────────────
// 탭 이름과 열 이름. 시트를 처음 만들 때와 가짜 저장소가 쓴다. 코드는 열 이름으로 값을 찾는다.

var TABLES = {
  학생: ['학생ID', '구분', '이름', '학년', '반', '뺀주일', '등록일'],
  반: ['반', '학년', '반이름', '담당교사', '구분', '순서'],
  출석: ['날짜', '학생ID', '이름', '반', '구분', '상태', '사유', '예외', '저장시각'],
  변경이력: ['처리일시', '학생ID', '이름', '종류', '이전', '이후', '적용주일', '처리자'],
  집계제외주: ['날짜', '사유'],
  설정: ['항목', '값'],
  명단붙여넣기: ROSTER_HEADERS,
  게시글: ['글ID', '구분', '작성자', '제목', '내용', '사진', '파일', '작성일시', '고친일시', '작성키'],
};
