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
