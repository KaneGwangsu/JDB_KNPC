// 화면이 google.script.run으로 부르는 서버 함수.
// 돌려주는 값에는 글자·숫자·불리언·배열·객체만 담는다 (Date 금지).

function sortedClasses_() {
  return readTable('반')
    .map(function (c) { return { c: c, order: Number(c.순서) || 0 }; })
    .sort(function (a, b) { return a.order - b.order; })
    .map(function (x) {
      return { 반: x.c.반, 학년: x.c.학년, 반이름: x.c.반이름, 담당교사: x.c.담당교사, 구분: x.c.구분 };
    });
}

function excludedWeeks_() {
  return readTable('집계제외주').map(function (r) { return { 날짜: r.날짜, 사유: r.사유 }; });
}

function findClass_(classKey) {
  var found = sortedClasses_().find(function (c) { return c.반 === classKey; });
  if (!found) throw new Error('없는 반이에요. 반을 다시 골라 주세요.');
  return found;
}

function checkSunday_(dateKey) {
  var problem = validateSunday(dateKey, readSettings().시작주일, todayKey());
  if (problem) throw new Error(problem);
}

function rosterData_() {
  return { students: readTable('학생'), history: readTable('변경이력'), attendance: readTable('출석') };
}

function getAppInfo() {
  var settings = readSettings();
  var sunday = defaultSunday(todayKey());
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
  return withLock(function () {
    findClass_(classKey);
    checkSunday_(dateKey);
    var data = rosterData_();
    var savedAt = nowStamp();
    var plan = planSave({
      dateKey: dateKey,
      classKey: classKey,
      roster: rosterAt(data, classKey, dateKey),
      existing: data.attendance.filter(function (a) { return a.날짜 === dateKey; }),
      entries: entries || [],
      savedAt: savedAt,
    });
    if (plan.errors.length) throw new Error(plan.errors.join('\n'));
    if (plan.updates.length) updateRows('출석', plan.updates);
    if (plan.inserts.length) appendRows('출석', plan.inserts);
    if (plan.deletes.length) deleteRows('출석', plan.deletes);
    return { saved: plan.saved, savedAt: savedAt };
  });
}
