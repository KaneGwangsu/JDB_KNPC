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
