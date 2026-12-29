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
