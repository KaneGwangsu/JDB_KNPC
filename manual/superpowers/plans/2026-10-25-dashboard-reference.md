# 대시보드 다시 만들기 (reference 기준) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 대시보드를 reference 화면 3개 + 개인별 출석률 탭으로 바꾸고, 담임교사를 출석 대상에 넣는다.

**Architecture:** 서버(`getDashboardData`)는 시트를 reference JSON 모양으로 펼쳐 한 번에 보내고 5분 기억한다. 화면은 새 파일 `DashCalc.html`의 순수 함수로 기간·필터·탭을 계산해 그린다. 결석 사유는 관리자 열쇠가 맞을 때만 `getAbsenceReasons`로 따로 받는다.

**Tech Stack:** Google Apps Script(V8), HtmlService, d3 7.8.5(cdnjs), Node `node --test`(vm 로더 `tests/helpers/load.js`)

**Spec:** [manual/superpowers/specs/2026-10-25-dashboard-reference-design.md](../specs/2026-10-25-dashboard-reference-design.md) — 화면 기준은 `reference/dashboard_reference.html`, `reference/REFERENCE.md`

## Global Constraints

- 작업 브랜치: `phase2-dashboard`에 이어서 커밋한다. 커밋 메시지 끝에 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- 문법: ES2019. 모든 `.gs`와 `<script>` 최상위 선언은 `var`/`function`만 (`let`/`const`/화살표 함수는 함수 안에서도 쓰지 않는 기존 코드 습관을 따른다).
- 서버 함수 이름: 화면이 부르는 것만 `_` 없이. 공개 목록 최종값: `doGet, include, onOpen, menuSetup, menuImportRoster, menuLoadTestData, getAppInfo, getClassSheet, saveClassSheet, adminLogin, getDashboardData, getAbsenceReasons`.
- 서버 응답에는 글자·숫자·불리언·배열·객체·`null`만 (Date 금지).
- `getDashboardData` 응답에는 결석 사유가 절대 들어가지 않는다.
- 화면에 이름·사유를 넣을 때는 `esc()` 또는 `textContent`.
- d3 주소: `https://cdnjs.cloudflare.com/ajax/libs/d3/7.8.5/d3.min.js`. Chart.js는 없앤다.
- 화면 글자: 본문 16px, 표 15px, 캡션 14px. 버튼·칩·탭 높이 44px 이상. 375px 폭에서 페이지 가로 스크롤 없음.
- 색은 reference의 `:root` 변수(`--color-fg`, `--color-panel`, `--color-ok`, `--color-bad` 등)를 `Styles.html`에 `.dash` 범위로 옮겨 쓰고, `prefers-color-scheme: dark` 값도 옮긴다.
- 사람 묶음: `role` = `"학생"`, `"담임교사"`, `"행정교사"`. ID 접두어 S / T / H + 4자리.
- 테스트 데이터: `buildTestData('2026-10-18', 8, 20261024)` 기준 주일 `2026-08-30`~`2026-10-18`, 집계 제외 `2026-10-04`('테스트 수련회'). 이 값은 바꾸지 않는다.
- **스펙과 다른 점 (계획에서 정함):** 스펙 5.3은 "9만 자가 넘으면 기억하지 않음"인데, 200명 × 52주면 응답이 약 17만 자라 실제 학년도에서는 기억이 전혀 안 된다. 그래서 응답 JSON을 9만 자 조각으로 나눠 `dash.v1.0`, `dash.v1.1`…에 넣고 조각 수를 `dash.v1.n`에 둔다. 조각이 9개를 넘으면 기억하지 않는다. 지울 때는 `dash.v1.n`만 지운다.
- **스펙과 다른 점 2:** 스펙 8.1은 고른 탭을 주소 뒤 `#trend`에도 남긴다고 했지만, Apps Script 웹앱은 iframe 안에서 돌아 주소 해시가 바깥 주소에 남지 않는다. 탭은 그 휴대폰(`store`)에만 기억한다.
- `src/`를 고친 뒤에는 `node dev/build-deploy.js`로 `deploy/Code.gs`를 다시 만들어 함께 커밋한다(마지막 Task에서 한 번 더 확인).

## Review Focus

1. **반을 옮긴 학생** — 옮기기 전 주는 이전 반 표·이전 반 주별 인원에, 옮긴 뒤 주는 새 반에 센다. 개인 출석률은 모든 기록. → Task 5 `dcWeeklyCounts` 반 이동 테스트, Task 6 `dcRosterView` 이동 학생 테스트.
2. **열쇠가 만료된 관리자** — `getAbsenceReasons`가 오류를 내면 화면은 열쇠를 지우고 사유를 숨긴 채 나머지는 정상으로 보여 준다. → Task 4 서버 오류 테스트, Task 8 `applyReasonsError` 테스트.
3. **아무 기록도 없는 주(미입력 반)와 집계 제외 주가 기간 끝에 있을 때** — 연속 결석은 건너뛰고, "출석 8/10" 분모에서 빠진다. → Task 6 `dcStreaks`, `dcCount` 테스트.
4. **같은 반 동명이인** — 모든 표·상세·목록에서 `display`(학년 붙은 이름)를 쓴다. → Task 3 `display` 테스트, Task 6 `dcRosterView` 테스트.
5. **응답이 기억 한도를 넘거나 조각 하나가 사라졌을 때** — 시트에서 다시 읽어 맞는 답을 준다. → Task 4 서버 기억 테스트.

---

### Task 1: 담임교사 만들기와 명단 정렬

**Files:**
- Modify: `src/Rules.gs` (`KINDS` 근처 76-80행, `rowErrors_`, `buildRoster` 121-175행, `rosterAt` 정렬 252행 근처)
- Test: `tests/rules-roster.test.js`, `tests/rules-membership.test.js`

**Interfaces:**
- Produces:
  - `KINDS = ['학생', '행정교사', '담임교사']`, `UPLOAD_KINDS = ['학생', '행정교사']`
  - `TEACHER_KIND = '담임교사'`
  - `buildRoster(rows, startSunday, stamp)` → 기존 반환값의 `students`·`history` 끝에 담임 줄이 붙는다. 담임 학생ID는 `H0001`부터, 반 순서(`classes`의 `순서`)대로.
  - `rosterAt(...)` 정렬: 담임교사 → (장기결석 아님) 이름순 → 장기결석

- [ ] **Step 1: 실패하는 테스트 쓰기** (`tests/rules-roster.test.js`에 추가, 기존 `['S0001', … 'T0001']` 기대값은 담임 줄이 붙은 값으로 고친다)

```js
test('buildRoster: 반마다 담임교사 한 명을 만든다', () => {
  const rows = [
    { 구분: '학생', 이름: '가', 학년: '1학년', 반: '1반', 담당교사: '김선생' },
    { 구분: '학생', 이름: '나', 학년: '1학년', 반: '2반', 담당교사: '이선생' },
    { 구분: '학생', 이름: '다', 학년: '2학년', 반: '1반', 담당교사: '김선생' },   // 두 반 담당
    { 구분: '학생', 이름: '라', 학년: '1학년', 반: '새친구반', 담당교사: '박선생' },
    { 구분: '행정교사', 이름: '정팀장', 학년: '', 반: '행정팀', 담당교사: '정팀장' }, // 행정교사와 같은 이름
  ];
  const r = plain(R.buildRoster(rows, '2026-01-04', '2026-01-04 09:00'));
  const t = r.students.filter(s => s.구분 === '담임교사');
  assert.deepEqual(t.map(s => [s.학생ID, s.이름, s.반, s.학년]),
    [['H0001', '김선생', '1학년 1반', '1학년'], ['H0002', '이선생', '1학년 2반', '1학년'], ['H0003', '박선생', '새친구반', '']]);
  assert.ok(t.every(s => s.상태 === '재적' && s.등록일 === '2026-01-04'));
  assert.ok(r.history.some(h => h.학생ID === 'H0003' && h.종류 === '등록' && h.이후 === '새친구반'));
  assert.deepEqual(r.students.slice(0, 5).map(s => s.학생ID), ['S0001', 'S0002', 'S0003', 'S0004', 'T0001']);
});
test('buildRoster: 엑셀 구분에 담임교사를 적으면 받지 않는다', () => {
  const r = R.buildRoster([{ 구분: '담임교사', 이름: '김', 학년: '1학년', 반: '1반', 담당교사: '김' }], '2026-01-04', 's');
  assert.deepEqual(plain(r.errors), ['2번째 줄: 담임교사는 담당교사 열에서 자동으로 만들어져요']);
});
```

`tests/rules-membership.test.js`에 추가:

```js
test('rosterAt: 담임교사가 맨 위', () => {
  const d2 = Object.assign({}, data, { students: data.students.concat([{ 학생ID: 'H1', 구분: '담임교사', 이름: '하선생', 학년: '1학년', 반: '1학년 1반', 상태: '재적', 등록일: '2026-01-04' }]) });
  assert.equal(R.rosterAt(d2, '1학년 1반', '2026-10-04')[0].학생ID, 'H1');
});
```

(`data`의 `history`에 H1 등록 이벤트가 없어도 `등록일`로 판정되므로 그대로 둔다.)

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/rules-roster.test.js tests/rules-membership.test.js`
Expected: 새 테스트 3개 FAIL (담임 줄 없음, 오류 문구 다름, 첫 줄이 H1 아님)

- [ ] **Step 3: 구현**
  - `rowErrors_`: `r.구분 === TEACHER_KIND`이면 `line + '번째 줄: 담임교사는 담당교사 열에서 자동으로 만들어져요'` 하나만 내고, 그 밖에 `UPLOAD_KINDS`에 없으면 기존 문구.
  - `buildRoster`: S/T 줄을 만든 뒤 `classes`(순서대로)를 돌며 `담당교사`가 있고, 같은 이름의 `행정교사` 줄이 `valid`에 없고, 이미 만든 담임 이름이 아니면 `{ 학생ID: 'H' + pad4_(n), 구분: '담임교사', 이름, 학년: 반의 학년, 반: 반 key, 상태: '재적', 등록일: startSunday }`를 붙이고 등록 이력도 붙인다.
  - `rosterAt` 정렬 비교 맨 앞에 `(b.구분 === TEACHER_KIND) - (a.구분 === TEACHER_KIND)`.

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: 전부 PASS. (테스트 데이터 인원 검사 `testdata.test.js`가 깨지면 Task 2에서 고치지 말고 여기서 원인을 본다 — 이 Task에서는 학생·행정교사 수 검사는 그대로 통과해야 한다.)

- [ ] **Step 5: 커밋**

```bash
git add src/Rules.gs tests/rules-roster.test.js tests/rules-membership.test.js
git commit -m "feat: 명단에서 담임교사를 자동으로 만들고 반 명단 맨 위에 둔다"
```

---

### Task 2: 테스트 데이터의 담임 출석과 출석 입력 화면 표시

**Files:**
- Modify: `src/TestData.gs` (출석 만들기 반복문), `src/Attendance.html` (`studentHtml`), `src/Styles.html`
- Test: `tests/testdata.test.js`, `tests/attendance-ui.test.js`, `tests/api.test.js`

**Interfaces:**
- Consumes: Task 1의 `TEACHER_KIND`, 담임 줄
- Produces: 테스트 데이터에 담임 26명(행정팀 담당은 행정교사라 빠짐)과 그 출석 기록. 화면 함수 `memberTag(m)` → `'담임'` / `'장기결석'` / `''`

- [ ] **Step 1: 실패하는 테스트 쓰기**

`tests/testdata.test.js`:

```js
test('담임교사 26명과 출석 기록', () => {
  const t = d.students.filter(s => s.구분 === '담임교사');
  assert.equal(t.length, 26);
  assert.ok(t.every(s => /^H\d{4}$/.test(s.학생ID)));
  const rec = d.attendance.filter(a => a.구분 === '담임교사');
  const rate = rec.filter(a => a.상태 === '출석').length / rec.length;
  assert.ok(rate > 0.8 && rate < 0.98, rate);
  assert.equal(d.attendance.filter(a => a.반 === d.cases.emptyClass && a.날짜 === W[7]).length, 0);
});
```

`tests/attendance-ui.test.js`:

```js
test('memberTag', () => {
  assert.equal(V.memberTag(Object.assign(m('H1', ''), { 구분: '담임교사' })), '담임');
  assert.equal(V.memberTag(m('S1', '', '', true)), '장기결석');
  assert.equal(V.memberTag(m('S1', '')), '');
});
```

`tests/api.test.js`:

```js
test('getClassSheet: 담임이 맨 위에 있고 담임교사로 저장된다', () => {
  const ctx = fresh();
  const C = d.cases.emptyClass;
  const ms = plain(ctx.getClassSheet(C, W8)).members;
  assert.equal(ms[0].구분, '담임교사');
  ctx.saveClassSheet(C, W8, ms.map(x => ({ 학생ID: x.학생ID, 상태: '출석', 사유: '' })));
  assert.equal(rowsOf(ctx, C, W8).find(r => r.학생ID === ms[0].학생ID).구분, '담임교사');
});
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/testdata.test.js tests/attendance-ui.test.js tests/api.test.js`
Expected: `담임교사 26명` 테스트는 기록 0건이라 FAIL(나눗셈 NaN), `memberTag` 없음 FAIL. `getClassSheet` 담임 테스트는 Task 1 덕에 통과할 수 있다(그러면 그대로 둔다).

- [ ] **Step 3: 구현**
  - `TestData.gs` 반복문: 담임은 `rand() < 0.9`로 출석, 결석이면 사유 `pick(TEST_REASONS)`. 빈 반(`emptyClass`)의 마지막 주는 담임도 기록하지 않는다(`skipLast`는 학생만 그대로).
  - `Attendance.html`: `function memberTag(m)`을 최상위에 두고, `studentHtml`의 `(장기결석)` 자리에서 `memberTag(m)`가 있으면 `<span class="student-tag">` 안에 넣는다. 담임이면 `student-tag tag-teacher`.
  - `Styles.html`: `.tag-teacher`는 기존 `.student-tag` 크기에 테두리 1px `currentColor`, 둥근 모서리.

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: 전부 PASS

- [ ] **Step 5: 커밋**

```bash
git add src/TestData.gs src/Attendance.html src/Styles.html tests/testdata.test.js tests/attendance-ui.test.js tests/api.test.js
git commit -m "feat: 테스트 데이터에 담임 출석, 출석 입력 화면에 담임 표시"
```

---

### Task 3: 시트 → reference 모양 펼치기 (순수 함수)

**Files:**
- Modify: `src/Stats.gs` (끝에 추가)
- Create: `tests/helpers/dash-data.js`
- Test: `tests/stats-dashboard-data.test.js` (새 파일)

**Interfaces:**
- Consumes: `membershipAt`, `sundaysBetween`, `displayNameMap`, `excludedMap`, `groupBy_`, `GRADES`
- Produces:
  - `buildDashboardData(p)` — `p = { settings, endSunday, stamp, classes, students, history, attendance, excluded }` (`settings`는 `readSettings_()` 모양, `classes`는 반 탭 줄, `excluded`는 집계제외주 줄) → 스펙 5.1 객체. 필드 이름은 스펙 5.1 그대로(`학년도`, `시작주일`, `최근주일`, `기준시각`, `기준: {연속결석, 등반}`, `weeks`, `excluded: [{week, reason}]`, `classes: [{key, grade, name, teacher, kind, order}]`, `roster: [...]`).
  - `buildAbsenceReasons(students, attendance, startSunday)` → 스펙 5.2 배열 (`id`, `person`, `name`, `week`, `reason`). 결석이고 사유가 비지 않은 기록만, 날짜 순.
  - `gradeNumber_(text)` → `'2학년'` → `2`, 그 밖에는 `null`
  - `tests/helpers/dash-data.js`: `module.exports = { makeData, testData }` — `testData`는 `buildTestData('2026-10-18', 8, 20261024)` 결과, `makeData()`는 그 결과로 만든 `buildDashboardData` 응답(`plain`), `endSunday: '2026-10-18'`, `stamp: '2026-10-24 15:00'`, `settings: { 학년도: '2026', 시작주일: '2026-08-30', 연속결석기준: 3, 등반기준: 3 }`.

`moves` 만드는 법 (membershipAt과 결과가 반드시 같게):

```
prev = undefined
weeks를 차례로 돌며 m = membershipAt(student, events, week)
  cur = m ? { cls: m.반, status: m.상태 } : { cls: '', status: '' }
  cur가 prev와 (cls, status) 중 하나라도 다르면 moves.push({ from: week, cls: cur.cls, status: cur.status })
```

(졸업·전출도 `status`에 그대로 담는다. 소속 없음은 `cls: ''`.)

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
const { makeData, testData: d } = require('./helpers/dash-data');
const data = makeData();
const person = id => data.roster.find(p => p.id === id);

test('머리 정보', () => {
  assert.deepEqual([data.학년도, data.시작주일, data.최근주일, data.기준시각], ['2026', '2026-08-30', '2026-10-18', '2026-10-24 15:00']);
  assert.deepEqual(data.기준, { 연속결석: 3, 등반: 3 });
  assert.equal(data.weeks.length, 8);
  assert.deepEqual(data.excluded, [{ week: '2026-10-04', reason: '테스트 수련회' }]);
  assert.deepEqual(data.classes[0], { key: '1학년 1반', grade: 1, name: '1반', teacher: d.classes[0].담당교사, kind: '학생', order: 1 });
  assert.equal(data.classes.find(c => c.key === '행정팀').grade, null);
});
test('사람 한 줄: 1/0/칸 없음', () => {
  const s = person(d.cases.streak);
  assert.deepEqual([s.role, s.grade, s.cls, s.status], ['학생', 2, '2학년 1반', '재적']);
  assert.deepEqual(data.weeks.map(w => (w in s ? s[w] : '없음')), [1, 1, 1, 0, '없음', 0, 0, 0]);
  assert.ok(!('clsAt' in s));
  assert.deepEqual(s.moves, [{ from: '2026-08-30', cls: '2학년 1반', status: '재적' }]);
  assert.equal(data.roster.filter(p => p.role === '담임교사').length, 26);
  assert.equal(data.roster.filter(p => p.role === '행정교사').length, 10);
});
test('반 이동과 장기결석', () => {
  const m = person(d.cases.moved);
  assert.deepEqual(m.clsAt, { '2026-08-30': '1학년 2반', '2026-09-06': '1학년 2반', '2026-09-13': '1학년 2반' });
  assert.deepEqual(m.moves, [{ from: '2026-08-30', cls: '1학년 2반', status: '재적' }, { from: '2026-09-20', cls: '1학년 3반', status: '재적' }]);
  const la = person(d.cases.longAbsent);
  assert.deepEqual(la.moves.map(x => [x.from, x.status]), [['2026-08-30', '재적'], ['2026-09-13', '장기결석']]);
});
test('같은 반 동명이인은 display로 구분', () => {
  const names = d.cases.sameNameSameClass.map(id => person(id).display).sort();
  assert.deepEqual(names, ['김하윤 (2학년)', '김하윤 (3학년)']);
});
test('사유는 펼친 데이터에 없다', () => {
  const json = JSON.stringify(data);
  assert.ok(!json.includes('병원') && !json.includes('reason":"감기'));
});
test('buildAbsenceReasons', () => {
  const S = load(['src/Rules.gs', 'src/Stats.gs']);
  const list = plain(S.buildAbsenceReasons(d.students, d.attendance, '2026-08-30'));
  const sr = d.cases.specialReason;
  assert.deepEqual(list.find(r => r.person === sr.학생ID && r.week === sr.날짜),
    { id: sr.학생ID + '_' + sr.날짜, person: sr.학생ID, name: d.students.find(s => s.학생ID === sr.학생ID).이름, week: sr.날짜, reason: '<b>병원</b> & "검사"' });
  assert.ok(list.every(r => r.reason !== ''));
  assert.ok(!list.some(r => r.week < '2026-08-30'));
});
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/stats-dashboard-data.test.js`
Expected: FAIL `buildDashboardData is not a function`

- [ ] **Step 3: `src/Stats.gs`에 `buildDashboardData`, `buildAbsenceReasons`, `gradeNumber_` 구현**
  - `weeks` = `sundaysBetween(settings.시작주일, endSunday)`. 시작주일이 주일이 아니거나 `endSunday`보다 뒤면 `weeks: []`, `roster`는 날짜 칸 없이.
  - 사람의 `grade`: 담임교사는 반의 학년, 그 밖에는 학생 탭 학년 → `gradeNumber_`.
  - `clsAt`: 그 사람 기록의 `반`이 지금 `반`과 다른 날짜만. 비면 필드를 넣지 않는다.
  - 날짜 칸은 `weeks` 안의 기록만, 출석 1 / 결석 0.

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: 전부 PASS (`public-api.test.js`의 순수 함수 파일 검사도 통과 — Stats.gs에 시트 함수를 쓰지 않는다)

- [ ] **Step 5: 커밋**

```bash
git add src/Stats.gs tests/helpers/dash-data.js tests/stats-dashboard-data.test.js
git commit -m "feat: 시트를 reference 모양 대시보드 데이터로 펼치기"
```

---

### Task 4: 서버 함수와 서버 기억

**Files:**
- Modify: `src/Api.gs` (대시보드 부분 앞에 추가, `saveClassSheet`), `src/Setup.gs` (`importRoster_`, `loadTestData_`), `tests/public-api.test.js`
- Test: `tests/dashboard-data-api.test.js` (새 파일)

**Interfaces:**
- Consumes: Task 3 `buildDashboardData`, `buildAbsenceReasons`; `isAdminToken_`, `cacheGet_`, `cachePut_`, `cacheRemove_`
- Produces:
  - `getDashboardData()` → 스펙 5.1 객체 (공개)
  - `getAbsenceReasons(token)` → 스펙 5.2 배열, 열쇠가 아니면 `throw new Error('다시 로그인해 주세요')` (공개)
  - `DASH_CACHE_KEY = 'dash.v1'`, `DASH_CACHE_SECONDS = 300`, `DASH_CHUNK = 90000`, `DASH_MAX_CHUNKS = 9`
  - `readDashCache_()` → 객체 또는 `null`, `writeDashCache_(json)`, `clearDashCache_()`
- 이 Task에서는 옛 `getDashboard`, `getPersonHistory`를 아직 지우지 않는다(옛 화면이 Task 8까지 쓴다). 그래서 공개 목록 테스트는 이 Task에서 두 함수를 **더한다**: `PUBLIC`에 `getDashboardData`, `getAbsenceReasons` 추가.

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
function fresh() { /* dashboard-api.test.js의 fresh()와 같게: Rules, TestData, Stats, Data, Setup, Auth, Api, fake-data, 비밀번호 pw1234 */ }

test('getDashboardData는 펼친 데이터를 주고 사유는 없다', () => {
  const p = plain(fresh().getDashboardData());
  assert.equal(p.최근주일, '2026-10-18');
  assert.equal(p.기준시각, '2026-10-24 15:00');
  assert.ok(p.roster.length > 200);
  assert.ok(!JSON.stringify(p).includes('병원'));
});
test('두 번째는 기억에서 주고, 저장하면 기억을 지운다', () => {
  const ctx = fresh();
  ctx.getDashboardData();
  let reads = 0;
  const orig = ctx.DB_BACKEND.readTable;
  ctx.DB_BACKEND.readTable = n => { reads++; return orig(n); };
  ctx.getDashboardData();
  assert.equal(reads, 0);
  const C = '3학년 6반';
  const ms = plain(ctx.getClassSheet(C, '2026-10-18')).members;
  ctx.saveClassSheet(C, '2026-10-18', ms.map(m => ({ 학생ID: m.학생ID, 상태: '출석', 사유: '' })));
  const after = plain(ctx.getDashboardData());
  assert.equal(after.roster.find(p => p.id === ms[0].학생ID)['2026-10-18'], 1);
});
test('큰 응답은 조각으로 나눠 기억하고, 조각이 빠지면 다시 읽는다', () => {
  const ctx = fresh();
  const len = JSON.stringify(ctx.getDashboardData()).length;
  assert.equal(ctx.DB_BACKEND.cache['dash.v1.n'], '1');
  ctx.DASH_CHUNK = Math.ceil(len / 3);
  ctx.clearDashCache_();
  const first = JSON.stringify(ctx.getDashboardData());
  assert.equal(ctx.DB_BACKEND.cache['dash.v1.n'], '3');
  delete ctx.DB_BACKEND.cache['dash.v1.1'];
  assert.equal(JSON.stringify(ctx.getDashboardData()), first);
  ctx.DASH_CHUNK = 100;   // 조각 9개 초과
  ctx.clearDashCache_();
  ctx.getDashboardData();
  assert.equal(ctx.DB_BACKEND.cache['dash.v1.n'], undefined);
});
test('테스트 데이터를 다시 만들면 기억을 지운다', () => {
  const ctx = fresh();
  ctx.getDashboardData();
  ctx.loadTestData_();
  assert.equal(ctx.DB_BACKEND.cache['dash.v1.n'], undefined);
});
test('getAbsenceReasons는 열쇠가 맞을 때만', () => {
  const ctx = fresh();
  assert.throws(() => ctx.getAbsenceReasons(''), { message: '다시 로그인해 주세요' });
  assert.throws(() => ctx.getAbsenceReasons('token-999'), { message: '다시 로그인해 주세요' });
  const { token } = ctx.adminLogin('pw1234');
  const list = plain(ctx.getAbsenceReasons(token));
  assert.ok(list.some(r => r.reason === '<b>병원</b> & "검사"'));
});
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/dashboard-data-api.test.js tests/public-api.test.js`
Expected: FAIL `getDashboardData is not a function`, 공개 목록 불일치

- [ ] **Step 3: 구현**
  - `getDashboardData`: `readDashCache_()`가 있으면 그것, 없으면 `buildDashboardData({ settings: readSettings_(), endSunday: defaultSunday(todayKey_()), stamp: nowStamp_(), classes: readTable_('반'), students: readTable_('학생'), history: readTable_('변경이력'), attendance: readTable_('출석'), excluded: excludedWeeks_()로 만든 {날짜, 사유} })` 후 `writeDashCache_`. 반 탭 줄의 `_row`는 넘기지 않아도 된다(`buildDashboardData`가 필요한 필드만 꺼냄).
  - `readDashCache_`: `n`을 읽고 `0..n-1` 조각이 하나라도 `null`이면 `null`. 이어 붙여 `JSON.parse`, 실패해도 `null`.
  - `writeDashCache_`: 조각 수가 `DASH_MAX_CHUNKS`를 넘으면 아무것도 안 한다. 조각을 먼저 쓰고 `n`을 마지막에 쓴다. 모두 `DASH_CACHE_SECONDS`.
  - `clearDashCache_`: `cacheRemove_('dash.v1.n')`.
  - `saveClassSheet`: `withLock_` 안 저장 뒤 `clearDashCache_()`. `importRoster_`, `loadTestData_`도 끝에 `clearDashCache_()`.
  - `getAbsenceReasons`: `isAdminToken_(token)` 아니면 오류. 맞으면 `buildAbsenceReasons(readTable_('학생'), readTable_('출석'), readSettings_().시작주일)`.

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: 전부 PASS

- [ ] **Step 5: 커밋**

```bash
git add src/Api.gs src/Setup.gs tests/dashboard-data-api.test.js tests/public-api.test.js
git commit -m "feat: getDashboardData와 getAbsenceReasons, 대시보드 서버 기억"
```

---

### Task 5: 화면 계산 1 — 소속, 칸, 기간, 주별 인원

**Files:**
- Create: `src/DashCalc.html` (`<script>` 하나 안에 함수만)
- Test: `tests/dashcalc-weekly.test.js`, `tests/dashcalc-reference.test.js`

**Interfaces:**
- Consumes: Task 3의 데이터 모양 (`tests/helpers/dash-data.js`의 `makeData()`)
- Produces (모두 `DashCalc.html` 최상위 함수, 서버 함수에 의존하지 않음):
  - `DC_ACTIVE = ['재적', '장기결석']`
  - `dcMemberAt(person, week)` → `{ cls, status }` 또는 `null` (`moves`에서 `from <= week`인 마지막 것, `cls === ''`이면 `null`)
  - `dcClassAt(person, week)` → 그 주 기록의 반 (`clsAt[week]` 또는 `cls`)
  - `dcIsExcluded(data, week)` → 사유 글자 또는 `null`
  - `dcCell(data, person, week)` → `{ state: 'o'|'x'|'-'|null, excluded: bool }`. 기록이 있으면 o/x, 없고 그 주 활동 소속(`DC_ACTIVE`)이면 `-`, 아니면 `null`
  - `dcRange(data, sel)` — `sel = { quick: '10w'|'26w'|'year'|null, start, end }` → `{ weeks: [...], quick }`. `quick`가 `null`이면 `start`·`end`(뒤바뀌면 바꿈, 학년도 밖은 자름). `10w`는 마지막 10주, `26w`는 마지막 26주, `year`는 전체. `start`/`end`가 빈 직접 선택은 `10w`로 본다.
  - `dcWeekNo(data, week)` → `data.weeks.indexOf(week) + 1`
  - `dcGroups(data)` → `[{ id, label, kind: 'all'|'grade'|'class' }]` 순서: `students` '전체 학생', `teachers` '전체 담임교사', `admin` '행정팀', `g1`~`g3` 'N학년 전체'(그 학년 반이 있을 때만), `c:<반 key>` 반 key(학생 반만, `classes` 순서)
  - `dcWeeklyCounts(data, groupId, weeks)` → `[{ week, present, absent, pending, enrolled, excluded }]`
  - `dcMonthlyAverages(rows)` → `[{ month: 'YYYY-MM', average, weeks }]` (제외 주 뺌, 소수 첫째 자리, 달 오름차순)

`dcWeeklyCounts`의 그 주 그 묶음 사람 판정 (스펙 7장, 기존 `weeklyCounts`와 같은 규칙):

```
묶음 → (role, 반 집합): students/gN/c:key → role '학생' + 해당 반들, teachers → '담임교사' + 모든 반, admin → '행정교사' + kind '행정교사' 반들
사람 p가 그 주에 셈에 들어가는 조건 = role 일치 그리고 (
   (m = dcMemberAt(p, week)) && 반 집합에 m.cls && DC_ACTIVE에 m.status
   또는 week in p && 반 집합에 dcClassAt(p, week) )
enrolled = 들어간 사람 수, present/absent = 그중 p[week] 1/0이면서 dcClassAt이 반 집합에 있는 사람, pending = enrolled - present - absent (0 아래면 0)
```

- [ ] **Step 1: 실패하는 테스트 쓰기**

`tests/dashcalc-weekly.test.js`:

```js
const { load, plain } = require('./helpers/load');
const { makeData, testData: d } = require('./helpers/dash-data');
const C = load(['src/DashCalc.html']);
const data = makeData();
const P = id => data.roster.find(p => p.id === id);

test('dcMemberAt, dcClassAt, dcCell', () => {
  const m = P(d.cases.moved);
  assert.deepEqual(plain(C.dcMemberAt(m, '2026-09-13')), { cls: '1학년 2반', status: '재적' });
  assert.deepEqual(plain(C.dcMemberAt(m, '2026-09-20')), { cls: '1학년 3반', status: '재적' });
  assert.equal(C.dcClassAt(m, '2026-09-13'), '1학년 2반');
  const s = P(d.cases.streak);
  assert.deepEqual(plain(C.dcCell(data, s, '2026-09-27')), { state: '-', excluded: false });
  assert.deepEqual(plain(C.dcCell(data, s, '2026-10-04')), { state: 'x', excluded: true });
  assert.deepEqual(plain(C.dcCell(data, s, '2026-08-30')), { state: 'o', excluded: false });
});
test('dcRange', () => {
  assert.equal(C.dcRange(data, { quick: '10w' }).weeks.length, 8);
  assert.deepEqual(plain(C.dcRange(data, { quick: null, start: '2026-10-20', end: '2026-09-10' }).weeks), ['2026-09-13', '2026-09-20', '2026-09-27', '2026-10-04', '2026-10-11', '2026-10-18']);
  assert.deepEqual(plain(C.dcRange(data, { quick: null, start: '2026-01-01', end: '2026-08-31' }).weeks), ['2026-08-30']);
  assert.equal(C.dcRange(data, { quick: null, start: '', end: '' }).quick, '10w');
  assert.equal(C.dcWeekNo(data, '2026-10-18'), 8);
});
test('dcGroups', () => {
  const g = plain(C.dcGroups(data));
  assert.deepEqual(g.slice(0, 6).map(x => x.id), ['students', 'teachers', 'admin', 'g1', 'g2', 'g3']);
  assert.ok(g.some(x => x.id === 'c:성경고사반'));
  assert.ok(!g.some(x => x.id === 'c:행정팀'));
});
test('dcWeeklyCounts: 묶음별 인원과 미입력, 제외', () => {
  const last = plain(C.dcWeeklyCounts(data, 'students', data.weeks)).pop();
  const studentsNow = data.roster.filter(p => p.role === '학생' && ['재적', '장기결석'].includes(p.status)).length;
  assert.equal(last.enrolled, studentsNow);
  assert.ok(last.pending >= 6 + 2);                     // 빈 반 전체 + 일부 반 2명
  const t = plain(C.dcWeeklyCounts(data, 'teachers', data.weeks))[0];
  assert.equal(t.enrolled, 26);
  assert.equal(plain(C.dcWeeklyCounts(data, 'admin', data.weeks))[0].enrolled, 10);
  assert.equal(plain(C.dcWeeklyCounts(data, 'students', data.weeks))[5].excluded, '테스트 수련회');
});
test('dcWeeklyCounts: 반 이동 학생은 그 주 소속 반에서 센다', () => {
  const before = plain(C.dcWeeklyCounts(data, 'c:1학년 2반', ['2026-09-13']))[0];
  const after = plain(C.dcWeeklyCounts(data, 'c:1학년 2반', ['2026-09-20']))[0];
  assert.equal(before.enrolled - after.enrolled, 1);
});
test('dcMonthlyAverages는 제외 주를 뺀다', () => {
  const rows = [{ week: '2026-09-27', present: 150, excluded: null }, { week: '2026-10-04', present: 40, excluded: '수련회' }, { week: '2026-10-11', present: 148, excluded: null }, { week: '2026-10-18', present: 141, excluded: null }];
  assert.deepEqual(plain(C.dcMonthlyAverages(rows)), [{ month: '2026-09', average: 150, weeks: 1 }, { month: '2026-10', average: 144.5, weeks: 2 }]);
});
```

`tests/dashcalc-reference.test.js` (reference 숫자와 맞춰 보기, 주별 부분):

```js
const raw = JSON.parse(fs.readFileSync(path.join(__dirname, '..', 'reference', 'attendance_2026.json'), 'utf8'));
function fromReference(rows) {
  const weeks = Object.keys(rows[0]).filter(k => /^\d{4}-\d{2}-\d{2}$/.test(k)).sort();
  const cls = c => c.split('-')[0] + '학년 ' + c.split('-')[1] + '반';
  const roster = rows.map(r => Object.assign({}, r, { id: r.name, display: r.name, role: r.role === '교사' ? '담임교사' : '학생', cls: cls(r.cls), status: '재적', moves: [{ from: weeks[0], cls: cls(r.cls), status: '재적' }] }));
  const keys = [...new Set(roster.map(r => r.cls))].sort();
  return { 시작주일: weeks[0], 최근주일: weeks[weeks.length - 1], weeks, excluded: [], 기준: { 연속결석: 3, 등반: 3 },
    classes: keys.map((k, i) => ({ key: k, grade: Number(k[0]), name: k.slice(4), teacher: '', kind: '학생', order: i + 1 })), roster };
}
const data = fromReference(raw);
test('reference와 같은 전체 학생 주별 출석 인원', () => {
  const expected = data.weeks.map(w => raw.filter(r => r.role === '학생' && Number(r[w]) === 1).length);
  assert.deepEqual(plain(C.dcWeeklyCounts(data, 'students', data.weeks)).map(r => r.present), expected);
  assert.equal(C.dcWeeklyCounts(data, 'students', data.weeks)[0].enrolled, raw.filter(r => r.role === '학생').length);
});
```

(`fromReference`는 Task 6이 재사용하도록 `tests/helpers/reference-data.js`로 빼서 `module.exports = { raw, fromReference }`로 둔다.)

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/dashcalc-weekly.test.js tests/dashcalc-reference.test.js`
Expected: FAIL `ENOENT src/DashCalc.html`

- [ ] **Step 3: `src/DashCalc.html`에 위 함수 구현.** 파일 첫 줄 주석: `// 대시보드 계산. 서버가 보낸 데이터(getDashboardData)만 받는 순수 함수. 화면과 Node 테스트가 함께 읽는다.`

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: 전부 PASS

- [ ] **Step 5: 커밋**

```bash
git add src/DashCalc.html tests/dashcalc-weekly.test.js tests/dashcalc-reference.test.js tests/helpers/reference-data.js
git commit -m "feat: 화면 계산 - 소속, 칸, 기간, 주별 인원"
```

---

### Task 6: 화면 계산 2 — 사람별 표, 출석률, 장기결석, 등반, 상세

**Files:**
- Modify: `src/DashCalc.html`
- Test: `tests/dashcalc-people.test.js`, `tests/dashcalc-reference.test.js`

**Interfaces:**
- Consumes: Task 5 함수
- Produces:
  - `dcCount(data, person, weeks)` → `{ present, total }` (total = 제외 주가 아닌 주의 1/0 수). 표시는 화면이 `present + '/' + total`, total 0이면 `'—'`
  - `dcRate(data, person, from, to)` → 0~100 정수(반올림) 또는 `null`. 제외 주 뺌, `from`/`to` 없으면 전체
  - `dcMonths(weeks)` → 기간에 걸친 달 `'YYYY-MM'`, 최근 달부터
  - `dcRateTable(data, opt)` — `opt = { role, classKey, months, includeInactive }` (`classKey`: `''` 전체, `'1학년'` 학년, 그 밖에 반 key, 학생일 때만 씀) → `[{ person, year, months: [rate|null] }]`. 정렬: 반 순서 → `display` → `id`. 기본은 `DC_ACTIVE` 상태만.
  - `dcStreaks(data)` → `[{ person, grade, classLabel, streak, fromWeek, toWeek, fromNo, toNo, lastPresent }]` (재적 학생만, 연속 ≥ `data.기준.연속결석`, `lastPresent`는 주일 키 또는 `''`). 정렬: streak 내림 → grade 오름(null은 뒤) → display
  - `dcLongAbsent(data)` → `[{ person, grade, classLabel, since, lastPresent }]` (상태 장기결석인 학생, `since` = `moves`에서 장기결석이 시작된 `from`, 없으면 `''`)
  - `dcPromotions(data)` → `[{ person, grade, count }]` (지금 새친구반·활동 상태 학생, 새친구반으로 출석한 횟수(`dcClassAt === '새친구반'`, 제외 주 뺌) ≥ `data.기준.등반`, count 내림 → display)
  - `dcClassLabel(data, key)` → 반 key 그대로 (학년 무관 반도 그대로). 표시용 한 곳.
  - `dcReasonMap(list)` → `{ '<person>_<week>': reason }`
  - `dcPersonDetail(data, personId, weeks, reasonMap)` → `{ person, present, absent, strip: [{ week, state, excluded }], absences: [{ week, weekNo, reason }], reasonsShown }`. `absences`는 기간 안 결석(제외 주 포함하되 `excluded: true` 표시 안 함 — 결석 목록에는 제외 주 결석도 넣는다), 최근부터. `reasonMap`이 `null`이면 `reason: null`, `reasonsShown: false`; 있으면 사유 글자 또는 `''`.
  - `dcRosterView(data, view, weeks)` — `view` = `'all'`|`'teachers'`|`'admin'`|반 key → `[{ id, title, withClass, rows: [{ person, cells: [dcCell...], count, hot }] }]`
    - `teachers` 카드: 담임교사 활동 상태, 반 순서 → display. `withClass: true`
    - `admin` 카드: 행정교사 활동 상태, display 순
    - 반 카드: 지금 `cls === key`이고 활동 상태인 사람 + 기간 안에 `dcClassAt === key` 기록이 있는 사람. 순서: 담임교사 → 재적 이름순 → 장기결석. 반 카드 안의 칸은 그 주 `dcClassAt`(기록) 또는 `dcMemberAt`(기록 없음)이 이 반일 때만 값, 아니면 `{ state: null }`
    - `all`: teachers, admin, 학생 반들(classes 순서)
    - `hot`: `dcStreaks`에 든 사람

연속 결석 세기 (기존 `streakOf`와 같은 규칙):

```
data.weeks를 뒤에서부터: 제외 주 또는 칸 없음 → 건너뜀, 1 → 멈춤(lastPresent = 그 주), 0 → streak++ (처음 0이 toWeek, 마지막 0이 fromWeek)
```

- [ ] **Step 1: 실패하는 테스트 쓰기** (`tests/dashcalc-people.test.js`)

```js
test('dcCount와 dcRate는 미입력·제외 주를 뺀다', () => {
  const s = P(d.cases.streak);
  assert.deepEqual(plain(C.dcCount(data, s, data.weeks)), { present: 3, total: 6 });
  assert.equal(C.dcRate(data, s), 50);
  assert.equal(C.dcRate(data, s, '2026-10-01', '2026-10-31'), 0);
  assert.equal(C.dcRate(data, P(d.cases.streak), '2026-12-01', '2026-12-31'), null);
});
test('dcMonths와 dcRateTable', () => {
  assert.deepEqual(plain(C.dcMonths(data.weeks)), ['2026-10', '2026-09', '2026-08']);
  const rows = plain(C.dcRateTable(data, { role: '학생', classKey: '2학년 1반', months: ['2026-10', '2026-09'], includeInactive: false }));
  const r = rows.find(x => x.person.id === d.cases.streak);
  assert.deepEqual([r.year, r.months], [50, [0, 67]]);
  assert.equal(plain(C.dcRateTable(data, { role: '행정교사', classKey: '', months: [], includeInactive: false })).length, 10);
  assert.ok(plain(C.dcRateTable(data, { role: '학생', classKey: '1학년', months: [] })).every(x => x.person.cls.startsWith('1학년 ')));
});
test('dcStreaks: 미입력·제외 주 건너뛰고, 장기결석 상태는 빼고', () => {
  const list = plain(C.dcStreaks(data));
  const s = list.find(x => x.person.id === d.cases.streak);
  // 10/18 결, 10/11 결, 10/04 제외(건너뜀), 9/27 미입력(건너뜀), 9/20 결, 9/13 출석에서 멈춤
  assert.deepEqual([s.streak, s.fromWeek, s.toWeek, s.fromNo, s.toNo, s.lastPresent], [3, '2026-09-20', '2026-10-18', 4, 8, '2026-09-13']);
  assert.ok(!list.some(x => x.person.id === d.cases.longAbsent));
  assert.ok(list.every((x, i) => i === 0 || list[i - 1].streak >= x.streak));
});
test('dcLongAbsent', () => {
  const la = plain(C.dcLongAbsent(data)).find(x => x.person.id === d.cases.longAbsent);
  assert.deepEqual([la.since, la.lastPresent], ['2026-09-13', '2026-09-06']);
});
test('dcPromotions는 제외 주 출석을 세지 않는다', () => {
  const list = plain(C.dcPromotions(data));
  assert.deepEqual(list.find(x => x.person.id === d.cases.promoteYes).count, 3);
  assert.ok(!list.some(x => x.person.id === d.cases.promoteNo));
});
test('dcPersonDetail: 사유는 열쇠 있을 때만', () => {
  const sr = d.cases.specialReason;
  const none = plain(C.dcPersonDetail(data, sr.학생ID, data.weeks, null));
  assert.equal(none.reasonsShown, false);
  assert.ok(none.absences.every(a => a.reason === null));
  const map = C.dcReasonMap([{ id: 'x', person: sr.학생ID, name: '', week: sr.날짜, reason: '<b>병원</b> & "검사"' }]);
  const shown = plain(C.dcPersonDetail(data, sr.학생ID, data.weeks, map));
  assert.equal(shown.absences.find(a => a.week === sr.날짜).reason, '<b>병원</b> & "검사"');
  assert.equal(shown.absences[0].week >= shown.absences[shown.absences.length - 1].week, true);
  assert.equal(shown.strip.length, data.weeks.length);
});
test('dcRosterView: 반 카드 순서와 이동 학생', () => {
  const [card] = plain(C.dcRosterView(data, '1학년 4반', data.weeks));
  assert.equal(card.rows[0].person.role, '담임교사');
  assert.equal(card.rows[card.rows.length - 1].person.id, d.cases.longAbsent);
  const old = plain(C.dcRosterView(data, '1학년 2반', data.weeks))[0].rows.find(r => r.person.id === d.cases.moved);
  assert.ok(old.cells.slice(0, 3).every(c => c.state === 'o' || c.state === 'x'));
  assert.ok(old.cells.slice(3).every(c => c.state === null));
  const now = plain(C.dcRosterView(data, '1학년 3반', data.weeks))[0].rows.find(r => r.person.id === d.cases.moved);
  assert.ok(now.cells.slice(0, 3).every(c => c.state === null));
  const all = plain(C.dcRosterView(data, 'all', data.weeks));
  assert.deepEqual(all.slice(0, 2).map(c => c.id), ['teachers', 'admin']);
  assert.equal(all[0].withClass, true);
  const nc = plain(C.dcRosterView(data, '새친구반', data.weeks))[0].rows.map(r => r.person.display);
  assert.ok(nc.includes('김하윤 (2학년)') && nc.includes('김하윤 (3학년)'));
});
```

`tests/dashcalc-reference.test.js`에 추가:

```js
test('reference와 같은 3주 이상 연속 결석 목록', () => {
  const weeks = data.weeks;
  const expected = raw.filter(r => r.role === '학생').map(r => {
    let s = 0; for (let i = weeks.length - 1; i >= 0 && Number(r[weeks[i]]) === 0; i--) s++;
    return [r.name, s];
  }).filter(x => x[1] >= 3).sort((a, b) => a[0] < b[0] ? -1 : 1);
  const got = plain(C.dcStreaks(data)).map(x => [x.person.id, x.streak]).sort((a, b) => a[0] < b[0] ? -1 : 1);
  assert.deepEqual(got, expected);
});
```


- [ ] **Step 2: 실패 확인**

Run: `node --test tests/dashcalc-people.test.js tests/dashcalc-reference.test.js`
Expected: FAIL `dcCount is not a function`

- [ ] **Step 3: `src/DashCalc.html`에 위 함수 구현**

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: 전부 PASS

- [ ] **Step 5: 커밋**

```bash
git add src/DashCalc.html tests/dashcalc-people.test.js tests/dashcalc-reference.test.js
git commit -m "feat: 화면 계산 - 출석부 표, 출석률, 연속 결석, 장기결석, 등반, 상세"
```

---

### Task 7: 새 대시보드 화면 뼈대와 주차별 출석 현황 탭

**Files:**
- Modify (새로 씀): `src/Dashboard.html`
- Modify: `src/Index.html` (`include('Dashboard')` 앞에 `<?!= include('DashCalc') ?>`), `src/Styles.html` (옛 대시보드 스타일을 지우고 `.dash` 스타일 추가), `dev/mock-run.js` (`?nod3=1`)
- Test: `tests/dashboard-ui.test.js` (새 내용으로 바꿈)

**Interfaces:**
- Consumes: Task 4 서버 함수, Task 5·6 `dc*` 함수, `App.html`의 `callServer`, `esc`, `loadScript`, `promptDialog`, `store`, `sessionStore`
- Produces (Dashboard.html 최상위, 테스트 대상):
  - `D3_URL` (Global Constraints 값), `DASH_TABS = [{ id: 'trend', label: '주차별 출석 현황' }, { id: 'roster', label: '반별 출석부' }, { id: 'rates', label: '개인별 출석률' }, { id: 'absence', label: '장기결석자 관리' }]`, `DASH_TAB_KEY = 'dashboard.tab'`
  - `adminKey` (지금 코드 그대로 유지)
  - `md(week)` → `'10/25'`, `dotDate(week)` → `'2026.10.25'`, `rangeLabel(weeks)` → `'2026.08.23부터 2026.10.25까지 주일 10회'` 또는 `'선택한 기간에 기록된 주일이 없어요'`
  - `summaryLine(data)` → `{ week: '10/18', present, enrolled, streaks, excluded }` (학생 묶음 최근 주, `dcStreaks` 수)
  - `stampLabel(stamp)` → `'2026-10-24 15:00'` → `'오후 3:00 기준'`
  - `DashboardView.start()` — 상태 `{ data, reasons: map|null, tab, sel: {quick, start, end}, group, rosterView, rateRole, rateClass, includeInactive, absenceGrade, who }`
- 미리보기: `dev/mock-run.js`에서 `params.get('nod3') === '1'`이면 `window.PREVIEW_NO_D3 = true`. Dashboard는 d3를 부를 때 이 값이 참이면 바로 실패로 처리.

화면 동작 (스펙 8.1, 8.2):
- 시작: 자리표시 → `callServer('getDashboardData')`. 3초가 넘으면 "불러오는 중이에요…". 실패하면 "대시보드를 불러오지 못했어요" + 다시 시도.
- `data.weeks`가 비면 "설정 탭에서 시작주일을 확인해 주세요"만.
- 열쇠가 있으면 `getAbsenceReasons`를 같이 부른다(실패는 Task 8의 `applyReasonsError`).
- 머리: 제목, 관리자 버튼(로그인: `promptDialog('관리자 비밀번호', '확인', '취소')` → `adminLogin` → `adminKey.set` → `getAbsenceReasons`), 요약 줄 + `stampLabel` + 새로 고침(다시 `getDashboardData`).
- 탭 줄, 기간 줄(1·2·3탭; 날짜 input `min=시작주일`, `max=최근주일`, 칩 3개, `rangeLabel`).
- 주차별 탭: 보기 select(`dcGroups`, optgroup 전체/학년별/반별) → `dcWeeklyCounts` → d3 막대(reference `drawTrend` 그대로 옮기되 막대 위는 출석 인원만, 괄호 출석률 없음, 제외 주 막대 `var(--cds-chart-reference)` 색 + "제외", 말풍선은 날짜·출석·결석·미입력·제외 사유, `pointerdown`에도 말풍선) → 월별 평균 표 → `<details>` 숫자로 보기 표(d3 실패 시 `open`).
- 다른 탭은 이 Task에서 "준비 중" 자리만 둔다.

- [ ] **Step 1: 실패하는 테스트 쓰기** (`tests/dashboard-ui.test.js`, `load(['src/App.html', 'src/DashCalc.html', 'src/Dashboard.html'])`)

```js
test('날짜 표시', () => {
  assert.equal(V.md('2026-10-04'), '10/4');
  assert.equal(V.dotDate('2026-10-04'), '2026.10.04');
  assert.equal(V.rangeLabel(['2026-08-23', '2026-10-25']), '2026.08.23부터 2026.10.25까지 주일 2회');
  assert.equal(V.rangeLabel([]), '선택한 기간에 기록된 주일이 없어요');
  assert.equal(V.stampLabel('2026-10-24 15:00'), '오후 3:00 기준');
  assert.equal(V.stampLabel('2026-10-24 09:05'), '오전 9:05 기준');
});
test('summaryLine', () => {
  const s = plain(V.summaryLine(makeData()));
  assert.equal(s.week, '10/18');
  assert.ok(s.enrolled > 170 && s.present < s.enrolled);
  assert.ok(s.streaks >= 1);
  assert.equal(s.excluded, null);
});
test('탭 목록', () => {
  assert.deepEqual(plain(V.DASH_TABS).map(t => t.label), ['주차별 출석 현황', '반별 출석부', '개인별 출석률', '장기결석자 관리']);
});
test('관리자 열쇠는 브라우저 저장소가 막혀도 이 화면에서는 기억한다', () => { /* 지금 테스트 그대로 */ });
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/dashboard-ui.test.js`
Expected: FAIL `V.md is not a function`

- [ ] **Step 3: 구현** (위 화면 동작대로. `Index.html` include 추가, `Styles.html`에 reference 색 변수·`.dash-*` 클래스(카드, 칩, 탭, 기간 줄, 말풍선, 표)를 글자 크기 규칙에 맞게 옮김. 옛 Chart.js·요약 카드 스타일 삭제.)

- [ ] **Step 4: 테스트와 미리보기 확인**

Run: `npm test` → Expected: 전부 PASS
미리보기(`.claude/launch.json`의 `preview`, `?page=dashboard&reset=1`, 375×812):
- 요약 줄, 탭 4개, 기간 칩(최근 10주 눌림), 막대 8개(제외 주 회색 "제외"), 재적 점선
- 보기 select를 "전체 담임교사"로 → 재적 26명
- `?page=dashboard&nod3=1` → 숫자로 보기 표가 펼쳐짐
- `?page=dashboard&fail=getDashboardData` → 불러오지 못했어요 + 다시 시도
- 페이지 가로 스크롤 없음 (`document.documentElement.scrollWidth <= 375`)

- [ ] **Step 5: 커밋**

```bash
git add src/Dashboard.html src/Index.html src/Styles.html dev/mock-run.js tests/dashboard-ui.test.js
git commit -m "feat: 새 대시보드 뼈대와 주차별 출석 현황 탭"
```

---

### Task 8: 반별 출석부, 개인별 출석률, 장기결석자 관리 탭과 상세 패널, 옛 대시보드 서버 코드 정리

**Files:**
- Modify: `src/Dashboard.html`, `src/Styles.html`
- Modify: `src/Api.gs` (`getDashboard`, `getPersonHistory`, `chosenClasses_`, `classOptions_`, `sumCounts_`, `ZERO_COUNTS` 삭제), `src/Stats.gs` (`periodRange`, `monthsBetween`, `rateOf`, `rateTable`, `streakOf`, `streakAlerts`, `promotionCandidates`, `weeklyCounts`, `monthlyAverages`, `firstOfMonth_`, `laterKey_`, `earlierKey_`, `PERIOD_ERROR` 삭제 — `displayNameMap`, `excludedMap`, `isExcluded_`, `NEWCOMER_CLASS`, Task 3 함수는 남김), `tests/public-api.test.js` (`getDashboard`, `getPersonHistory` 빼기)
- Delete: `tests/dashboard-api.test.js`, `tests/stats-alerts.test.js`, `tests/stats-counts.test.js`, `tests/stats-rate.test.js` (같은 사례는 Task 5·6 테스트가 맡음)
- Test: `tests/dashboard-ui.test.js`

**Interfaces:**
- Consumes: Task 6 `dcRosterView`, `dcRateTable`, `dcMonths`, `dcStreaks`, `dcLongAbsent`, `dcPromotions`, `dcPersonDetail`, `dcReasonMap`, `dcCount`
- Produces (Dashboard.html 최상위, 테스트 대상):
  - `cellHtml(cell, hasReason)` → 칸 HTML. `o`: `<span class="dash-badge is-o" aria-label="출석"></span>`, `x`: `<span class="dash-badge is-x[ has-reason]" aria-label="결석">결</span>`, `-`: `<span class="dash-badge is-pending" aria-label="미입력">–</span>`, `null`: `''`. `excluded`면 바깥 `td`에 `is-excluded` (td 클래스는 화면 코드가 붙임)
  - `countLabel(c)` → `'3/6'` 또는 `'—'`
  - `rateLabel(rate)` → `'50%'` / `'—'`
  - `streakRow(x)` → `[display, classLabel, '4주 연속', '4주차부터 8주차까지', '9/20~10/18', '9/13' 또는 '없음']`
  - `applyReasonsError(state, err)` → 오류 문구가 `다시 로그인해 주세요`이면 `adminKey.clear()`, `state.reasons = null`, `true` 반환. 그 밖의 오류는 `state.reasons = null`, `false`(사유 없이 계속).

화면 동작 (스펙 8.3~8.5):
- 반별 출석부: 범례 줄, 보기 select(전체 / 교사별 출석 현황 / 행정팀 / 각 반), 카드 격자, 표(이름 열 고정, 가로 스크롤, 제외 주 머리글 회색 + "제외", 빨간 이름 = `hot`, 장기결석 표시). 이름·"결" 칸 `click` → `state.who` → 표 위 상세 패널(`dcPersonDetail`): 제목 "이름 출석 이력", 설명 줄, 띠, 결석 목록(`dotDate (N주차)` + 사유/“사유 미입력”), 관리자 아님이면 "사유는 관리자만 볼 수 있어요" + 로그인 버튼, 닫기. 컴퓨터 마우스오버 말풍선(관리자일 때만 사유).
- 개인별 출석률: 칩 학생/담임교사/행정팀, 학생이면 반 select(전체, 학년 전체, 반), "졸업·전출 포함" 체크, 표(이름 고정, 반, 연간, 월별 `dcMonths(기간)`, 장기결석 표시), 이름 누르면 같은 상세 패널(이 탭 안 위쪽).
- 장기결석자 관리: 기간 줄 숨김, 학년 칩(전체/1/2/3학년 + 목록 1 인원), 목록 1(4주 이상 붉게 = `streak >= 기준 + 1`), 목록 2, 목록 3, 비면 "해당하는 학생이 없어요", 이름 누르면 상세 패널.
- 탭·보기·칩 선택은 `store`에 기억 (`dashboard.tab`, `dashboard.rosterView`, `dashboard.rateRole`).

- [ ] **Step 1: 실패하는 테스트 쓰기** (`tests/dashboard-ui.test.js`에 추가)

```js
test('cellHtml', () => {
  assert.match(V.cellHtml({ state: 'o' }, false), /is-o/);
  assert.equal(V.cellHtml({ state: 'x' }, true), '<span class="dash-badge is-x has-reason" aria-label="결석">결</span>');
  assert.match(V.cellHtml({ state: '-' }, false), /–/);
  assert.equal(V.cellHtml({ state: null }, false), '');
});
test('countLabel, rateLabel, streakRow', () => {
  assert.equal(V.countLabel({ present: 3, total: 6 }), '3/6');
  assert.equal(V.countLabel({ present: 0, total: 0 }), '—');
  assert.equal(V.rateLabel(50), '50%');
  assert.equal(V.rateLabel(null), '—');
  const row = { person: { display: '강현성' }, classLabel: '2학년 1반', streak: 4, fromNo: 4, toNo: 8, fromWeek: '2026-09-20', toWeek: '2026-10-18', lastPresent: '2026-09-13' };
  assert.deepEqual(plain(V.streakRow(row)), ['강현성', '2학년 1반', '4주 연속', '4주차부터 8주차까지', '9/20~10/18', '9/13']);
  assert.equal(V.streakRow(Object.assign({}, row, { lastPresent: '' }))[5], '없음');
});
test('applyReasonsError', () => {
  V.adminKey.set('t');
  const st = { reasons: {} };
  assert.equal(V.applyReasonsError(st, new Error('다시 로그인해 주세요')), true);
  assert.equal(V.adminKey.get(), null);
  assert.equal(st.reasons, null);
  V.adminKey.set('t');
  assert.equal(V.applyReasonsError(st, new Error('인터넷 연결을 확인해 주세요')), false);
  assert.equal(V.adminKey.get(), 't');
  V.adminKey.clear();
});
```

`tests/public-api.test.js`: `PUBLIC`을 Global Constraints의 최종 목록으로.

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/dashboard-ui.test.js tests/public-api.test.js`
Expected: FAIL `V.cellHtml is not a function`, 공개 목록에 `getDashboard`가 남음

- [ ] **Step 3: 구현** (위 화면 동작대로 3탭과 상세 패널. 옛 서버 함수·Stats 함수·테스트 파일 삭제. `dev/build-preview.js`의 `SERVER_FILES`는 그대로 — Stats.gs는 남아 있다.)

- [ ] **Step 4: 테스트와 미리보기 확인**

Run: `npm test` → Expected: 전부 PASS
미리보기(375×812, `?page=dashboard&reset=1`):
- 반별 출석부: 전체 보기에 교사별 출석 현황 → 행정팀 → 반 카드. 1학년 4반 맨 아래 장기결석 표시, 2학년 1반 빨간 이름
- "결" 칸 누르기 → 상세 패널, "사유는 관리자만 볼 수 있어요"
- 관리자 로그인 `test1234` → 결석 칸에 점, 상세 패널에 사유(3학년 1반 첫 학생의 `<b>병원</b> & "검사"`가 글자 그대로 보임)
- 개인별 출석률: 학생/담임교사/행정팀 칩, 월 열 10월·9월·8월
- 장기결석자 관리: 세 목록, 학년 칩 인원
- 출석 입력(`?page=attendance`)에서 3학년 6반 10/18 저장 → 대시보드 새로 고침 → 주별 미입력이 줄어듦
- 페이지 가로 스크롤 없음

- [ ] **Step 5: 커밋**

```bash
git add -A src tests
git commit -m "feat: 반별 출석부, 개인별 출석률, 장기결석자 관리 탭과 상세 패널, 옛 대시보드 서버 코드 정리"
```

---

### Task 9: 배포 파일, 안내 문서, 기준 문서

**Files:**
- Modify: `deploy/Code.gs` (다시 만듦), `manual/배포안내.md`, `CLAUDE.md` (진행 상태)
- Test: 없음 (명령 결과로 확인)

**Interfaces:**
- Consumes: 앞 Task 전부

- [ ] **Step 1: 배포 파일 다시 만들기**

Run: `node dev/build-deploy.js`
Expected: `deploy/Code.gs N줄` 출력. `grep -c "function getDashboardData" deploy/Code.gs` → `1`, `grep -c "function getDashboard(" deploy/Code.gs` → `0`

- [ ] **Step 2: `manual/배포안내.md` 고치기**
  - 붙여 넣는 파일 표: Code + HTML 6개(Index, Styles, App, Attendance, **DashCalc**, Dashboard). DashCalc 만드는 법(파일 + → HTML → 이름 `DashCalc`)을 다른 HTML과 같은 문구로.
  - "이미 배포한 시트를 새 코드로 바꿀 때" 절: 코드 붙여 넣기 → **출석부 → 테스트 데이터 만들기** 다시 누르기(담임 추가) → 배포 관리 → 연필 → 새 버전.
  - 막혔을 때 표에 한 줄: "시트를 직접 고쳤는데 대시보드에 안 보여요 → 최대 5분 뒤에 반영돼요. 출석 입력 화면에서 저장하면 바로 반영돼요."
  - 휴대폰 확인 목록에 담임 줄, 4탭, 관리자 로그인 뒤 사유 점을 넣는다.

- [ ] **Step 3: `CLAUDE.md` 진행 상태 줄을 "대시보드 다시 만들기 구현 완료(실제 배포 확인 대기)"로, 계획 문서 링크 추가**

- [ ] **Step 4: 전체 확인**

Run: `npm test`
Expected: 전부 PASS, 실패 0

- [ ] **Step 5: 커밋**

```bash
git add deploy/Code.gs manual/배포안내.md CLAUDE.md
git commit -m "docs: 새 대시보드 배포 파일과 안내"
```
