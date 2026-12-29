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

// ═══ Stats.gs ═══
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

// ═══ TestData.gs ═══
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

// ═══ Data.gs ═══
// 시트 읽기·쓰기. 다른 파일은 여기 있는 함수만 쓴다.
// 실제로는 구글 시트를 쓰고, 테스트와 화면 미리보기에서는 가짜 저장소(dev/fake-data.js)를 끼운다.
// 함수 이름 끝의 _는 웹 화면(google.script.run)에서 부를 수 없게 막는 표시다. 지우지 말 것.

var DB_BACKEND = null;
var LOCK_BUSY_MESSAGE = '다른 선생님이 저장 중이에요. 잠시 후 다시 눌러 주세요.';
var SETTING_ORDER = ['학년도', '시작주일', '장기결석기준', '등반기준'];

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
function setSecret_(name, value) { return backend_().setSecret(name, value); }
function nowMs_() { return backend_().nowMs(); }
// HMAC-SHA256 서명 (웹에 안전한 base64)
function sign_(text, key) { return backend_().sign(text, key); }
function cacheGet_(key) { return backend_().cacheGet(key); }
function cachePut_(key, value, seconds) { return backend_().cachePut(key, value, seconds); }
function cacheRemove_(key) { return backend_().cacheRemove(key); }
function newToken_() { return backend_().newToken(); }
// 지금 스프레드시트 파일을 같은 폴더에 복사하고 복사본 주소를 돌려준다 (명단 교체 전 보관용).
function copySpreadsheet_(name) { return backend_().copySpreadsheet(name); }
// 게시판 사진·첨부 파일: 드라이브 폴더에 저장·읽기·휴지통. data는 base64 글자.
function savePhoto_(data, mime, name) { return backend_().savePhoto(data, mime, name); }
function readPhoto_(id) { return backend_().readPhoto(id); }
function trashPhoto_(id) { return backend_().trashPhoto(id); }

// ── 대시보드 서버 기억 ───────────────────────────────
// getDashboardData 결과를 5분 기억한다. 한 칸에 100KB까지라 조각으로 나눠 넣는다.
// 한글은 한 글자가 3바이트라 조각은 3만 자로 자른다. 조각 수는 마지막에 쓰고 처음에 읽는다.
// 저장할 때마다 세대(dash.gen)를 바꾼다. 기억은 시트를 읽기 전의 세대 이름으로 넣으므로,
// 읽는 사이에 저장이 끼어들면 그 결과는 다시 쓰이지 않는다.
// 기억은 빠르게 하려는 것뿐이라, 기억 쪽 오류는 삼키고 시트에서 읽는다.

var DASH_CACHE_KEY = 'dash.v1';
var DASH_GEN_KEY = 'dash.gen';
var DASH_CACHE_SECONDS = 300;
var DASH_GEN_SECONDS = 21600;
var DASH_CHUNK = 30000;
var DASH_MAX_CHUNKS = 15;

function safeCacheGet_(key) {
  try { return cacheGet_(key); } catch (e) { return null; }
}

function safeCachePut_(key, value, seconds) {
  try { cachePut_(key, value, seconds); return true; } catch (e) { return false; }
}

// 지금 세대. 없으면 새로 만든다.
function dashGen_() {
  var gen = safeCacheGet_(DASH_GEN_KEY);
  if (gen) return gen;
  gen = newToken_();
  safeCachePut_(DASH_GEN_KEY, gen, DASH_GEN_SECONDS);
  return gen;
}

function readDashCache_(gen) {
  var base = DASH_CACHE_KEY + '.' + gen;
  var n = Number(safeCacheGet_(base + '.n'));
  if (!n) return null;
  var text = '';
  for (var i = 0; i < n; i++) {
    var part = safeCacheGet_(base + '.' + i);
    if (part === null || part === undefined) return null;
    text += part;
  }
  try { return JSON.parse(text); } catch (e) { return null; }
}

function writeDashCache_(gen, json) {
  var base = DASH_CACHE_KEY + '.' + gen;
  var n = Math.ceil(json.length / DASH_CHUNK);
  if (n > DASH_MAX_CHUNKS) return;
  for (var i = 0; i < n; i++) {
    if (!safeCachePut_(base + '.' + i, json.slice(i * DASH_CHUNK, (i + 1) * DASH_CHUNK), DASH_CACHE_SECONDS)) return;
  }
  safeCachePut_(base + '.n', String(n), DASH_CACHE_SECONDS);
}

// 세대를 바꿔 지금까지의 기억을 못 쓰게 한다. 시트 쓰기가 반영된 뒤(잠금 밖)에 부른다.
function clearDashCache_() {
  safeCachePut_(DASH_GEN_KEY, newToken_(), DASH_GEN_SECONDS);
}

function readSettings_() {
  var values = {};
  readTable_('설정').forEach(function (r) { values[r.항목] = r.값; });
  return {
    학년도: values.학년도 || '',
    시작주일: values.시작주일 || '',
    장기결석기준: Number(values.장기결석기준) || 4,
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
    setSecret: function (name, value) { PropertiesService.getScriptProperties().setProperty(name, value); },
    nowMs: function () { return Date.now(); },
    sign: function (text, key) {
      return Utilities.base64EncodeWebSafe(Utilities.computeHmacSha256Signature(text, key, Utilities.Charset.UTF_8)).replace(/=+$/, '');
    },
    cacheGet: function (key) { return CacheService.getScriptCache().get(key); },
    cachePut: function (key, value, seconds) { CacheService.getScriptCache().put(key, value, seconds); },
    cacheRemove: function (key) { CacheService.getScriptCache().remove(key); },
    newToken: function () { return Utilities.getUuid(); },
    // 사진 폴더는 스프레드시트와 같은 폴더에 한 번 만들고 BOARD_FOLDER_ID에 적어 둔다. 공유 설정은 바꾸지 않는다(나만 보기).
    savePhoto: function (data, mime, name) {
      var props = PropertiesService.getScriptProperties();
      var folder = null;
      var folderId = props.getProperty('BOARD_FOLDER_ID');
      if (folderId) {
        try { folder = DriveApp.getFolderById(folderId); } catch (e) { folder = null; }
      }
      if (!folder) {
        var parents = DriveApp.getFileById(ss.getId()).getParents();
        var parent = parents.hasNext() ? parents.next() : DriveApp.getRootFolder();
        folder = parent.createFolder('출석부 게시판 첨부');
        props.setProperty('BOARD_FOLDER_ID', folder.getId());
      }
      return folder.createFile(Utilities.newBlob(Utilities.base64Decode(data), mime, name)).getId();
    },
    readPhoto: function (id) {
      var blob = DriveApp.getFileById(id).getBlob();
      return { mime: blob.getContentType(), data: Utilities.base64Encode(blob.getBytes()) };
    },
    trashPhoto: function (id) {
      try { DriveApp.getFileById(id).setTrashed(true); } catch (e) { /* 이미 없으면 그만 */ }
    },
    copySpreadsheet: function (name) {
      var file = DriveApp.getFileById(ss.getId());
      var parents = file.getParents();
      var copy = parents.hasNext() ? file.makeCopy(name, parents.next()) : file.makeCopy(name);
      return copy.getUrl();
    },
  };
}

// ═══ Auth.gs ═══
// 로그인. 비밀번호는 스크립트 속성에 둔다 (시트에는 두지 않음).
// ENTRY_PASSWORD: 첫 화면(출석 체크·게시판), VIEWER_PASSWORD: 열람(+ 대시보드·행정팀 게시판·전체 반 출석 체크),
// ADMIN_PASSWORD: 관리자(+ 관리자 화면·게시판 글쓰기). 위 역할은 아래 역할이 할 수 있는 일을 모두 한다.
//
// 맞으면 오래 쓰는 열쇠(역할.만료.서명)를 준다. 휴대폰에 저장해 두고 다시 묻지 않는다.
// 서명은 TOKEN_SECRET과 그 역할의 비밀번호로 만들므로, 비밀번호를 바꾸면 그 역할의 열쇠는 모두 못 쓰게 된다.
// 열쇠를 서버에 기억하지 않아서 40명이 넘게 동시에 써도 확인이 빠르다.
//
// 로그인이 없는 앱이라 누가 틀렸는지 알 수 없어서, 잠금은 전체에 건다. 여럿이 함께 쓰므로 30번까지 봐준다.

var TOKEN_DAYS = 400;
var LOCK_SECONDS = 600;
var MAX_FAILURES = 30;
var LOCKED_MESSAGE = '비밀번호를 30번 틀려서 10분 동안 막혔어요. 잠시 후 다시 해 주세요.';
var RELOGIN_MESSAGE = '다시 로그인해 주세요';

var ROLE_ADMIN = 'admin';
var ROLE_VIEWER = 'viewer';
var ROLE_MEMBER = 'member';
var ROLE_RANK = { member: 1, viewer: 2, admin: 3 };
var ROLE_PASSWORD_KEY = { admin: 'ADMIN_PASSWORD', viewer: 'VIEWER_PASSWORD', member: 'ENTRY_PASSWORD' };

function rolePassword_(role) {
  return normalizeCell(getSecret_(ROLE_PASSWORD_KEY[role]));
}

// 넣은 비밀번호의 역할. 둘 이상이 같으면 높은 역할로 본다.
function roleOfPassword_(given) {
  var roles = [ROLE_ADMIN, ROLE_VIEWER, ROLE_MEMBER];
  for (var i = 0; i < roles.length; i++) {
    var pw = rolePassword_(roles[i]);
    if (pw && given === pw) return roles[i];
  }
  return '';
}

// 서명 열쇠. 처음 한 번 만들어 스크립트 속성에 둔다 (동시에 두 개 만들지 않게 잠금 안에서).
function tokenSecret_(create) {
  var secret = getSecret_('TOKEN_SECRET');
  if (secret || !create) return secret || '';
  return withLock_(function () {
    var again = getSecret_('TOKEN_SECRET');
    if (again) return again;
    var made = newToken_() + newToken_();
    setSecret_('TOKEN_SECRET', made);
    return made;
  });
}

function tokenSignature_(role, expires, secret) {
  return sign_(role + '.' + expires, secret + '|' + rolePassword_(role));
}

function makeToken_(role) {
  var expires = (nowMs_() + TOKEN_DAYS * 86400000).toString(36);
  return role + '.' + expires + '.' + tokenSignature_(role, expires, tokenSecret_(true));
}

function adminLogin(password) {
  if (!rolePassword_(ROLE_ADMIN) && !rolePassword_(ROLE_VIEWER) && !rolePassword_(ROLE_MEMBER)) {
    throw new Error('비밀번호가 아직 설정되지 않았어요. 배포 안내 문서를 봐 주세요.');
  }
  var given = normalizeCell(password);
  if (!given) throw new Error('비밀번호를 넣어 주세요.');
  if (cacheGet_('login-lock')) throw new Error(LOCKED_MESSAGE);
  var role = roleOfPassword_(given);
  if (role) {
    cacheRemove_('login-fail');
    return { token: makeToken_(role), role: role };
  }
  // 틀린 횟수는 한 번에 하나씩 세서, 동시에 여러 번 보내도 30번 제한을 넘지 못하게 한다.
  return withLock_(function () {
    if (cacheGet_('login-lock')) throw new Error(LOCKED_MESSAGE);
    var failures = Number(cacheGet_('login-fail') || 0) + 1;
    if (failures >= MAX_FAILURES) {
      cacheRemove_('login-fail');
      cachePut_('login-lock', '1', LOCK_SECONDS);
      throw new Error(LOCKED_MESSAGE);
    }
    cachePut_('login-fail', String(failures), LOCK_SECONDS);
    throw new Error('비밀번호가 맞지 않아요.');
  });
}

// 열쇠의 역할. 모양이 틀리거나, 기한이 지났거나, 서명이 맞지 않으면(비밀번호가 바뀐 경우 포함) ''.
function tokenRole_(token) {
  var parts = String(token || '').split('.');
  if (parts.length !== 3 || !ROLE_RANK[parts[0]]) return '';
  var role = parts[0];
  var expires = parseInt(parts[1], 36);
  if (!(expires > nowMs_())) return '';
  if (!rolePassword_(role)) return '';
  var secret = tokenSecret_(false);
  if (!secret) return '';
  return tokenSignature_(role, parts[1], secret) === parts[2] ? role : '';
}

function hasRole_(token, role) {
  var have = tokenRole_(token);
  return !!have && ROLE_RANK[have] >= ROLE_RANK[role];
}

// 관리자 화면 함수용
function isAdminToken_(token) { return hasRole_(token, ROLE_ADMIN); }
// 대시보드·결석 사유·전체 반 출석 체크·행정팀 게시판: 열람 또는 관리자
function isViewerToken_(token) { return hasRole_(token, ROLE_VIEWER); }
// 출석 체크·게시판: 첫 화면 비밀번호 이상
function isMemberToken_(token) { return hasRole_(token, ROLE_MEMBER); }

function requireMember_(token) {
  if (!isMemberToken_(token)) throw new Error(RELOGIN_MESSAGE);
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

// ── 연습 입력 (2026-12-29 사용자 결정) ───────────────
// 학년도 시작 전에 관리자만 이번 주일로 저장까지 해 본다. 명단은 시작주일 것을 쓴다.
// 시작주일보다 앞 날짜라 출석률·연속 결석·예외 횟수·대시보드에는 들어가지 않는다(모두 시작주일부터 센다).

// 연습할 수 있는 주일. 학년도가 이미 시작했으면 ''.
function practiceSunday_() {
  var start = readSettings_().시작주일;
  var sunday = defaultSunday(todayKey_());
  return isSundayKey(start) && start > sunday ? sunday : '';
}

// 입력할 날짜를 확인하고, 그날 쓸 명단의 날짜를 돌려준다 (연습이면 시작주일, 보통은 그날).
function rosterDateFor_(token, dateKey) {
  if (dateKey && isAdminToken_(token) && dateKey === practiceSunday_()) return readSettings_().시작주일;
  checkSunday_(dateKey);
  return dateKey;
}

// 연습으로 저장한 출석과 그때 생긴 예외인정 이력을 지운다. 학년도가 시작하면 쓸 수 없다.
function clearPractice(token) {
  requireAdmin_(token);
  var removed = withLock_(function () {
    var day = practiceSunday_();
    if (!day) throw new Error('학년도가 시작돼서 연습 기록을 지울 수 없어요.');
    var rows = readTable_('출석').filter(function (a) { return a.날짜 === day; });
    var events = readTable_('변경이력').filter(function (e) {
      return e.적용주일 === day && (e.종류 === '예외인정' || e.종류 === '예외취소');
    });
    if (rows.length) deleteRows_('출석', rows.map(function (r) { return r._row; }));
    if (events.length) deleteRows_('변경이력', events.map(function (e) { return e._row; }));
    return rows.length;
  });
  clearDashCache_();
  return { removed: removed };
}

function rosterData_() {
  return { students: readTable_('학생'), history: readTable_('변경이력'), attendance: readTable_('출석') };
}

function getAppInfo(token) {
  requireMember_(token);
  var settings = readSettings_();
  var sunday = defaultSunday(todayKey_());
  return {
    학년도: settings.학년도,
    시작주일: settings.시작주일,
    defaultSunday: sunday,
    sundays: sundaysBetween(settings.시작주일, sunday),
    classes: sortedClasses_(),
    excluded: excludedWeeks_(),
    practice: isAdminToken_(token) ? practiceSunday_() : '',
  };
}

// 학년도 시작 전(새 명단을 넣고 시작주일이 아직 안 온 때): 반 명단만 보여 준다. 출석·사유는 없다. (2026-12-22 사용자 결정)
function getClassPreview(token, classKey) {
  requireMember_(token);
  var cls = findClass_(classKey);
  var start = readSettings_().시작주일;
  if (!isSundayKey(start)) throw new Error('설정 탭의 시작주일을 확인해 주세요.');
  var members = addDisplayNames(rosterAt(rosterData_(), classKey, start)).map(function (m) {
    return { 학생ID: m.학생ID, 이름: m.이름, 표시이름: m.표시이름, 구분: m.구분 };
  });
  return { 반: cls.반, 담당교사: cls.담당교사, 날짜: start, members: members };
}

function getClassSheet(token, classKey, dateKey) {
  requireMember_(token);
  var cls = findClass_(classKey);
  var rosterDate = rosterDateFor_(token, dateKey);
  var excludedRows = excludedWeeks_();
  var excluded = excludedRows.find(function (e) { return e.날짜 === dateKey; });
  var settings = readSettings_();
  var data = rosterData_();
  var members = markLongAbsent(rosterAt(data, classKey, rosterDate, dateKey), data.attendance, excludedMap_(excludedRows),
    settings.시작주일, dateKey, settings.장기결석기준);
  // 예외인정한 줄은 화면에서 '결석+사유+예외'로 다루므로 상태를 결석으로 내려보낸다. 예외횟수는 이 날짜를 뺀 올해 횟수.
  var counts = exceptionCounts_(data.attendance, settings.시작주일, dateKey);
  members = members.map(function (m) {
    return Object.assign({}, m, { 상태: m.예외 ? '결석' : m.상태, 예외횟수: counts[m.학생ID] || 0 });
  });
  return {
    반: cls.반,
    담당교사: cls.담당교사,
    날짜: dateKey,
    excluded: excluded ? excluded.사유 : null,
    members: addDisplayNames(members),
  };
}

// { 학생ID: 학년도 시작 주일부터 올해 예외인정 수 }. skipDate의 기록은 뺀다 (그 날짜는 지금 고치는 중이므로).
function exceptionCounts_(attendance, startSunday, skipDate) {
  var counts = {};
  attendance.forEach(function (a) {
    if (a.예외 === '예외' && a.날짜 >= startSunday && a.날짜 !== skipDate) counts[a.학생ID] = (counts[a.학생ID] || 0) + 1;
  });
  return counts;
}

// 잠금 안에서 표를 새로 읽어, 두 휴대폰이 같은 반을 저장해도 한 학생의 한 주일은 한 줄로 남게 한다.
function saveClassSheet(token, classKey, dateKey, entries) {
  requireMember_(token);
  var result = withLock_(function () {
    findClass_(classKey);
    var rosterDate = rosterDateFor_(token, dateKey);
    var data = rosterData_();
    var savedAt = nowStamp_();
    var plan = planSave({
      dateKey: dateKey,
      classKey: classKey,
      roster: addDisplayNames(rosterAt(data, classKey, rosterDate, dateKey)),
      exceptionCounts: exceptionCounts_(data.attendance, readSettings_().시작주일, dateKey),
      existing: data.attendance.filter(function (a) { return a.날짜 === dateKey; }),
      entries: entries || [],
      savedAt: savedAt,
    });
    if (plan.errors.length) throw new Error(plan.errors.join('\n'));
    if (plan.updates.length) updateRows_('출석', plan.updates);
    if (plan.inserts.length) appendRows_('출석', plan.inserts);
    if (plan.exceptionEvents.length) {
      appendRows_('변경이력', plan.exceptionEvents.map(function (ev) {
        return { 처리일시: savedAt, 학생ID: ev.학생ID, 이름: ev.이름, 종류: ev.종류, 이전: '', 이후: dateKey, 적용주일: dateKey, 처리자: '담임' };
      }));
    }
    return { saved: plan.saved, savedAt: savedAt };
  });
  clearDashCache_();
  return result;
}

// 담임이 출석 화면에서 새 친구를 그 주일부터 명단에 넣는다. 학년이 정해진 반은 반의 학년을 쓴다.
function addNewFriend(token, classKey, dateKey, name, grade) {
  requireMember_(token);
  var result = withLock_(function () {
    var cls = findClass_(classKey);
    var settings = readSettings_();
    var errors = validateNewFriend({
      cls: cls, dateKey: dateKey, name: name, grade: grade,
      startSunday: settings.시작주일, today: todayKey_(),
    });
    if (errors.length) throw new Error(errors.join('\n'));
    var clean = cleanName_(name);
    var id = nextPersonId(readTable_('학생'), 'S');
    appendRows_('학생', [{
      학생ID: id, 구분: '학생', 이름: clean, 학년: cls.학년 || grade, 반: classKey, 뺀주일: '', 등록일: dateKey,
    }]);
    appendRows_('변경이력', [{
      처리일시: nowStamp_(), 학생ID: id, 이름: clean, 종류: '새친구추가', 이전: '', 이후: classKey,
      적용주일: dateKey, 처리자: '담임',
    }]);
    return { 학생ID: id, 이름: clean };
  });
  clearDashCache_();
  return result;
}

// ── 행정팀 전체 반 출석 체크 ─────────────────────────
// 열람용·관리자 비밀번호가 있어야 쓴다. 미입력인 사람에게 출석만 더한다. 담임이 저장한 기록은 바꾸지 않는다(반 출석부 우선).

function allRosters_(data, classes, rosterDate, dateKey) {
  return classes.map(function (c) { return { cls: c, members: rosterAt(data, c.반, rosterDate, dateKey) }; });
}

function getAllClassesSheet(token, dateKey) {
  if (!isViewerToken_(token)) throw new Error(RELOGIN_MESSAGE);
  var rosterDate = rosterDateFor_(token, dateKey);
  var excludedRows = excludedWeeks_();
  var excluded = excludedRows.find(function (e) { return e.날짜 === dateKey; });
  var settings = readSettings_();
  var data = rosterData_();
  var classes = allRosters_(data, sortedClasses_(), rosterDate, dateKey).map(function (r) {
    var members = markLongAbsent(r.members, data.attendance, excludedMap_(excludedRows), settings.시작주일, dateKey, settings.장기결석기준);
    return {
      반: r.cls.반, 반이름: r.cls.반이름, 학년: r.cls.학년, 담당교사: r.cls.담당교사, 구분: r.cls.구분,
      members: addDisplayNames(members).map(function (m) {
        return { 학생ID: m.학생ID, 이름: m.이름, 표시이름: m.표시이름, 구분: m.구분, 장기결석: m.장기결석, 상태: m.상태 };
      }),
    };
  });
  return { 날짜: dateKey, excluded: excluded ? excluded.사유 : null, classes: classes };
}

function saveBulkAttendance(token, dateKey, ids) {
  if (!isViewerToken_(token)) throw new Error(RELOGIN_MESSAGE);
  var result = withLock_(function () {
    var rosterDate = rosterDateFor_(token, dateKey);
    var data = rosterData_();
    var classOf = {};
    allRosters_(data, sortedClasses_(), rosterDate, dateKey).forEach(function (r) {
      r.members.forEach(function (m) {
        if (!classOf[m.학생ID]) classOf[m.학생ID] = { 반: r.cls.반, 이름: m.이름, 구분: m.구분 };
      });
    });
    var savedAt = nowStamp_();
    var plan = planBulkPresent({
      dateKey: dateKey, classOf: classOf, ids: ids || [], savedAt: savedAt,
      existing: data.attendance.filter(function (a) { return a.날짜 === dateKey; }),
    });
    if (plan.errors.length) throw new Error(plan.errors.join('\n'));
    if (plan.updates.length) updateRows_('출석', plan.updates);
    if (plan.inserts.length) appendRows_('출석', plan.inserts);
    return { saved: plan.saved, skipped: plan.skipped, savedAt: savedAt };
  });
  clearDashCache_();
  return result;
}

// ── 대시보드 (reference 모양) ────────────────────────
// 올해 데이터를 한 번에 보내고 계산은 화면(DashCalc.html)에서 한다. 관리자·열람 열쇠가 있어야 하고, 결석 사유는 넣지 않는다.

function getDashboardData(token) {
  if (!isViewerToken_(token)) throw new Error(RELOGIN_MESSAGE);
  return dashboardDataCached_();
}

// 출석 체크 화면의 "우리 반 출석 기록". 첫 화면 비밀번호면 되고, 그 주일 그 반 학생 기록만 보낸다.
function getClassHistory(token, classKey, dateKey) {
  requireMember_(token);
  findClass_(classKey);
  checkSunday_(dateKey);
  return classHistoryOf(dashboardDataCached_(), classKey, dateKey);
}

// 올해 대시보드 데이터 (서버에 5분 기억). 열쇠 확인은 부르는 쪽에서 한다.
function dashboardDataCached_() {
  var gen = dashGen_();
  var cached = readDashCache_(gen);
  if (cached) return cached;
  var data = buildDashboardData({
    settings: readSettings_(),
    endSunday: defaultSunday(todayKey_()),
    stamp: nowStamp_(),
    classes: readTable_('반'),
    students: readTable_('학생'),
    history: readTable_('변경이력'),
    attendance: readTable_('출석'),
    excluded: excludedWeeks_(),
  });
  writeDashCache_(gen, JSON.stringify(data));
  return data;
}

// 결석 사유는 관리자·열람 열쇠를 서버에서 확인한 뒤에만 보낸다.
function getAbsenceReasons(token) {
  if (!isViewerToken_(token)) throw new Error(RELOGIN_MESSAGE);
  return buildAbsenceReasons(readTable_('학생'), readTable_('출석'), readSettings_().시작주일);
}

// ═══ AdminApi.gs ═══
// 관리자 화면(?page=admin)이 부르는 서버 함수. 모두 맨 먼저 관리자 열쇠를 확인한다.
// 쓰기는 잠금 안에서 표를 새로 읽어 하고, 대시보드 기억은 잠금이 끝난 뒤에 지운다.
// 판단 규칙(이동 계획, 사람 검사)은 Rules.gs에 두고 여기서는 읽고 쓰기만 한다.

var ADMIN_DATE_MESSAGE = '학년도 안의 주일을 골라 주세요';

function requireAdmin_(token) {
  if (!isAdminToken_(token)) throw new Error(RELOGIN_MESSAGE);
}

// 날짜 인자는 모두 학년도 안의 지난(또는 이번) 주일이어야 한다.
// 명단을 교체한 직후 아직 오지 않은 시작주일은, 그날 자체만 고를 수 있다.
function requireSunday_(dateKey) {
  var start = readSettings_().시작주일;
  if (isSundayKey(dateKey) && dateKey === start) return;
  if (validateSunday(dateKey, readSettings_().시작주일, todayKey_())) throw new Error(ADMIN_DATE_MESSAGE);
}

// 예외주차는 앞으로 올 주일도 미리 넣을 수 있다 (시작주일 이후의 주일이면 됨).
function requireYearSunday_(dateKey) {
  if (!isSundayKey(dateKey) || dateKey < readSettings_().시작주일) throw new Error(ADMIN_DATE_MESSAGE);
}

// 마지막 소속 변경보다 앞 주일로 옮기거나 빼거나 다시 넣으면 그 사이 소속을 되돌려 셀 수 없으므로 막는다.
function requireAfterLastChange_(person, dateKey) {
  var last = lastMembershipChange(readTable_('변경이력'), person.학생ID);
  if (last && dateKey < last) {
    var name = displayNameMap(readTable_('학생'))[person.학생ID] || person.이름;
    throw new Error(name + '은 ' + monthDayLabel_(last) + ' 주일에 마지막으로 바뀌었어요. 그날이나 그 뒤 주일을 골라 주세요');
  }
}

function findPerson_(id) {
  var found = readTable_('학생').find(function (s) { return s.학생ID === id; });
  if (!found) throw new Error('없는 사람이에요. 화면을 새로 불러 주세요.');
  return found;
}

function adminHistory_(person, kind, before, after, dateKey) {
  appendRows_('변경이력', [{
    처리일시: nowStamp_(), 학생ID: person.학생ID, 이름: person.이름, 종류: kind, 이전: before, 이후: after,
    적용주일: dateKey, 처리자: '관리자',
  }]);
}

// 잠금 안에서 일하고, 잠금 밖에서 대시보드 기억을 지운다. 중간에 멈춰도 일부가 쓰였을 수 있으므로 늘 지운다.
function adminWrite_(token, fn) {
  requireAdmin_(token);
  try {
    return withLock_(fn);
  } finally {
    clearDashCache_();
  }
}

// ── 명단 ─────────────────────────────────────────────

// 학년도 주일 목록. 시작주일이 아직 안 왔으면 그날 하나만 준다 (새 명단을 바로 다듬을 수 있게).
function adminSundays_(start, sunday) {
  if (isSundayKey(start) && start > sunday) return [start];
  return sundaysBetween(start, sunday);
}

// 반, 사람(뺀 사람 포함), 예외주차, 설정, 학년도 주일 목록. 장기결석은 최근 주일까지 넣어 센다.
function getAdminData(token) {
  requireAdmin_(token);
  var settings = readSettings_();
  var sunday = defaultSunday(todayKey_());
  var students = readTable_('학생');
  var excluded = excludedWeeks_();
  var names = displayNameMap(students);
  var marked = markLongAbsent(students, readTable_('출석'), excludedMap_(excluded),
    settings.시작주일, addWeeks(sunday, 1), settings.장기결석기준);
  return {
    학년도: settings.학년도,
    시작주일: settings.시작주일,
    기준: { 장기결석: settings.장기결석기준, 등반: settings.등반기준 },
    defaultSunday: sunday,
    sundays: adminSundays_(settings.시작주일, sunday),
    upcomingSundays: sundaysBetween(addWeeks(sunday, 1), addWeeks(sunday, 26)),
    classes: sortedClasses_(),
    people: marked.map(function (s) {
      return {
        학생ID: s.학생ID, 구분: s.구분, 이름: s.이름, 표시이름: names[s.학생ID] || s.이름,
        학년: s.학년, 반: s.반, 뺀주일: s.뺀주일, 장기결석: s.장기결석,
      };
    }),
    excluded: excluded,
  };
}

// person = { 구분, 이름, 학년, 반 }. 담임교사면 그 반 담당교사도 이 사람으로 바꾼다.
function adminAddPerson(token, person, dateKey) {
  return adminWrite_(token, function () {
    person = person || {};
    requireSunday_(dateKey);
    var cls = findClass_(person.반);
    var errors = validateAdminPerson({ cls: cls, 구분: person.구분, 이름: person.이름, 학년: person.학년 });
    if (errors.length) throw new Error(errors.join('\n'));
    var row = {
      학생ID: nextPersonId(readTable_('학생'), PERSON_PREFIX[person.구분]),
      구분: person.구분, 이름: cleanName_(person.이름), 학년: personGrade_(person.구분, cls, person.학년),
      반: cls.반, 뺀주일: '', 등록일: dateKey,
    };
    // 변경이력을 먼저 쓴다. 중간에 멈춰도 쓰이지 않은 이력은 소속을 바꾸지 않는다.
    adminHistory_(row, '등록', '', cls.반, dateKey);
    appendRows_('학생', [row]);
    if (row.구분 === TEACHER_KIND) {
      var classRow = readTable_('반').find(function (c) { return c.반 === cls.반; });
      updateRows_('반', [Object.assign({}, classRow, { 담당교사: row.이름 })]);
    }
    return { 학생ID: row.학생ID };
  });
}

function adminMovePerson(token, id, classKey, dateKey) {
  return adminWrite_(token, function () {
    requireSunday_(dateKey);
    var person = findPerson_(id);
    findClass_(classKey);
    requireAfterLastChange_(person, dateKey);
    var classRows = readTable_('반');
    var plan = planMove({
      person: person,
      target: classRows.find(function (c) { return c.반 === classKey; }),
      classRows: classRows,
      dateKey: dateKey,
      stamp: nowStamp_(),
    });
    if (plan.errors.length) throw new Error(plan.errors.join('\n'));
    // 변경이력을 먼저 쓴다. 학생 표를 먼저 고치고 멈추면 지난 주 소속이 바뀌어 보인다.
    appendRows_('변경이력', [plan.history]);
    updateRows_('학생', [plan.student]);
    if (plan.classUpdates.length) updateRows_('반', plan.classUpdates);
    return { 학생ID: id };
  });
}

function adminRemovePerson(token, id, dateKey) {
  return adminWrite_(token, function () {
    requireSunday_(dateKey);
    var person = findPerson_(id);
    if (person.뺀주일) throw new Error('이미 명단에서 빠져 있어요');
    requireAfterLastChange_(person, dateKey);
    adminHistory_(person, '빼기', '', '', dateKey);
    updateRows_('학생', [Object.assign({}, person, { 뺀주일: dateKey })]);
    return { 학생ID: id };
  });
}

function adminRestorePerson(token, id, dateKey) {
  return adminWrite_(token, function () {
    requireSunday_(dateKey);
    var person = findPerson_(id);
    if (!person.뺀주일) throw new Error('명단에 있는 사람이에요');
    requireAfterLastChange_(person, dateKey);
    adminHistory_(person, '다시넣기', '', '', dateKey);
    updateRows_('학생', [Object.assign({}, person, { 뺀주일: '' })]);
    return { 학생ID: id };
  });
}

// 학생 탭의 이름만 고친다. 지난 출석 줄의 이름은 그날 기록이므로 그대로 둔다.
function adminRenamePerson(token, id, name) {
  return adminWrite_(token, function () {
    var clean = cleanName_(name);
    if (clean.length < 1 || clean.length > NAME_MAX) throw new Error('이름을 1~20글자로 넣어 주세요');
    var person = findPerson_(id);
    if (person.이름 === clean) return { 학생ID: id, 이름: clean };
    adminHistory_(Object.assign({}, person, { 이름: clean }), '이름고치기', person.이름, clean, defaultSunday(todayKey_()));
    updateRows_('학생', [Object.assign({}, person, { 이름: clean })]);
    return { 학생ID: id, 이름: clean };
  });
}

// ── 예외인정 ─────────────────────────────────────────

// 학년도 안의 결석·예외인정 줄 전부(사유 없는 결석 포함, 최근 날짜부터)와 사람별 인정 횟수
function getExceptionData(token) {
  requireAdmin_(token);
  var start = readSettings_().시작주일;
  var students = readTable_('학생');
  var nameById = {};
  students.forEach(function (s) { nameById[s.학생ID] = s.이름; });
  var display = displayNameMap(students);
  var counts = {};
  var items = readTable_('출석')
    .filter(function (a) { return a.날짜 >= start && (a.상태 === '결석' || a.예외 === '예외'); })
    .sort(function (a, b) { return compareText_(b.날짜, a.날짜) || compareText_(a.학생ID, b.학생ID); })
    .map(function (a) {
      var exception = a.예외 === '예외';
      if (exception) counts[a.학생ID] = (counts[a.학생ID] || 0) + 1;
      return {
        날짜: a.날짜, 학생ID: a.학생ID, 이름: nameById[a.학생ID] || a.이름, 표시이름: display[a.학생ID] || a.이름,
        반: a.반, 사유: a.사유 || '', 예외: exception,
      };
    });
  return { items: items, counts: counts };
}

// 결석 하나를 예외인정(출석으로 셈)하거나 취소한다. 한 사람당 학년도 2번까지.
function setException(token, id, dateKey, on) {
  return adminWrite_(token, function () {
    requireSunday_(dateKey);
    var attendance = readTable_('출석');
    var rec = attendance.find(function (a) { return a.학생ID === id && a.날짜 === dateKey; });
    if (!rec) throw new Error('출석 기록이 없어요');
    var students = readTable_('학생');
    var person = students.find(function (s) { return s.학생ID === id; }) || { 학생ID: id, 이름: rec.이름 };
    if (on) {
      if (rec.상태 !== '결석' || rec.예외 === '예외') throw new Error('결석 기록만 인정할 수 있어요');
      if (exceptionCount(attendance, id, readSettings_().시작주일) >= EXCEPTION_MAX) {
        throw new Error((displayNameMap(students)[id] || person.이름) + '은 이미 2번 인정했어요');
      }
      updateRows_('출석', [Object.assign({}, rec, { 상태: '출석', 예외: '예외' })]);
      adminHistory_(person, '예외인정', '', dateKey, dateKey);
    } else {
      if (rec.예외 !== '예외') throw new Error('예외인정한 기록이 아니에요');
      updateRows_('출석', [Object.assign({}, rec, { 상태: '결석', 예외: '' })]);
      adminHistory_(person, '예외취소', '', dateKey, dateKey);
    }
    return { 학생ID: id, 날짜: dateKey, 예외: !!on };
  });
}

// ── 예외주차 (집계 제외 주) ──────────────────────────

// 이미 있는 주일이면 사유만 바꾼다.
function addExcludedWeek(token, dateKey, reason) {
  return adminWrite_(token, function () {
    requireYearSunday_(dateKey);
    var text = normalizeCell(reason);
    var found = readTable_('집계제외주').find(function (e) { return e.날짜 === dateKey; });
    if (found) updateRows_('집계제외주', [Object.assign({}, found, { 사유: text })]);
    else appendRows_('집계제외주', [{ 날짜: dateKey, 사유: text }]);
    return { 날짜: dateKey, 사유: text };
  });
}

function removeExcludedWeek(token, dateKey) {
  return adminWrite_(token, function () {
    requireYearSunday_(dateKey);
    var rows = readTable_('집계제외주')
      .filter(function (e) { return e.날짜 === dateKey; })
      .map(function (e) { return e._row; });
    if (rows.length) deleteRows_('집계제외주', rows);
    return { 날짜: dateKey };
  });
}

// ── 명단 교체 (새 학년도 엑셀) ───────────────────────

var ARCHIVE_FAIL_MESSAGE = '보관 파일을 만들지 못해서 교체를 멈췄어요. 아무것도 바뀌지 않았어요.';
var EMPTY_ROSTER_MESSAGE = '명단에 사람이 없어요';
var REPLACE_TABS = ['반', '학생', '변경이력', '출석', '집계제외주', '설정'];

// rows = 화면이 엑셀에서 읽은 줄({ 구분, 이름, 학년, 반, 담당교사, _row }), settings = { 학년도, 시작주일 }.
// 새 학년도는 앞으로 올 수 있으므로 시작주일은 주일인지만 본다.
function checkRoster_(rows, settings) {
  rows = rows || [];
  settings = settings || {};
  var year = normalizeCell(settings.학년도);
  var start = normalizeCell(settings.시작주일);
  var errors = [];
  if (!/^\d{4}$/.test(year)) errors.push('학년도를 4자리로 넣어 주세요');
  if (!isSundayKey(start)) errors.push('시작주일은 주일 날짜로 골라 주세요');
  if (!rows.length) return { errors: errors.concat([EMPTY_ROSTER_MESSAGE]), year: year, start: start, built: null };
  var headerErrors = validateRosterHeader(Object.keys(rows[0]));
  if (headerErrors.length) return { errors: errors.concat(headerErrors), year: year, start: start, built: null };
  var built = buildRoster(rows, start, nowStamp_());
  errors = errors.concat(built.errors);
  // 빈 명단으로 지금 자료를 지우지 않게 막는다 (담임교사는 엑셀 줄이 아니라 담당교사 열에서 생김).
  if (!built.errors.length && !built.students.some(function (s) { return s.구분 !== TEACHER_KIND; })) errors.push(EMPTY_ROSTER_MESSAGE);
  return { errors: errors, year: year, start: start, built: built };
}

function rosterCounts_(built) {
  var counts = { 학생: 0, 행정교사: 0, 담임교사: 0, 반: built ? built.classes.length : 0 };
  if (built) built.students.forEach(function (s) { counts[s.구분] += 1; });
  return counts;
}

// 검사만 하고 아무것도 쓰지 않는다.
function previewRoster(token, rows, settings) {
  requireAdmin_(token);
  var checked = checkRoster_(rows, settings);
  return { errors: checked.errors, counts: rosterCounts_(checked.errors.length ? null : checked.built) };
}

// 지금 파일을 "<지금 학년도> 출석부(보관)"으로 복사한 뒤에만 비우고 새 명단을 넣는다.
// 탭이 빠졌거나 복사가 실패하면 아무것도 쓰지 않고 멈춘다. 복사 뒤 쓰다가 멈추면 보관 파일 주소를 알려 준다.
function replaceRoster(token, rows, settings) {
  return adminWrite_(token, function () {
    var checked = checkRoster_(rows, settings);
    if (checked.errors.length) throw new Error(errorSummary_(checked.errors));
    // 탭이 없으면 여기서 오류가 나서 복사도 쓰기도 하지 않는다.
    REPLACE_TABS.forEach(function (name) { readHeader_(name); });
    var archiveUrl;
    try {
      archiveUrl = copySpreadsheet_(readSettings_().학년도 + ' 출석부(보관)');
    } catch (e) {
      throw new Error(ARCHIVE_FAIL_MESSAGE);
    }
    try {
      replaceRows_('반', checked.built.classes);
      replaceRows_('학생', checked.built.students);
      replaceRows_('변경이력', checked.built.history);
      replaceRows_('출석', []);
      replaceRows_('집계제외주', []);
      writeSettings_({ 학년도: checked.year, 시작주일: checked.start });
    } catch (e) {
      throw new Error('명단 교체가 중간에 멈췄어요. 이전 자료는 보관 파일에 있어요: ' + archiveUrl);
    }
    return { archiveUrl: archiveUrl, counts: rosterCounts_(checked.built) };
  });
}

// ═══ BoardApi.gs ═══
// 게시판 서버 함수. 첫 화면 비밀번호가 있으면 누구나 읽고 쓴다. 글은 쓴 휴대폰이나 관리자가 고치고, 지우기는 관리자만 한다.
// 글쓴 휴대폰은 화면이 만든 기기 번호(deviceKey)로 알아본다. 시트에는 번호 대신 서명(작성키)만 적는다.
// 사진은 화면에서 줄여(큰 사진 1600px, 작은 사진 480px JPEG) base64로 보내고, 서버는 드라이브 폴더에 둔다.
// 사진 주소를 공개하지 않고 getBoardPhotos로 비밀번호를 확인한 뒤에만 내려보낸다.
// 첨부 파일(PDF·워드·한글·HTML 등)도 같은 폴더에 두고 getBoardFile로 내려보낸다. 종류는 확장자로 서버가 정한다.
// HTML은 화면이 막아 둔 틀(sandbox iframe) 안에서만 미리 보여 준다.
//
// 빠르게: 글 목록은 서버에 10분 기억하고(쓰면 바로 지움), 작은 사진은 6시간 기억한다.
// 사진은 여러 장을 한 번에 받는다(서버를 부를 때마다 1~2초씩 걸리기 때문).

var PHOTO_MAX_CHARS = { full: 2000000, thumb: 150000 };
var BOARD_FILE_KINDS_TEXT = 'PDF, 워드, 한글(hwp·hwpx 등), 엑셀, 파워포인트, txt, HTML';
// 한 번에 올리는 첨부 파일 합계 (base64 글자). 구글 서버가 한 번에 받는 크기 안에 들게.
var FILE_UPLOAD_MAX_CHARS = 28000000;
var PHOTO_CACHE_SECONDS = 21600;
var PHOTO_CACHE_MAX = 95000;
var PHOTO_BATCH_MAX = 30;
var BOARD_CACHE_KEY = 'board.v1';
var BOARD_GEN_KEY = 'board.gen';
var BOARD_CACHE_SECONDS = 600;
var BOARD_UPGRADE_MESSAGE = "게시판을 쓰려면 구글 시트에서 '출석부 → 시트 처음 만들기'를 한 번 눌러 주세요.";

function boardGen_() {
  var gen = safeCacheGet_(BOARD_GEN_KEY);
  if (gen) return gen;
  gen = newToken_();
  safeCachePut_(BOARD_GEN_KEY, gen, PHOTO_CACHE_SECONDS);
  return gen;
}

function clearBoardCache_() {
  safeCachePut_(BOARD_GEN_KEY, newToken_(), PHOTO_CACHE_SECONDS);
}

// 글 줄들(읽기 전용). 기억이 있으면 시트를 읽지 않는다.
function boardRowsCached_() {
  var key = BOARD_CACHE_KEY + '.' + boardGen_();
  var cached = safeCacheGet_(key);
  if (cached) {
    try { return JSON.parse(cached); } catch (e) { /* 시트에서 다시 읽는다 */ }
  }
  var rows = readTable_('게시글');
  var json = JSON.stringify(rows);
  if (json.length <= PHOTO_CACHE_MAX) safeCachePut_(key, json, BOARD_CACHE_SECONDS);
  return rows;
}

// 기기 번호 → 시트에 적을 서명. 번호가 이상하면 ''.
function writerKey_(deviceKey) {
  var key = String(deviceKey || '');
  if (!/^[A-Za-z0-9_-]{16,64}$/.test(key)) return '';
  return sign_('device|' + key, tokenSecret_(true));
}

function canEditPost_(row, writer, admin) {
  return admin || (!!writer && row.작성키 === writer);
}

function getBoardData(token, deviceKey) {
  requireMember_(token);
  var admin = isAdminToken_(token);
  var writer = writerKey_(deviceKey);
  var posts = boardRowsCached_()
    .slice()
    .sort(function (a, b) { return compareText_(b.작성일시, a.작성일시) || (b._row - a._row); })
    .map(function (r) {
      return {
        글ID: r.글ID, 구분: postKind(r), 작성자: r.작성자 || '', 제목: r.제목, 내용: r.내용,
        사진: parsePhotos(r.사진), 파일: parseFiles(r.파일), 작성일시: r.작성일시, 고친일시: r.고친일시,
        canEdit: canEditPost_(r, writer, admin),
      };
    });
  return { posts: posts, isAdmin: admin };
}

// ids의 사진을 한 번에 { id: data URL }로. 게시판 글에 붙은 사진만 내려보낸다.
function getBoardPhotos(token, ids) {
  requireMember_(token);
  var list = (ids || []).map(String).slice(0, PHOTO_BATCH_MAX);
  var known = {};
  boardRowsCached_().forEach(function (r) {
    parsePhotos(r.사진).forEach(function (p) { known[p.full] = true; known[p.thumb] = true; });
  });
  var out = {};
  list.forEach(function (id) {
    if (!known[id] || out[id]) return;
    var cached = safeCacheGet_('photo:' + id);
    if (cached) { out[id] = cached; return; }
    try {
      var photo = readPhoto_(id);
      var url = 'data:' + photo.mime + ';base64,' + photo.data;
      if (url.length <= PHOTO_CACHE_MAX) safeCachePut_('photo:' + id, url, PHOTO_CACHE_SECONDS);
      out[id] = url;
    } catch (e) { /* 지워진 사진은 빼고 보낸다 */ }
  });
  return out;
}

// 첨부 파일 하나 내려받기 → { name, mime, data(base64) }
function getBoardFile(token, fileId) {
  requireMember_(token);
  var id = String(fileId || '');
  var found = null;
  boardRowsCached_().some(function (r) {
    found = parseFiles(r.파일).find(function (f) { return f.id === id; }) || null;
    return !!found;
  });
  if (!id || !found) throw new Error('파일을 찾을 수 없어요. 지워졌을 수 있어요.');
  var file;
  try { file = readPhoto_(id); } catch (e) { throw new Error('파일을 찾을 수 없어요. 지워졌을 수 있어요.'); }
  var ext = boardFileType(found.name);
  return { name: found.name, mime: ext ? BOARD_FILE_TYPES[ext] : file.mime, data: file.data };
}

// 올릴 첨부 파일 확인 → [{ name, ext, data }]
function checkUploadFiles_(list) {
  var total = 0;
  return list.map(function (f) {
    var name = cleanName_(f && f.name).replace(/[\/:*?"<>|]/g, '_');
    var ext = boardFileType(name);
    if (!ext) throw new Error((name || '파일') + ': ' + BOARD_FILE_KINDS_TEXT + ' 파일만 올릴 수 있어요.');
    if (name.length > BOARD_LIMITS.fileName) throw new Error('파일 이름은 ' + BOARD_LIMITS.fileName + '자까지예요.');
    var data = String(f.data || '');
    if (!data || !/^[A-Za-z0-9+/=]+$/.test(data)) throw new Error(name + ': 파일을 읽지 못했어요.');
    var bytes = Math.floor(data.length * 3 / 4);
    if (bytes > BOARD_LIMITS.fileBytes) throw new Error(name + ': 파일 하나는 10MB까지예요.');
    total += data.length;
    if (total > FILE_UPLOAD_MAX_CHARS) throw new Error('한 번에 올리는 파일이 너무 커요. 합쳐서 20MB까지 올려 주세요.');
    return { name: name, ext: ext, data: data, size: bytes };
  });
}

function checkPhotoData_(text, max) {
  var data = String(text || '');
  if (!data || data.length > max || !/^[A-Za-z0-9+/=]+$/.test(data)) throw new Error('사진을 읽지 못했어요. 다른 사진으로 해 주세요.');
  return data;
}

function trashPhotos_(p) {
  trashPhoto_(p.full);
  if (p.thumb !== p.full) trashPhoto_(p.thumb);
}

// post = { 글ID(고칠 때), 구분, 작성자, 제목, 내용, keep: [{full, thumb}] 남길 사진, add: [{full, thumb}] 새 사진(base64),
//          keepFiles: [파일ID] 남길 파일, addFiles: [{ name, data(base64) }] 새 파일 }
function saveBoardPost(token, post, deviceKey) {
  requireMember_(token);
  var p = post || {};
  var keepIds = (p.keep || []).map(function (k) { return String(k.full); });
  var add = p.add || [];
  var keepFileIds = (p.keepFiles || []).map(String);
  var addFiles = p.addFiles || [];
  var errors = validatePost({
    구분: p.구분, 작성자: p.작성자, 제목: p.제목, 내용: p.내용,
    photoCount: keepIds.length + add.length, fileCount: keepFileIds.length + addFiles.length,
  });
  if (errors.length) throw new Error(errors.join('\n'));
  var uploads = checkUploadFiles_(addFiles);
  var header = readHeader_('게시글');
  if (['구분', '작성자', '파일', '작성키'].some(function (h) { return header.indexOf(h) < 0; })) throw new Error(BOARD_UPGRADE_MESSAGE);
  var writer = writerKey_(deviceKey);
  if (!writer) throw new Error('이 휴대폰을 알아보지 못했어요. 화면을 새로 고친 뒤 다시 해 주세요.');
  var admin = isAdminToken_(token);
  var added = [];
  var addedFiles = [];
  var removed = [];
  var removedFiles = [];
  var result;
  try {
    uploads.forEach(function (f) {
      addedFiles.push({ id: savePhoto_(f.data, BOARD_FILE_TYPES[f.ext], f.name), name: f.name, size: f.size });
    });
    add.forEach(function (a, i) {
      var full = checkPhotoData_(a.full, PHOTO_MAX_CHARS.full);
      var thumb = checkPhotoData_(a.thumb, PHOTO_MAX_CHARS.thumb);
      var name = nowStamp_().replace(/[^0-9]/g, '') + '-' + (i + 1);
      added.push({ full: savePhoto_(full, 'image/jpeg', name + '.jpg'), thumb: savePhoto_(thumb, 'image/jpeg', name + '-small.jpg') });
    });
    result = withLock_(function () {
      var rows = readTable_('게시글');
      var now = nowStamp_();
      var fields = {
        구분: p.구분, 작성자: cleanName_(p.작성자), 제목: String(p.제목).trim(),
        내용: String(p.내용 || '').replace(/\r\n/g, '\n'),
      };
      if (!p.글ID) {
        var id = nextRowId(rows, '글ID', 'P');
        appendRows_('게시글', [Object.assign({ 글ID: id, 사진: photosText(added), 파일: filesText(addedFiles), 작성일시: now, 고친일시: '', 작성키: writer }, fields)]);
        return { 글ID: id };
      }
      var row = rows.find(function (r) { return r.글ID === p.글ID; });
      if (!row) throw new Error('지워진 글이에요.');
      if (!canEditPost_(row, writer, admin)) throw new Error('글을 쓴 휴대폰이나 관리자만 고칠 수 있어요.');
      var old = parsePhotos(row.사진);
      var kept = old.filter(function (o) { return keepIds.indexOf(o.full) >= 0; });
      removed = old.filter(function (o) { return keepIds.indexOf(o.full) < 0; });
      var oldFiles = parseFiles(row.파일);
      var keptFiles = oldFiles.filter(function (f) { return keepFileIds.indexOf(f.id) >= 0; });
      removedFiles = oldFiles.filter(function (f) { return keepFileIds.indexOf(f.id) < 0; });
      updateRows_('게시글', [Object.assign({}, row, fields, {
        사진: photosText(kept.concat(added)), 파일: filesText(keptFiles.concat(addedFiles)), 고친일시: now,
      })]);
      return { 글ID: row.글ID };
    });
  } catch (e) {
    added.forEach(trashPhotos_);
    addedFiles.forEach(function (f) { trashPhoto_(f.id); });
    throw e;
  }
  clearBoardCache_();
  removed.forEach(trashPhotos_);
  removedFiles.forEach(function (f) { trashPhoto_(f.id); });
  return result;
}

// 글 지우기는 관리자만 (2026-11-30 사용자 결정). 사진·파일도 휴지통으로.
function deleteBoardPost(token, postId) {
  if (!isAdminToken_(token)) throw new Error('글은 관리자만 지울 수 있어요.');
  var gone = withLock_(function () {
    var row = readTable_('게시글').find(function (r) { return r.글ID === postId; });
    if (!row) return { photos: [], files: [] };
    deleteRows_('게시글', [row._row]);
    return { photos: parsePhotos(row.사진), files: parseFiles(row.파일) };
  });
  clearBoardCache_();
  gone.photos.forEach(trashPhotos_);
  gone.files.forEach(function (f) { trashPhoto_(f.id); });
  return { ok: true };
}

// ═══ Setup.gs ═══
// 시트 준비, 명단 가져오기, 테스트 데이터 넣기. 시트 메뉴 "출석부"에서 부른다.

var TEST_DATA_SEED = 20261024;

// 명단 줄로 반·학생·변경이력을 새로 채우고 출석 기록을 비운다. 집계제외주는 그대로 둔다.
function importRoster_(rows) {
  var result = withLock_(function () {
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
  clearDashCache_();
  return result;
}

// 오늘 기준 지난 8주의 가짜 데이터로 모든 탭을 덮어쓴다.
function loadTestData_() {
  var result = withLock_(function () {
    var d = buildTestData(defaultSunday(todayKey_()), 8, TEST_DATA_SEED);
    writeSettings_(d.settings);
    replaceRows_('반', d.classes);
    replaceRows_('학생', d.students);
    replaceRows_('변경이력', d.history);
    replaceRows_('출석', d.attendance);
    replaceRows_('집계제외주', d.excluded);
    return { students: d.students.length, attendance: d.attendance.length };
  });
  clearDashCache_();
  return result;
}

// 이미 있는 탭에 빠진 열 이름을 1행 맨 끝에 덧붙인다. 덧붙인 열 이름을 돌려준다.
// 예전 버전으로 만든 시트에 새 열(예: 출석 탭의 예외)을 더할 때 쓴다.
function addMissingColumns_(sheet, headers) {
  var lastCol = sheet.getLastColumn();
  var have = lastCol === 0 ? [] : sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(normalizeCell);
  var added = [];
  headers.forEach(function (h) {
    if (have.indexOf(h) >= 0) return;
    var col = lastCol + added.length + 1;
    sheet.getRange(1, col, sheet.getMaxRows(), 1).setNumberFormat('@');
    sheet.getRange(1, col).setValue(h).setFontWeight('bold');
    added.push(h);
  });
  return added;
}

// 없는 탭만 만들고 열 이름을 쓴다. 이미 있는 데이터는 건드리지 않는다. 있는 탭에 빠진 열은 덧붙인다. 알릴 말을 돌려준다.
function setupSheets_() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  ss.setSpreadsheetTimeZone('Asia/Seoul');
  var notes = [];
  Object.keys(TABLES).forEach(function (name) {
    var existing = ss.getSheetByName(name);
    if (existing) {
      var added = addMissingColumns_(existing, TABLES[name]);
      if (added.length) notes.push("'" + name + "' 탭에 " + added.join(', ') + ' 열을 더했어요.');
      return;
    }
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
    writeSettings_({ 학년도: year, 시작주일: sundaysBetween(year + '-01-01', year + '-01-07')[0], 장기결석기준: 4, 등반기준: 3 });
  }
  var warnings = notes;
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

// ═══ Router.gs ═══
// JSON 창구 (PWA용). 화면 파일은 GitHub Pages에 두고, 서버는 이 창구로 데이터만 주고받는다.
// 요청: POST 본문(text/plain, CORS 사전 확인을 피하려고) = {"action":"getAppInfo","args":[열쇠, ...]}
//       또는 GET ?action=getAppInfo&args=["열쇠"] (args는 JSON 배열 글자)
// 응답: {"ok":true,"result":…} 또는 {"ok":false,"error":"알기 쉬운 문구"}
// 부를 수 있는 함수는 아래 목록뿐이다. 각 함수는 지금처럼 스스로 열쇠(비밀번호)를 확인한다.
// action이 없으면 doGet은 예전처럼 화면을 그린다(선생님들이 쓰는 기존 링크).

var API_ACTIONS = [
  'adminLogin',
  'getAppInfo', 'getClassSheet', 'saveClassSheet', 'addNewFriend', 'getClassHistory', 'getClassPreview', 'clearPractice',
  'getAllClassesSheet', 'saveBulkAttendance',
  'getDashboardData', 'getAbsenceReasons',
  'getAdminData', 'adminAddPerson', 'adminMovePerson', 'adminRemovePerson', 'adminRestorePerson', 'adminRenamePerson',
  'getExceptionData', 'setException', 'addExcludedWeek', 'removeExcludedWeek', 'previewRoster', 'replaceRoster',
  'getBoardData', 'getBoardPhotos', 'getBoardFile', 'saveBoardPost', 'deleteBoardPost',
];

// action 하나를 실행해 응답 모양으로. 오류는 문구만 돌려준다.
function handleApi_(action, args) {
  try {
    var name = String(action || '');
    if (API_ACTIONS.indexOf(name) < 0) throw new Error('모르는 요청이에요: ' + name);
    var fn = globalThis[name];
    if (typeof fn !== 'function') throw new Error('모르는 요청이에요: ' + name);
    var list = Array.isArray(args) ? args : [];
    var result = fn.apply(null, list);
    return { ok: true, result: result === undefined ? null : result };
  } catch (e) {
    return { ok: false, error: String(e && e.message ? e.message : e) };
  }
}

// POST 본문(JSON 글자) → 응답 모양
function handleApiText_(text) {
  var body;
  try { body = JSON.parse(String(text || '')); } catch (e) { return { ok: false, error: '요청을 읽지 못했어요.' }; }
  if (!body || typeof body !== 'object') return { ok: false, error: '요청을 읽지 못했어요.' };
  return handleApi_(body.action, body.args);
}

function apiOutput_(payload) {
  return ContentService.createTextOutput(JSON.stringify(payload)).setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  return apiOutput_(handleApiText_(e && e.postData ? e.postData.contents : ''));
}

// GET ?action= 요청 (읽기 확인용). 화면은 POST를 쓴다.
function apiGet_(params) {
  var args;
  try { args = JSON.parse(params.args || '[]'); } catch (e) { return apiOutput_({ ok: false, error: '요청을 읽지 못했어요.' }); }
  return apiOutput_(handleApi_(params.action, args));
}

// ═══ Code.gs ═══
// 웹앱 진입점과 시트 메뉴.

var PAGES = ['attendance', 'board', 'dashboard', 'admin'];

// 링크 뒤의 ?page= 값으로 화면을 고른다. 없거나 모르는 값이면 출석 입력.
// ?action= 이 있으면 화면 대신 JSON 창구(Router.gs)로 답한다.
function doGet(e) {
  if (e && e.parameter && e.parameter.action) return apiGet_(e.parameter);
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
