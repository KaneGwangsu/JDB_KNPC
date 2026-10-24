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
