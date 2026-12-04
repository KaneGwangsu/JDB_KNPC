# 2단계 대시보드 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 링크만 있으면 누구나 보는 대시보드(요약·출석 인원·출석률·행정팀)와 개인 이력, 관리자 비밀번호로만 보이는 결석 사유를 만든다.

**Architecture:** 1단계 구조를 그대로 잇는다. 대시보드 계산은 새 순수 함수 파일 `Stats.gs`에 두고 Node로 테스트한다. 관리자 로그인은 `Auth.gs`가 맡고, 비밀번호·임시 열쇠 저장은 `Data.gs` 저장소 객체에 메서드를 더해 가짜 저장소로도 테스트한다. 서버가 계산을 끝내 결과만 보내고, 결석 사유는 열쇠가 맞을 때만 서버 응답에 넣는다.

**Tech Stack:** Google Apps Script(V8), HtmlService, Google Sheets, PropertiesService, CacheService, Chart.js 4.4.1(cdnjs), Node.js v24 `node --test`.

**Spec:** [manual/superpowers/specs/2026-10-24-attendance-webapp-design.md](../specs/2026-10-24-attendance-webapp-design.md) (5.4~5.8, 6.3, 7, 9장) · 요구사항 [CLAUDE.md](../../../CLAUDE.md) · 1단계 계획 [2026-10-24-phase1-attendance-input.md](2026-10-24-phase1-attendance-input.md)

**실행 전 준비:** 1단계 검토 결과는 `phase1-attendance-input` 브랜치에 반영되어 있다(`f6a8cab`). 그 끝에서 `phase2-dashboard` 브랜치를 만들어 작업한다.

## 파일 구성

| 파일 | 하는 일 | Task |
|---|---|---|
| `src/Stats.gs` (새 파일) | 대시보드 계산: 기간, 개인 출석률, 연속 결석, 등반, 주별·월별 인원 | 1–3 |
| `src/Data.gs` | 저장소 객체에 비밀값·임시 저장소·열쇠 만들기 메서드 추가 | 4 |
| `dev/fake-data.js` | 위 메서드의 가짜 구현 | 4 |
| `src/Auth.gs` (새 파일) | 관리자 로그인, 열쇠 확인, 틀린 횟수 잠금 | 4 |
| `src/Api.gs` | `getDashboard`, `getPersonHistory` 추가 | 5 |
| `src/App.html` | 비밀번호 대화상자, 창 단위 저장소, 외부 스크립트 불러오기, 대시보드로 가는 길 | 6 |
| `src/Dashboard.html` (새 파일) | 대시보드 화면 | 6–7 |
| `src/Index.html`, `src/Styles.html` | `Dashboard` 포함, 대시보드 모양 | 6–7 |
| `dev/build-preview.js`, `dev/mock-run.js` | 새 서버 파일 포함, 미리보기 관리자 비밀번호 | 6 |
| `manual/배포안내.md` | 새 파일 3개, 관리자 비밀번호 설정, 대시보드 링크 | 8 |

## Global Constraints

1단계 계획의 Global Constraints를 모두 따른다 (ES2019 문법, 최상위 `function`·`var`, 날짜 글자, Asia/Seoul, 글자 18px·버튼 48px, 코드포인트 정렬, 서버 응답에 Date 금지 등). 아래를 더한다.

- 개인 출석률 = **출석일 ÷ (출석일 + 결석일)**, 백분율 정수 반올림. 기간 안 기록만, 집계 제외 주는 뺀다. 기록이 없으면 `null`(화면 `—`)
- 전체 출석률·반별 출석률·행정팀 전체 출석률은 만들지 않는다
- 연속 결석: 오늘 기준 기본 주일부터 학년도 시작주일까지 거꾸로, 집계 제외 주와 기록 없는 주는 건너뛰고, 결석이면 1을 더하고 출석을 만나면 멈춘다. 대상은 구분 학생·지금 상태 재적. 기준은 설정 `연속결석기준`
- 새친구 등반: 지금 반이 `새친구반`이고 상태가 재적·장기결석인 학생. 반 값이 `새친구반`인 출석 기록을 센다(집계 제외 주 뺌). 기준은 설정 `등반기준`
- 주별 인원의 반은 기록에 저장된 그날 소속 반. 미입력 = 그날 명단 인원 − 기록 수 (1단계 `rosterAt`과 같은 명단)
- 월별 = 그 달 집계 제외가 아닌 주일들의 출석 인원 평균, 소수 첫째 자리
- **`getDashboard` 응답에는 결석 사유를 넣지 않는다.** 사유는 `getPersonHistory`에서 열쇠가 맞을 때만
- 관리자 비밀번호는 스크립트 속성 `ADMIN_PASSWORD`. 열쇠 유효 6시간(21600초), 5번 연속 틀리면 10분(600초) 잠금
- Chart.js `https://cdnjs.cloudflare.com/ajax/libs/Chart.js/4.4.1/chart.umd.min.js`를 대시보드에서만 불러온다. 못 불러오면 그래프 없이 표만 보인다
- 반 필터는 반 시트 기준: `''`(전체), 학년 이름(그 학년 학년별 반 전체), 반 이름. 출석률 표는 사람의 **지금 소속 반**으로 거른다
- **서버 함수 공개 규칙 (1단계 검토 Critical #1):** 웹앱에서는 이름이 `_`로 끝나지 않는 서버 함수를 누구나 `google.script.run`으로 부를 수 있다. 화면이 부르는 `adminLogin`, `getDashboard`, `getPersonHistory`만 `_` 없이 두고, 나머지 새 서버 함수는 모두 `_`로 끝낸다. 1단계 저장소 함수도 `readTable_`, `readSettings_`, `todayKey_`, `loadTestData_`처럼 `_`로 끝난다. 공개 목록은 `tests/public-api.test.js`(`PUBLIC`, `PURE_FILES`)가 지킨다
- `Stats.gs`는 순수 함수 파일이다. 시트·저장소 함수와 Apps Script 서비스를 부르지 않는다 (`PURE_FILES`에 넣어 테스트로 지킨다)

**정해진 문구**

| 자리 | 문구 |
|---|---|
| 탭 | `요약`, `출석 인원`, `출석률`, `행정팀` |
| 기간 | `이번 달`, `최근 3개월`, `올해`, `직접 선택` |
| 반 필터 | `전체`, `{학년} 전체`, 반 이름 |
| 관리자 | 버튼 `관리자 보기` → 켠 뒤 `관리자 보기 중` · 대화상자 `관리자 비밀번호를 넣어 주세요` [확인] [취소] |
| 요약 | `이번 주 출석 ({M월 D일})`, `학생 {N}명`, `행정팀 {N}명`, `연속 결석 {기준}주 이상`, `새친구 등반 대상`, 비었을 때 `해당하는 학생이 없어요.` |
| 연속 결석 줄 | `{이름} · {반} · {N}주 연속 · 마지막 출석 {M월 D일}` (출석이 없으면 `마지막 출석 없음`) |
| 등반 줄 | `{이름} · {학년} · 출석 {N}회` |
| 출석 인원 | 전환 `주별`·`월별`, 주 줄 `출석 {n} · 결석 {n} · 미입력 {n}`, 제외 주 `집계 제외 ({사유})`, 월 줄 `{M월} 평균 {N}명` |
| 출석률 | 열 `이름`, `연간`, `{M월}` · 켜기 `졸업·전출 포함` · 아래 설명 `출석 ÷ (출석+결석), 미입력과 집계 제외 주는 뺌` |
| 개인 이력 | `← 돌아가기`, 제목 `{이름} · {반} · 연간 {N}%`, 표시 `●` 출석 `○` 결석 `–` 미입력 `◇` 집계 제외, 사유가 가려졌을 때 `(사유: 관리자 보기에서만)` |
| 로그인 오류 | `관리자 비밀번호가 아직 설정되지 않았어요. 배포 안내 문서를 봐 주세요.` · `비밀번호가 맞지 않아요.` · `비밀번호를 5번 틀려서 10분 동안 막혔어요. 잠시 후 다시 해 주세요.` |
| 기타 | `기간을 다시 골라 주세요`, `없는 학생이에요.`, `출석 입력으로`, `불러오는 중…` |

## Review Focus

1. **결석 사유가 관리자 아닌 사람에게 새어 나감** → `getDashboard` 응답 어디에도, 열쇠 없는 `getPersonHistory`에도 사유 글자가 없어야 한다. 테스트: Task 5 `대시보드 응답에는 사유가 없다`, `열쇠 없이는 사유를 주지 않는다`.
2. **열쇠가 만료되거나 가짜 열쇠를 보냄** (창을 6시간 넘게 열어 둔 경우) → 사유 없이 이력만 보이고, 화면은 `관리자 보기`로 돌아가야 한다. 테스트: Task 5 `틀린 열쇠면 사유 없이 reasonsShown이 false`, Task 7 미리보기 확인.
3. **학기 중 반을 옮긴 학생** → 주별 인원은 그 주 소속 반으로, 출석률은 옮기기 전 기록까지 합쳐, 개인 이력은 주마다 그때 반으로 보여야 한다. 테스트: Task 3 `반 이동 학생은 그 주 반으로 센다`, Task 5 `개인 이력은 주마다 그때 반`.
4. **기간을 거꾸로 고르거나 학년도 밖으로 고름** → 학년도 안으로 잘라 쓰고, 시작이 끝보다 늦으면 `기간을 다시 골라 주세요`. 테스트: Task 1 `periodRange`.
5. **해가 바뀌는 학년도** (12월~1월에 걸친 기간) → 월 열이 `12월`, `1월` 순서로 맞게 나와야 한다. 테스트: Task 1 `monthsBetween 연도 넘김`, Task 6 `monthLabel`.

---

### Task 1: 기간과 개인 출석률

**Files:**
- Create: `src/Stats.gs`
- Modify: `tests/public-api.test.js` (`PURE_FILES`에 `'Stats.gs'` 추가)
- Test: `tests/stats-rate.test.js`

**Interfaces:**
- Consumes: `sundaysBetween`, `isSundayKey`, `normalizeCell` (Rules.gs)
- Produces (`src/Stats.gs`):
  - `var NEWCOMER_CLASS = '새친구반'`
  - `periodRange(key: 'month'|'quarter'|'year'|'custom', endSunday, startSunday, from?, to?) -> { from, to }`
    - `month`: from = 그 달 1일과 시작주일 중 늦은 날, to = endSunday
    - `quarter`: from = 두 달 전 1일과 시작주일 중 늦은 날, to = endSunday
    - `year`: from = 시작주일, to = endSunday
    - `custom`: 받은 from·to를 [시작주일, endSunday]로 자른다. 형식이 틀리거나 자른 뒤 from > to면 `기간을 다시 골라 주세요`를 던진다
    - 모르는 key는 `year`로 본다
  - `monthsBetween(fromKey, toKey) -> string[]` — `yyyy-MM` 오름차순, 양 끝 달 포함
  - `excludedMap(rows: [{ 날짜, 사유 }]) -> Record<날짜, 사유>`
  - `rateOf(records: AttendanceRow[], excluded, from?, to?) -> { 출석, 결석, rate: number|null }` — from·to가 있으면 그 사이 기록만
  - `rateTable(p: { people: StudentRow[], attendance, excluded, months: string[], yearFrom, yearTo }) -> Array<{ 학생ID, 이름, 학년, 반, 상태, 연간: number|null, 월별: Array<number|null> }>` — `people` 순서 그대로, `월별`은 `months` 순서에 맞춘다. 연간은 [yearFrom, yearTo] 기록

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
// tests/stats-rate.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const S = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs']);
const d = plain(S.buildTestData('2026-10-18', 8, 20261024));
const ex = S.excludedMap(d.excluded);
const recs = id => d.attendance.filter(a => a.학생ID === id);

test('periodRange', () => {
  const r = (...a) => plain(S.periodRange(...a));
  assert.deepEqual(r('month', '2026-10-18', '2026-08-30'), { from: '2026-10-01', to: '2026-10-18' });
  assert.deepEqual(r('quarter', '2026-10-18', '2026-08-30'), { from: '2026-08-30', to: '2026-10-18' });
  assert.deepEqual(r('quarter', '2026-10-18', '2026-01-04'), { from: '2026-08-01', to: '2026-10-18' });
  assert.deepEqual(r('year', '2026-10-18', '2026-08-30'), { from: '2026-08-30', to: '2026-10-18' });
  assert.deepEqual(r('custom', '2026-10-18', '2026-08-30', '2026-09-01', '2026-09-30'), { from: '2026-09-01', to: '2026-09-30' });
  assert.deepEqual(r('custom', '2026-10-18', '2026-08-30', '2026-01-01', '2026-12-31'), { from: '2026-08-30', to: '2026-10-18' });
  assert.throws(() => S.periodRange('custom', '2026-10-18', '2026-08-30', '2026-10-01', '2026-09-01'), /기간을 다시 골라 주세요/);
  assert.throws(() => S.periodRange('custom', '2026-10-18', '2026-08-30', '어제', '2026-09-01'), /기간을 다시 골라 주세요/);
});
test('monthsBetween 연도 넘김', () => {
  assert.deepEqual(plain(S.monthsBetween('2026-08-30', '2026-10-18')), ['2026-08', '2026-09', '2026-10']);
  assert.deepEqual(plain(S.monthsBetween('2026-11-01', '2027-01-03')), ['2026-11', '2026-12', '2027-01']);
});
test('rateOf: 집계 제외 주와 기간 밖은 뺀다', () => {
  assert.deepEqual(plain(S.rateOf(recs(d.cases.streak), ex)), { 출석: 3, 결석: 3, rate: 50 });
  assert.deepEqual(plain(S.rateOf(recs(d.cases.promoteNo), ex)), { 출석: 2, 결석: 5, rate: 29 });
  assert.deepEqual(plain(S.rateOf(recs(d.cases.streak), ex, '2026-10-01', '2026-10-31')), { 출석: 0, 결석: 2, rate: 0 });
  assert.deepEqual(plain(S.rateOf([], ex)), { 출석: 0, 결석: 0, rate: null });
});
test('rateTable: 연간과 월별', () => {
  const people = d.students.filter(s => [d.cases.streak, d.cases.longAbsent].includes(s.학생ID));
  const rows = plain(S.rateTable({ people, attendance: d.attendance, excluded: ex, months: ['2026-10', '2026-09', '2026-08'], yearFrom: '2026-08-30', yearTo: '2026-10-18' }));
  const streak = rows.find(r => r.학생ID === d.cases.streak);
  assert.deepEqual([streak.연간, streak.월별], [50, [0, 67, 100]]);
  const la = rows.find(r => r.학생ID === d.cases.longAbsent);
  assert.deepEqual([la.상태, la.연간, la.월별], ['장기결석', 50, [null, 33, 100]]);
  assert.deepEqual(rows.map(r => r.학생ID), people.map(p => p.학생ID));
});
```

(장기결석 학생: W1·W2 출석, W3·W4 결석 → 9월은 W2 출석, W3·W4 결석 = 1/3 = 33%, 8월은 W1 출석 = 100%, 10월은 기록 없음.)

`tests/public-api.test.js`의 `PURE_FILES`를 `['Rules.gs', 'TestData.gs', 'Stats.gs']`로 바꾼다.

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/stats-rate.test.js`
Expected: FAIL (`src/Stats.gs` 없음)

- [ ] **Step 3: `src/Stats.gs`에 Interfaces의 상수 1개와 함수 5개 구현**

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/Stats.gs tests/stats-rate.test.js tests/public-api.test.js
git commit -m "feat: 대시보드 기간과 개인 출석률 계산"
```

---

### Task 2: 연속 결석과 새친구 등반

**Files:**
- Modify: `src/Stats.gs`
- Test: `tests/stats-alerts.test.js`

**Interfaces:**
- Consumes: `sundaysBetween`, `ACTIVE_STATUSES`, `compareText_` (Rules.gs); `excludedMap` (Task 1)
- Produces (`src/Stats.gs`):
  - `streakOf(records, excluded, startSunday, endSunday) -> { 연속: number, 마지막출석: string }` — 마지막출석은 멈춘 자리의 출석 날짜, 없으면 `''`
  - `streakAlerts(p: { students, attendance, excluded, startSunday, endSunday, threshold }) -> Array<{ 학생ID, 이름, 반, 연속, 마지막출석 }>` — 구분 학생·상태 재적만, `연속 >= threshold`. 정렬: 연속 많은 순 → 반 → 이름
  - `promotionCandidates(p: { students, attendance, excluded, threshold }) -> Array<{ 학생ID, 이름, 학년, 출석 }>` — 정렬: 출석 많은 순 → 이름

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
// tests/stats-alerts.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const S = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs']);
const d = plain(S.buildTestData('2026-10-18', 8, 20261024));
const ex = S.excludedMap(d.excluded);
const recs = id => d.attendance.filter(a => a.학생ID === id);
const base = { students: d.students, attendance: d.attendance, excluded: ex };

test('streakOf: 집계 제외 주와 기록 없는 주는 건너뛴다', () => {
  assert.deepEqual(plain(S.streakOf(recs(d.cases.streak), ex, '2026-08-30', '2026-10-18')), { 연속: 3, 마지막출석: '2026-09-13' });
  assert.deepEqual(plain(S.streakOf(recs(d.cases.promoteYes), ex, '2026-08-30', '2026-10-18')), { 연속: 4, 마지막출석: '2026-09-13' });
  assert.deepEqual(plain(S.streakOf(recs(d.cases.promoteNo), ex, '2026-08-30', '2026-10-18')), { 연속: 1, 마지막출석: '2026-10-11' });
  assert.deepEqual(plain(S.streakOf([{ 날짜: '2026-10-18', 학생ID: 'X', 상태: '결석' }], ex, '2026-08-30', '2026-10-18')), { 연속: 1, 마지막출석: '' });
});
test('streakAlerts: 재적 학생만, 기준 이상, 많은 순', () => {
  const list = plain(S.streakAlerts(Object.assign({ startSunday: '2026-08-30', endSunday: '2026-10-18', threshold: 3 }, base)));
  const ids = list.map(a => a.학생ID);
  assert.ok(ids.includes(d.cases.streak));
  assert.ok(ids.includes(d.cases.promoteYes));
  assert.ok(!ids.includes(d.cases.longAbsent));
  assert.ok(list.every(a => a.연속 >= 3 && a.학생ID.startsWith('S')));
  assert.ok(list.every((a, i) => i === 0 || list[i - 1].연속 >= a.연속));
  assert.deepEqual(list.find(a => a.학생ID === d.cases.streak), { 학생ID: d.cases.streak, 이름: d.students.find(s => s.학생ID === d.cases.streak).이름, 반: '2학년 1반', 연속: 3, 마지막출석: '2026-09-13' });
  assert.ok(!plain(S.streakAlerts(Object.assign({ startSunday: '2026-08-30', endSunday: '2026-10-18', threshold: 4 }, base))).some(a => a.학생ID === d.cases.streak));
});
test('promotionCandidates: 새친구반 출석 기준 이상, 집계 제외 주 출석은 세지 않는다', () => {
  const list = plain(S.promotionCandidates(Object.assign({ threshold: 3 }, base)));
  const yes = list.find(a => a.학생ID === d.cases.promoteYes);
  assert.equal(yes.출석, 3);
  assert.ok(!list.some(a => a.학생ID === d.cases.promoteNo));
  assert.ok(list.every(a => d.students.find(s => s.학생ID === a.학생ID).반 === '새친구반'));
  const moved = d.students.map(s => s.학생ID === d.cases.promoteYes ? Object.assign({}, s, { 반: '1학년 1반' }) : s);
  assert.ok(!plain(S.promotionCandidates({ students: moved, attendance: d.attendance, excluded: ex, threshold: 3 })).some(a => a.학생ID === d.cases.promoteYes));
});
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/stats-alerts.test.js`
Expected: FAIL (`S.streakOf is not a function`)

- [ ] **Step 3: `src/Stats.gs`에 Interfaces의 함수 3개 구현**

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/Stats.gs tests/stats-alerts.test.js
git commit -m "feat: 연속 결석과 새친구 등반 계산"
```

---

### Task 3: 주별·월별 출석 인원

**Files:**
- Modify: `src/Stats.gs`
- Test: `tests/stats-counts.test.js`

**Interfaces:**
- Consumes: `membershipAt`, `groupBy_`, `ACTIVE_STATUSES`, `rosterAt` (테스트에서만) (Rules.gs)
- Produces (`src/Stats.gs`):
  - `weeklyCounts(p: { students, history, attendance, excluded, sundays: string[], classKeys: string[] }) -> Array<{ 날짜, excluded: string|null, total: { 출석, 결석, 미입력 }, classes: Array<{ 반, 출석, 결석, 미입력 }> }>`
    - `sundays` 순서 그대로 내보낸다. `classes`는 `classKeys` 순서
    - 명단 인원은 1단계 `rosterAt`과 같은 규칙: 그날 그 반 소속이고 재적·장기결석인 사람 + 그날 기록의 반이 그 반인 사람
    - 학생마다 주마다 `membershipAt`을 한 번만 계산한다 (반마다 다시 계산하지 않는다. 190명 × 52주에서 느려지지 않게)
    - `total`은 `classes`의 합
  - `monthlyAverages(weekly) -> Array<{ 월: 'yyyy-MM', 평균: number, 주일수: number }>` — 집계 제외가 아닌 주만, 평균은 `total.출석`의 평균을 소수 첫째 자리로 반올림. 셀 주가 없는 달은 뺀다. 달 오름차순

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
// tests/stats-counts.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const S = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs']);
const d = plain(S.buildTestData('2026-10-18', 8, 20261024));
const W = ['2026-08-30', '2026-09-06', '2026-09-13', '2026-09-20', '2026-09-27', '2026-10-04', '2026-10-11', '2026-10-18'];
const classKeys = d.classes.filter(c => c.구분 === '학생').map(c => c.반);
const weekly = plain(S.weeklyCounts({ students: d.students, history: d.history, attendance: d.attendance, excluded: S.excludedMap(d.excluded), sundays: W, classKeys }));
const cell = (date, 반) => weekly.find(w => w.날짜 === date).classes.find(c => c.반 === 반);
const roster = (반, date) => S.rosterAt({ students: d.students, history: d.history, attendance: d.attendance }, 반, date).length;

test('주마다, 반마다 기록 수와 미입력', () => {
  assert.deepEqual(weekly.map(w => w.날짜), W);
  assert.equal(weekly[5].excluded, '테스트 수련회');
  assert.equal(weekly[7].excluded, null);
  assert.deepEqual(weekly[0].classes.map(c => c.반), classKeys);
  assert.deepEqual(cell(W[7], d.cases.emptyClass), { 반: d.cases.emptyClass, 출석: 0, 결석: 0, 미입력: roster(d.cases.emptyClass, W[7]) });
  assert.equal(cell(W[7], d.cases.partialClass).미입력, 2);
  for (const w of [W[0], W[7]]) {
    for (const 반 of ['1학년 1반', '2학년 1반', '새친구반']) {
      const recs = d.attendance.filter(a => a.날짜 === w && a.반 === 반);
      const c = cell(w, 반);
      assert.deepEqual([c.출석, c.결석], [recs.filter(a => a.상태 === '출석').length, recs.filter(a => a.상태 === '결석').length]);
      assert.equal(c.출석 + c.결석 + c.미입력, roster(반, w));
    }
  }
});
test('반 이동 학생은 그 주 반으로 센다', () => {
  const recW3 = d.attendance.find(a => a.학생ID === d.cases.moved && a.날짜 === W[2]);
  const recW4 = d.attendance.find(a => a.학생ID === d.cases.moved && a.날짜 === W[3]);
  assert.equal(recW3.반, '1학년 2반');
  assert.equal(recW4.반, '1학년 3반');
  assert.equal(cell(W[2], '1학년 2반').출석 + cell(W[2], '1학년 2반').결석, d.attendance.filter(a => a.날짜 === W[2] && a.반 === '1학년 2반').length);
});
test('total은 반들의 합', () => {
  for (const w of weekly) {
    const sum = k => w.classes.reduce((n, c) => n + c[k], 0);
    assert.deepEqual(w.total, { 출석: sum('출석'), 결석: sum('결석'), 미입력: sum('미입력') });
  }
});
test('monthlyAverages: 집계 제외 주는 빼고 평균', () => {
  const m = plain(S.monthlyAverages(weekly));
  assert.deepEqual(m.map(x => [x.월, x.주일수]), [['2026-08', 1], ['2026-09', 4], ['2026-10', 2]]);
  const oct = (weekly[6].total.출석 + weekly[7].total.출석) / 2;
  assert.equal(m[2].평균, Math.round(oct * 10) / 10);
});
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/stats-counts.test.js`
Expected: FAIL (`S.weeklyCounts is not a function`)

- [ ] **Step 3: `src/Stats.gs`에 Interfaces의 함수 2개 구현**

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/Stats.gs tests/stats-counts.test.js
git commit -m "feat: 주별·월별 출석 인원 계산"
```

---

### Task 4: 관리자 로그인과 임시 열쇠

**Files:**
- Modify: `src/Data.gs`, `dev/fake-data.js`
- Create: `src/Auth.gs`
- Modify: `tests/public-api.test.js` (`PUBLIC`에 `'adminLogin'` 추가)
- Test: `tests/auth.test.js`

**Interfaces:**
- Consumes: 1단계 `DB_BACKEND`, `backend_()`
- Produces (`src/Data.gs`) — 저장소 메서드(이름에 `_` 없음)와, 그것을 부르는 서버 함수(이름 끝 `_`)를 1단계처럼 짝지어 더한다:
  - `getSecret_(name) -> string | null` — 시트 저장소 메서드 `getSecret`: `PropertiesService.getScriptProperties().getProperty(name)`
  - `cacheGet_(key) -> string | null`, `cachePut_(key, value: string, seconds: number)`, `cacheRemove_(key)` — 메서드 `cacheGet`·`cachePut`·`cacheRemove`: `CacheService.getScriptCache()`
  - `newToken_() -> string` — 메서드 `newToken`: `Utilities.getUuid()`
- Produces (`dev/fake-data.js`): `createFakeBackend`의 `opts.secrets`(객체)로 비밀값을 받는다. `backend.cache`(객체, 만료는 흉내 내지 않음)를 쓰고, `newToken`은 `token-1`, `token-2`…를 낸다
- Produces (`src/Auth.gs`):
  - `var TOKEN_SECONDS = 21600`, `var LOCK_SECONDS = 600`, `var MAX_FAILURES = 5`
  - `adminLogin(password) -> { token }`
    - 비밀값이 비어 있으면 `관리자 비밀번호가 아직 설정되지 않았어요. 배포 안내 문서를 봐 주세요.`
    - 잠겨 있으면(`cacheGet_('login-lock')`) 맞는 비밀번호라도 `비밀번호를 5번 틀려서 10분 동안 막혔어요. 잠시 후 다시 해 주세요.`
    - 틀리면 `login-fail` 횟수를 1 올리고(`LOCK_SECONDS` 동안 보관) `비밀번호가 맞지 않아요.`를 던진다. 5번째로 틀리면 `login-lock`을 걸고 잠금 문구를 던진다
    - 맞으면 `login-fail`을 지우고 `newToken_()`을 `token:{열쇠}`로 `TOKEN_SECONDS` 동안 저장해 돌려준다
    - 비밀번호 앞뒤 공백은 지우고 비교한다
  - `isAdminToken_(token) -> boolean` — 빈 값이면 `false`, `cacheGet_('token:' + token)`이 있으면 `true`
  - 잠금은 계정 구분 없이 전체에 건다 (로그인이 없는 앱이라 누가 틀렸는지 알 수 없음)

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
// tests/auth.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');

function fresh(secrets) {
  const ctx = load(['src/Rules.gs', 'src/Data.gs', 'src/Auth.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-10-24', now: '2026-10-24 15:00', secrets: secrets || {} });
  return ctx;
}
const LOCKED = '비밀번호를 5번 틀려서 10분 동안 막혔어요. 잠시 후 다시 해 주세요.';

test('비밀번호가 설정되지 않았으면 알려 준다', () => {
  assert.throws(() => fresh().adminLogin('x'), { message: '관리자 비밀번호가 아직 설정되지 않았어요. 배포 안내 문서를 봐 주세요.' });
});
test('맞으면 열쇠를 주고, 열쇠로 관리자인지 안다', () => {
  const ctx = fresh({ ADMIN_PASSWORD: 'pw1234' });
  assert.deepEqual(plain(ctx.adminLogin(' pw1234 ')), { token: 'token-1' });
  assert.equal(ctx.isAdminToken_('token-1'), true);
  assert.equal(ctx.isAdminToken_('token-9'), false);
  assert.equal(ctx.isAdminToken_(''), false);
  assert.equal(ctx.isAdminToken_(null), false);
});
test('틀리면 알려 주고, 5번째에 잠긴다', () => {
  const ctx = fresh({ ADMIN_PASSWORD: 'pw1234' });
  for (let i = 0; i < 4; i++) assert.throws(() => ctx.adminLogin('nope'), { message: '비밀번호가 맞지 않아요.' });
  assert.throws(() => ctx.adminLogin('nope'), { message: LOCKED });
  assert.throws(() => ctx.adminLogin('pw1234'), { message: LOCKED });
  delete ctx.DB_BACKEND.cache['login-lock'];
  delete ctx.DB_BACKEND.cache['login-fail'];
  assert.deepEqual(plain(ctx.adminLogin('pw1234')), { token: 'token-1' });
});
test('맞게 넣으면 틀린 횟수가 처음부터 다시 센다', () => {
  const ctx = fresh({ ADMIN_PASSWORD: 'pw1234' });
  for (let i = 0; i < 4; i++) assert.throws(() => ctx.adminLogin('nope'));
  ctx.adminLogin('pw1234');
  for (let i = 0; i < 4; i++) assert.throws(() => ctx.adminLogin('nope'), { message: '비밀번호가 맞지 않아요.' });
});
```

같은 단계에서 `tests/public-api.test.js`의 `PUBLIC`에 `'adminLogin'`을 더한다.

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/auth.test.js`
Expected: FAIL (`src/Auth.gs` 없음)

- [ ] **Step 3: `src/Data.gs`·`dev/fake-data.js`에 메서드 추가, `src/Auth.gs` 구현**

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: PASS (1단계 테스트 포함)

- [ ] **Step 5: 커밋**

```bash
git add src/Data.gs src/Auth.gs dev/fake-data.js tests/auth.test.js tests/public-api.test.js
git commit -m "feat: 관리자 로그인과 임시 열쇠"
```

---

### Task 5: 대시보드 서버 함수

**Files:**
- Modify: `src/Api.gs`, `tests/public-api.test.js` (`PUBLIC`에 `'getDashboard'`, `'getPersonHistory'` 추가)
- Test: `tests/dashboard-api.test.js`

**Interfaces:**
- Consumes: Task 1–4 전부; 1단계 `readTable_`, `readSettings_`, `todayKey_`, `sortedClasses_`, `excludedWeeks_`, `membershipAt`, `defaultSunday`, `sundaysBetween`, `GRADES`, `ACTIVE_STATUSES`
- Produces (`src/Api.gs`):
  - `getDashboard(filter: { period, from?, to?, classKey: string, kind: '학생'|'행정교사', includeInactive: boolean }) -> Dashboard`

    ```
    Dashboard = {
      학년도, 시작주일, defaultSunday,
      range: { from, to },
      classOptions: [{ value, label }],   // kind의 반만. 순서: '' '전체' → 학년마다 '{학년} 전체'(그 학년 학년별 반이 있을 때만, GRADES 순) → 반 이름(반 순서)
      summary: { 날짜, excluded: string|null, 학생: {출석,결석,미입력}, 행정팀: {출석,결석,미입력} },  // 필터와 상관없이 defaultSunday
      alerts: { streak: [...], promote: [...] },   // kind가 '학생'일 때만, 아니면 둘 다 []. 반 필터와 상관없이 전체
      weekly: Array<…>,     // range 안 주일, 거른 반만 (weeklyCounts)
      monthly: Array<…>,    // monthlyAverages(weekly)
      rates: { months: string[] /* range의 달, 최근 달부터 */, rows: Array<…> /* rateTable */ },
      thresholds: { 연속결석, 등반 },
    }
    ```

    - 반 필터: `''`는 kind의 모든 반, 학년 이름은 kind 반 중 그 학년인 반, 그 밖에는 그 반 하나. 없는 값이면 `없는 반이에요. 반을 다시 골라 주세요.`
    - 출석률 표 사람: 구분이 kind이고 지금 반이 거른 반에 있는 사람. `includeInactive`가 아니면 상태 재적·장기결석만. 반 순서(반 시트 `순서`) → 이름 순
    - 연간은 [시작주일, defaultSunday]
    - 시작주일이 비었거나 미래면 weekly·monthly·rates.rows는 빈 배열
  - `getPersonHistory(학생ID, token?) -> { 학생ID, 이름, 학년, 반, 상태, 연간: number|null, reasonsShown: boolean, weeks: Array<{ 날짜, 상태: '출석'|'결석'|'미입력'|'집계 제외', 반, 제외사유?, 사유? }> }`
    - weeks는 [시작주일, defaultSunday]의 주일 중 그 사람이 소속이었거나 기록이 있는 주, 최근 주부터
    - `반`은 기록이 있으면 기록의 반, 없으면 그 주 소속 반
    - 집계 제외 주는 `상태: '집계 제외'`와 `제외사유`
    - `사유`는 `isAdminToken_(token)`이고 결석이고 사유가 있을 때만 넣는다
    - 없는 ID면 `없는 학생이에요.`

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
// tests/dashboard-api.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const d = plain(load(['src/Rules.gs', 'src/TestData.gs']).buildTestData('2026-10-18', 8, 20261024));
const SPECIAL = '<b>병원</b> & "검사"';

function fresh() {
  const ctx = load(['src/Rules.gs', 'src/TestData.gs', 'src/Stats.gs', 'src/Data.gs', 'src/Setup.gs', 'src/Auth.gs', 'src/Api.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-10-24', now: '2026-10-24 15:00', secrets: { ADMIN_PASSWORD: 'pw1234' } });
  ctx.loadTestData_();
  return ctx;
}
const all = { period: 'year', classKey: '', kind: '학생', includeInactive: false };

test('getDashboard: 기간, 달, 요약, 알림', () => {
  const p = plain(fresh().getDashboard(all));
  assert.deepEqual(p.range, { from: '2026-08-30', to: '2026-10-18' });
  assert.equal(p.weekly.length, 8);
  assert.deepEqual(p.rates.months, ['2026-10', '2026-09', '2026-08']);
  assert.equal(p.rates.rows.find(r => r.학생ID === d.cases.streak).연간, 50);
  assert.ok(p.rates.rows.every(r => r.학생ID.startsWith('S')));
  assert.equal(p.summary.날짜, '2026-10-18');
  const t = p.summary.행정팀;
  assert.equal(t.출석 + t.결석 + t.미입력, 10);
  assert.ok(p.alerts.streak.some(a => a.학생ID === d.cases.streak));
  assert.ok(p.alerts.promote.some(a => a.학생ID === d.cases.promoteYes));
  assert.deepEqual(p.thresholds, { 연속결석: 3, 등반: 3 });
  assert.deepEqual(p.classOptions.slice(0, 2), [{ value: '', label: '전체' }, { value: '1학년', label: '1학년 전체' }]);
  assert.ok(p.classOptions.some(o => o.value === '성경고사반'));
  assert.ok(!p.classOptions.some(o => o.value === '행정팀'));
});
test('대시보드 응답에는 사유가 없다', () => {
  const json = JSON.stringify(fresh().getDashboard(all));
  assert.ok(!json.includes('병원'));
  assert.ok(!json.includes('사유'));
});
test('getDashboard: 학년 필터, 행정팀, 졸업·전출 포함, 없는 반', () => {
  const ctx = fresh();
  const g1 = plain(ctx.getDashboard(Object.assign({}, all, { classKey: '1학년' })));
  assert.ok(g1.weekly[0].classes.every(c => c.반.startsWith('1학년 ')));
  assert.ok(g1.rates.rows.every(r => r.반.startsWith('1학년 ')));
  const staff = plain(ctx.getDashboard(Object.assign({}, all, { kind: '행정교사' })));
  assert.equal(staff.rates.rows.length, 10);
  assert.deepEqual([staff.alerts.streak, staff.alerts.promote], [[], []]);
  assert.deepEqual(staff.weekly[0].classes.map(c => c.반), ['행정팀']);
  const row = ctx.DB_BACKEND.tables['학생'].find(s => s.학생ID === d.cases.streak);
  row.상태 = '전출';
  assert.ok(!plain(ctx.getDashboard(all)).rates.rows.some(r => r.학생ID === d.cases.streak));
  assert.ok(plain(ctx.getDashboard(Object.assign({}, all, { includeInactive: true }))).rates.rows.some(r => r.학생ID === d.cases.streak));
  assert.throws(() => ctx.getDashboard(Object.assign({}, all, { classKey: '9학년 9반' })), /없는 반이에요/);
});
test('getDashboard: 이번 달', () => {
  const p = plain(fresh().getDashboard(Object.assign({}, all, { period: 'month' })));
  assert.deepEqual(p.range, { from: '2026-10-01', to: '2026-10-18' });
  assert.deepEqual(p.weekly.map(w => w.날짜), ['2026-10-04', '2026-10-11', '2026-10-18']);
  assert.deepEqual(p.rates.months, ['2026-10']);
});
test('열쇠 없이는 사유를 주지 않는다', () => {
  const h = plain(fresh().getPersonHistory(d.cases.specialReason.학생ID));
  assert.equal(h.reasonsShown, false);
  assert.ok(!JSON.stringify(h).includes('병원'));
  assert.ok(h.weeks.every(w => !('사유' in w)));
});
test('맞는 열쇠면 사유를 주고, 틀린 열쇠면 사유 없이 reasonsShown이 false', () => {
  const ctx = fresh();
  const { token } = ctx.adminLogin('pw1234');
  const sr = d.cases.specialReason;
  const h = plain(ctx.getPersonHistory(sr.학생ID, token));
  assert.equal(h.reasonsShown, true);
  assert.equal(h.weeks.find(w => w.날짜 === sr.날짜).사유, SPECIAL);
  const bad = plain(ctx.getPersonHistory(sr.학생ID, 'token-999'));
  assert.equal(bad.reasonsShown, false);
  assert.ok(!JSON.stringify(bad).includes('병원'));
});
test('개인 이력: 최근 주부터, 미입력, 집계 제외, 그때 반', () => {
  const ctx = fresh();
  const h = plain(ctx.getPersonHistory(d.cases.streak));
  assert.deepEqual([h.반, h.연간, h.weeks.length], ['2학년 1반', 50, 8]);
  assert.deepEqual(h.weeks[0], { 날짜: '2026-10-18', 상태: '결석', 반: '2학년 1반' });
  assert.deepEqual(h.weeks.find(w => w.날짜 === '2026-10-04'), { 날짜: '2026-10-04', 상태: '집계 제외', 반: '2학년 1반', 제외사유: '테스트 수련회' });
  assert.equal(h.weeks.find(w => w.날짜 === '2026-09-27').상태, '미입력');
  const m = plain(ctx.getPersonHistory(d.cases.moved));
  assert.equal(m.weeks.find(w => w.날짜 === '2026-09-13').반, '1학년 2반');
  assert.equal(m.weeks.find(w => w.날짜 === '2026-09-20').반, '1학년 3반');
  assert.throws(() => ctx.getPersonHistory('S9999'), { message: '없는 학생이에요.' });
});
```

`getPersonHistory`의 주 줄에는 값이 있는 열쇠만 넣는다 (`제외사유`·`사유`는 해당할 때만). 같은 단계에서 `tests/public-api.test.js`의 `PUBLIC`에 `'getDashboard'`, `'getPersonHistory'`를 더한다.

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/dashboard-api.test.js`
Expected: FAIL (`ctx.getDashboard is not a function`)

- [ ] **Step 3: `src/Api.gs`에 Interfaces의 함수 2개 구현**

`sortedClasses_`가 `순서`를 버리므로, 반 순서가 필요한 곳은 `sortedClasses_()` 배열의 위치를 순서로 쓴다.

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/Api.gs tests/dashboard-api.test.js tests/public-api.test.js
git commit -m "feat: 대시보드와 개인 이력 서버 함수"
```

---

### Task 6: 대시보드 화면 틀, 필터, 요약, 관리자 보기

**Files:**
- Create: `src/Dashboard.html`
- Modify: `src/App.html`, `src/Index.html`, `src/Styles.html`, `dev/build-preview.js`, `dev/mock-run.js`
- Test: `tests/dashboard-ui.test.js`

**Interfaces:**
- Consumes: `getDashboard`, `getPersonHistory`, `adminLogin` (`callServer`로); 1단계 App.html 함수들
- Produces (`src/App.html`):
  - `promptDialog(message, okLabel, cancelLabel) -> Promise<string|null>` — 비밀번호 칸(`type="password"`)이 있는 화면 안 대화상자. 확인이면 입력값, 취소면 `null`. 열리면 칸에 커서를 둔다. Enter는 확인
  - `var sessionStore = { get, set, remove }` — sessionStorage를 try/catch로 감싼다 (창을 닫으면 지워짐)
  - `loadScript(url) -> Promise<void>` — `<script>`를 붙이고 load면 이행, error면 거부
  - `startApp()`에 `PAGE === 'dashboard'`면 `DashboardView.start()` 추가 (`admin`은 그대로 `준비 중이에요`)
- Produces (`src/Index.html`): `<?!= include('Dashboard') ?>`를 `Attendance` 다음에 추가
- Produces (`src/Dashboard.html`) — 순수 함수:
  - `var PERIOD_OPTIONS = [{ value: 'month', label: '이번 달' }, { value: 'quarter', label: '최근 3개월' }, { value: 'year', label: '올해' }, { value: 'custom', label: '직접 선택' }]`
  - `var DASHBOARD_TABS = ['요약', '출석 인원', '출석률', '행정팀']`
  - `formatRate(rate) -> '92%' | '—'`
  - `monthLabel('2026-10') -> '10월'`
  - `shortDate('2026-10-04') -> '10/04'`
  - `historyMark(상태) -> '●' | '○' | '–' | '◇'`
  - `streakLine(alert) -> '{이름} · {반} · {N}주 연속 · 마지막 출석 {M월 D일}'` (마지막출석이 `''`면 `마지막 출석 없음`)
  - `promoteLine(c) -> '{이름} · {학년} · 출석 {N}회'`
  - `buildFilter(state) -> { period, from, to, classKey, kind, includeInactive }` — `행정팀` 탭이면 `kind: '행정교사'`, `classKey: ''`. `custom`이 아니면 from·to를 넣지 않는다
- Produces (`src/Dashboard.html`) — `var DashboardView = { start }`:
  - 위쪽: 제목 `중등부 출석부`, `[관리자 보기]`, 기간 `<select>`(직접 선택이면 날짜 칸 2개가 나타남), 반 `<select>`(`classOptions`), 탭 4개 버튼, `출석 입력으로` 링크
  - 필터나 탭이 바뀌면 `getDashboard(buildFilter(state))`를 다시 부른다. 응답이 늦게 온 이전 요청은 버린다 (1단계 `loadToken`처럼)
  - 요약 탭: `이번 주 출석 ({M월 D일})` 카드에 `학생 {N}명`·`행정팀 {N}명` (집계 제외 주면 1단계와 같은 제외 안내), `연속 결석 {기준}주 이상` 목록(`streakLine`), `새친구 등반 대상` 목록(`promoteLine`), 비면 `해당하는 학생이 없어요.` 목록의 이름을 누르면 개인 이력 (Task 7)
  - 관리자 보기: `promptDialog('관리자 비밀번호를 넣어 주세요', '확인', '취소')` → `adminLogin` → 열쇠를 `sessionStore.set('admin.token', …)`, 버튼 글자 `관리자 보기 중`. 실패하면 `showError(message)`
  - 출석 인원·출석률·행정팀 탭은 이 Task에서는 `불러오는 중…` 자리만 두고 Task 7에서 채운다
- Produces (미리보기): `dev/build-preview.js`의 서버 파일 목록에 `src/Stats.gs`, `src/Auth.gs` 추가. `dev/mock-run.js`는 `secrets: { ADMIN_PASSWORD: 'test1234' }`로 가짜 저장소를 만든다

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
// tests/dashboard-ui.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const V = load(['src/App.html', 'src/Dashboard.html']);

test('formatRate, monthLabel, shortDate, historyMark', () => {
  assert.equal(V.formatRate(92), '92%');
  assert.equal(V.formatRate(0), '0%');
  assert.equal(V.formatRate(null), '—');
  assert.equal(V.monthLabel('2026-10'), '10월');
  assert.equal(V.monthLabel('2027-01'), '1월');
  assert.equal(V.shortDate('2026-10-04'), '10/04');
  assert.deepEqual(['출석', '결석', '미입력', '집계 제외'].map(V.historyMark), ['●', '○', '–', '◇']);
});
test('알림 줄 문구', () => {
  assert.equal(V.streakLine({ 이름: '강현성', 반: '2학년 1반', 연속: 3, 마지막출석: '2026-09-13' }), '강현성 · 2학년 1반 · 3주 연속 · 마지막 출석 9월 13일');
  assert.equal(V.streakLine({ 이름: '강현성', 반: '2학년 1반', 연속: 5, 마지막출석: '' }), '강현성 · 2학년 1반 · 5주 연속 · 마지막 출석 없음');
  assert.equal(V.promoteLine({ 이름: '서태아', 학년: '1학년', 출석: 3 }), '서태아 · 1학년 · 출석 3회');
});
test('buildFilter', () => {
  const base = { tab: '요약', period: 'year', from: '2026-09-01', to: '2026-09-30', classKey: '1학년', includeInactive: false };
  assert.deepEqual(plain(V.buildFilter(base)), { period: 'year', classKey: '1학년', kind: '학생', includeInactive: false });
  assert.deepEqual(plain(V.buildFilter(Object.assign({}, base, { period: 'custom' }))),
    { period: 'custom', from: '2026-09-01', to: '2026-09-30', classKey: '1학년', kind: '학생', includeInactive: false });
  assert.deepEqual(plain(V.buildFilter(Object.assign({}, base, { tab: '행정팀' }))), { period: 'year', classKey: '', kind: '행정교사', includeInactive: false });
});
test('기간과 탭 목록', () => {
  assert.deepEqual(plain(V.PERIOD_OPTIONS).map(o => o.label), ['이번 달', '최근 3개월', '올해', '직접 선택']);
  assert.deepEqual(plain(V.DASHBOARD_TABS), ['요약', '출석 인원', '출석률', '행정팀']);
});
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/dashboard-ui.test.js`
Expected: FAIL (`src/Dashboard.html` 없음)

- [ ] **Step 3: Interfaces의 파일들 구현**

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: PASS (미리보기 빌드 테스트 포함)

- [ ] **Step 5: 미리보기 확인 (375×812)**

`http://localhost:5173/index.html?page=dashboard`에서 확인한다.
1. 요약 탭에 이번 주(지난 주일) 학생·행정팀 인원, 연속 결석 목록(`streak` 학생 `3주 연속 · 마지막 출석 9월 13일`), 등반 대상 목록이 보인다.
2. 기간과 반을 바꾸면 다시 불러온다. 직접 선택에서 날짜 칸이 나타난다.
3. `관리자 보기` → 틀린 비밀번호면 `비밀번호가 맞지 않아요.`, `test1234`면 버튼이 `관리자 보기 중`으로 바뀐다.
4. 콘솔 오류가 없고 가로로 밀리지 않는다.

- [ ] **Step 6: 커밋**

```bash
git add src/Dashboard.html src/App.html src/Index.html src/Styles.html dev/build-preview.js dev/mock-run.js tests/dashboard-ui.test.js
git commit -m "feat: 대시보드 화면 틀, 필터, 요약, 관리자 보기"
```

---

### Task 7: 출석 인원·출석률·행정팀 탭과 개인 이력

**Files:**
- Modify: `src/Dashboard.html`, `src/Styles.html`
- Test: `tests/dashboard-ui.test.js` (순수 함수 추가분)

**Interfaces:**
- Consumes: Task 5 응답, Task 6 함수들, `loadScript`
- Produces (`src/Dashboard.html`) — 순수 함수 추가:
  - `chartSeries(weekly) -> { labels: string[], values: number[] }` — 집계 제외 주를 뺀 주들의 `shortDate`와 `total.출석`
  - `monthlyLine(m) -> '{M월} 평균 {N}명'` (평균은 받은 숫자 그대로, 예: `142.5`)
  - `weekLine(w) -> '출석 {n} · 결석 {n} · 미입력 {n}'`
- 화면 (설계 문서 6.3):
  - **출석 인원 탭:** `[주별 | 월별]` 전환. 위에 추이 그래프를 두고, Chart.js 꺾은선 하나로 `chartSeries(weekly)`를 그린다. 아래에는 주별일 때 최근 주부터 `<details>` 줄을 둔다. 요약 줄은 `{M월 D일 (주일)}`·`weekLine(total)`이고, 펼치면 반별 `weekLine`이 나온다. 집계 제외 주는 흐리게, `집계 제외 ({사유})`를 붙인다. 월별일 때는 최근 달부터 `monthlyLine`을 보인다
    - 그래프를 그리기 전에 **dataviz 스킬**을 읽고 색·축·접근성 규칙을 따른다
    - Chart.js는 탭을 처음 열 때 `loadScript`로 한 번만 불러온다. 실패하면 그래프 자리를 비우고 표만 보인다
  - **출석률 탭:** `졸업·전출 포함` 켜기. 표의 열은 `이름`·`연간`·달(`rates.months` 순서, `monthLabel`)이다. 이름 칸은 가로 스크롤 때 고정하고(`position: sticky`), 값은 `formatRate`로 쓴다. 장기결석은 이름 뒤에 `(장기결석)`을 붙인다. 표 아래에 `출석 ÷ (출석+결석), 미입력과 집계 제외 주는 뺌`을 둔다. 이름을 누르면 개인 이력이 열린다
  - **행정팀 탭:** 같은 응답(kind 행정교사)으로 출석 인원(주별·월별)과 출석률 표를 차례로 보여 준다. 알림은 없다
  - **개인 이력:** 대시보드 안에서 화면을 바꾸고 `← 돌아가기`로 돌아온다. `getPersonHistory(학생ID, sessionStore.get('admin.token'))`를 부른다. 제목은 `{이름} · {반} · 연간 {formatRate}`, 주마다 `shortDate`·`historyMark`·상태를 쓴다. 집계 제외 주는 제외사유를, 그 주 반이 지금 반과 다르면 반 이름을 붙인다. 결석인데 `reasonsShown`이 false면 `(사유: 관리자 보기에서만)`, true면 사유를 `esc`로 쓴다
  - 열쇠를 보냈는데 `reasonsShown`이 false면 열쇠가 만료된 것이다. 이때 `sessionStore.remove('admin.token')`을 하고 버튼을 `관리자 보기`로 되돌린다

- [ ] **Step 1: 실패하는 테스트 추가 (`tests/dashboard-ui.test.js` 끝에)**

```js
test('chartSeries는 집계 제외 주를 뺀다', () => {
  const w = (날짜, excluded, 출석) => ({ 날짜, excluded, total: { 출석, 결석: 0, 미입력: 0 }, classes: [] });
  assert.deepEqual(plain(V.chartSeries([w('2026-09-27', null, 150), w('2026-10-04', '수련회', 40), w('2026-10-11', null, 148)])),
    { labels: ['09/27', '10/11'], values: [150, 148] });
});
test('monthlyLine과 weekLine', () => {
  assert.equal(V.monthlyLine({ 월: '2026-10', 평균: 142.5, 주일수: 2 }), '10월 평균 142.5명');
  assert.equal(V.weekLine({ 출석: 150, 결석: 20, 미입력: 9 }), '출석 150 · 결석 20 · 미입력 9');
});
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/dashboard-ui.test.js`
Expected: FAIL (`V.chartSeries is not a function`)

- [ ] **Step 3: `src/Dashboard.html`·`src/Styles.html` 구현**

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: 미리보기 확인 (375×812, `?page=dashboard`)**

하나라도 다르면 고친 뒤 다시 확인한다.
1. 출석 인원 탭: 그래프가 그려지고 집계 제외 주(10/04)는 그래프에 없다. 주별 목록의 10/04 줄에 `집계 제외 (테스트 수련회)`가 붙는다. 주를 누르면 반별 줄이 펼쳐진다. `월별`에서는 `8월`·`9월`·`10월` 평균이 보인다.
2. 인터넷이 끊긴 것처럼 Chart.js가 못 불러와도(개발자 도구로 막거나 주소를 잠시 틀리게) 표는 보인다.
3. 출석률 탭: 이름 칸이 고정된 채 옆으로 밀린다. `streak` 학생은 연간 `50%`, 10월 `0%`, 9월 `67%`, 8월 `100%`이고, 기록 없는 칸은 `—`이다.
4. 반 필터 `1학년 전체`를 고르면 1학년 학년별 반 사람만 남는다.
5. 이름을 누르면 개인 이력이 열린다. 관리자 보기 전에는 결석 줄에 `(사유: 관리자 보기에서만)`이 보이고, `test1234`로 켠 뒤 `specialReason` 학생을 열면 `<b>병원</b> & "검사"`가 글자 그대로 보인다.
6. 개발자 도구에서 `sessionStorage.setItem('admin.token', 'token-999')` 후 이력을 열면, 사유가 가려지고 버튼이 `관리자 보기`로 돌아간다 (Review Focus 2).
7. 반 이동 학생(`moved`)의 이력에서 9/13은 `1학년 2반`, 9/20부터는 반 이름이 붙지 않는다(지금 반과 같음).
8. 행정팀 탭: 행정교사 10명만 보이고 알림이 없다.
9. 출석 입력에서 저장한 뒤 대시보드를 새로고침하면 바뀐 숫자가 보인다 (미리보기 데이터 유지).
10. 글자 18px 이상, 버튼 48px 이상, 화면 전체가 가로로 밀리지 않는다 (출석률 표 안쪽 스크롤은 괜찮음). 콘솔 오류가 없다.

- [ ] **Step 6: 커밋**

```bash
git add src/Dashboard.html src/Styles.html tests/dashboard-ui.test.js
git commit -m "feat: 출석 인원, 출석률, 행정팀 탭과 개인 이력"
```

---

### Task 8: 배포 안내 갱신과 실제 배포 확인

**Files:**
- Modify: `manual/배포안내.md`, `CLAUDE.md`

- [ ] **Step 1: `manual/배포안내.md` 고치기**
  - 3단계 파일 표에 `Stats`(스크립트), `Auth`(스크립트), `Dashboard`(HTML)를 추가한다 (모두 13개)
  - 새 단계 "관리자 비밀번호 정하기": **프로젝트 설정(톱니바퀴) → 스크립트 속성 → 스크립트 속성 추가**, 속성 `ADMIN_PASSWORD`, 값은 관리자만 아는 비밀번호. 바꿀 때도 같은 곳에서 고친다. 5번 틀리면 10분 잠긴다는 것도 적는다
  - 6단계 뒤에 "대시보드 링크": 웹앱 주소 뒤에 `?page=dashboard`를 붙인 주소. 누구나 볼 수 있고, 결석 사유는 `관리자 보기`에 비밀번호를 넣어야 보인다
  - 이미 1단계를 배포했다면: 새 파일 3개를 만들고 바뀐 파일(`Api`, `Data`, `App`, `Index`, `Styles`)을 다시 붙여 넣은 뒤 8단계(새 버전으로 다시 배포)를 한다
  - 막혔을 때 표에 로그인 오류 문구 3개의 해결법을 추가한다

- [ ] **Step 2: 전체 테스트 통과 확인**

Run: `npm test`
Expected: PASS

- [ ] **Step 3: 사용자와 함께 실제 배포 확인**

안내대로 테스트용 시트에 다시 배포하고 휴대폰으로 확인한다.
- 대시보드 링크가 열리는지
- 요약 숫자가 시트 `출석` 탭과 맞는지
- 관리자 보기로 사유가 보이는지

1단계 검토에서 가짜 저장소로는 확인할 수 없다고 한 항목도 이때 함께 본다.
- 사유에 `=1+1`을 넣고 저장하면 시트에 글자 그대로 남는다
- `집계제외주` 탭에 날짜를 직접 적어도 출석 화면에 제외 안내가 뜬다
- 두 휴대폰이 같은 반을 동시에 저장해도 한 학생·한 주일이 한 줄이다
- 아이폰 사파리와 카카오톡 안 브라우저에서 기억해 둔 반이 다음 주에도 열린다
- 아이폰에서 스크롤해도 `저장하기` 막대가 아래에 붙어 있다
- `테스트 데이터 만들기`로 1,000줄이 넘게 써져도 오류가 없다

- [ ] **Step 4: `CLAUDE.md` 진행 상태를 "2단계 대시보드 완료, 3단계 명단 관리 계획 전"으로 갱신**

- [ ] **Step 5: 커밋**

```bash
git add manual/배포안내.md CLAUDE.md
git commit -m "docs: 2단계 대시보드 배포 안내"
```
