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
    clearDashCache_();
    return { saved: plan.saved, savedAt: savedAt };
  });
}

// ── 대시보드 (reference 모양) ────────────────────────
// 올해 데이터를 한 번에 보내고 계산은 화면(DashCalc.html)에서 한다. 결석 사유는 넣지 않는다.

function getDashboardData() {
  var cached = readDashCache_();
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
  writeDashCache_(JSON.stringify(data));
  return data;
}

// 결석 사유는 관리자 열쇠를 서버에서 확인한 뒤에만 보낸다.
function getAbsenceReasons(token) {
  if (!isAdminToken_(token)) throw new Error('다시 로그인해 주세요');
  return buildAbsenceReasons(readTable_('학생'), readTable_('출석'), readSettings_().시작주일);
}

// ── 대시보드 (옛 화면) ───────────────────────────────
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
