# 3단계 명단 관리·장기결석 자동 판정·예외인정 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 학생 상태를 없애고 장기결석을 4주 연속 결석으로 자동 판정하며, 예외인정(연 2회), 담임의 새 친구 추가, 관리자 화면(명단·예외인정·예외주차·엑셀 명단 교체)을 만든다.

**Architecture:** 순수 규칙(소속, 장기결석, 저장 계획, 입력 검사)은 `Rules.gs`, 관리자 서버 함수는 새 `AdminApi.gs`, 관리자 화면은 새 `Admin.html`에 둔다. 대시보드는 기존 reference 모양 데이터에 `removed`, `exceptions`를 더해 `DashCalc.html`이 계산한다. 모든 쓰기는 `withLock_` 안, 대시보드 기억 무효화는 잠금 밖.

**Tech Stack:** Google Apps Script(V8), HtmlService, SheetJS 0.18.5(cdnjs), DriveApp(보관 복사), Node `node --test`

**Spec:** [manual/superpowers/specs/2026-10-25-roster-admin-design.md](../specs/2026-10-25-roster-admin-design.md)

## Global Constraints

- 브랜치 `phase2-dashboard`에 이어 커밋. 커밋 메시지 끝 `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- ES2019, 최상위 선언은 `var`/`function`만, 기존 코드처럼 `function` 표현식 사용.
- 웹 공개 함수 최종 목록(`tests/public-api.test.js`의 `PUBLIC`): `doGet, include, onOpen, menuSetup, menuImportRoster, menuLoadTestData, getAppInfo, getClassSheet, saveClassSheet, adminLogin, getDashboardData, getAbsenceReasons, addNewFriend, getAdminData, adminAddPerson, adminMovePerson, adminRemovePerson, adminRestorePerson, adminRenamePerson, getExceptionData, setException, addExcludedWeek, removeExcludedWeek, previewRoster, replaceRoster`. 그 밖의 서버 함수는 이름 끝 `_`.
- 관리자 함수는 맨 먼저 `requireAdmin_(token)` — 아니면 `throw new Error('다시 로그인해 주세요')`.
- 쓰기는 `withLock_` 안에서, `clearDashCache_()`는 `withLock_`이 끝난 뒤.
- 시트 열(스펙 4.1):
  - 학생 `['학생ID','구분','이름','학년','반','뺀주일','등록일']`
  - 출석 `['날짜','학생ID','이름','반','구분','상태','사유','예외','저장시각']`
  - 변경이력 `['처리일시','학생ID','이름','종류','이전','이후','적용주일','처리자']`
  - 설정 순서 `['학년도','시작주일','장기결석기준','등반기준']`, 기본 장기결석기준 4, 등반기준 3
- 변경이력 종류 글자: `등록`, `새친구추가`, `반이동`, `빼기`, `다시넣기`, `이름고치기`, `예외인정`, `예외취소`. 처리자: `명단`, `담임`, `관리자`.
- 문구(그대로 씀): `'다시 로그인해 주세요'`, `'이름을 1~20글자로 넣어 주세요'`, `'학년도 안의 주일을 골라 주세요'`, `'<표시이름>은 이미 2번 인정했어요'`, `'이미 명단에서 빠져 있어요'`, `'명단에 있는 사람이에요'`, `'보관 파일을 만들지 못해서 교체를 멈췄어요. 아무것도 바뀌지 않았어요.'`, 출석 화면 `'○○○ 학생을 <반> 명단에 넣을까요? (<M월 D일> 주일부터)'`, `'같은 이름이 있어요. 그래도 넣을까요?'`.
- 테스트 데이터 기준: `buildTestData('2026-10-18', 8, 20261024)`, 주일 `2026-08-30`~`2026-10-18`, 집계 제외 `2026-10-04`.
- 화면 글자 크기·버튼 높이 규칙: 출석·관리자 화면은 기존 18px/48px, 대시보드는 기존 16px/44px. 이름·사유는 `esc()`.
- SheetJS 주소: `https://cdnjs.cloudflare.com/ajax/libs/xlsx/0.18.5/xlsx.full.min.js`.
- `src`를 고치면 마지막 Task에서 `node dev/build-deploy.js`로 `deploy/Code.gs`를 다시 만든다. `dev/build-deploy.js`의 `ORDER`에 `Admin`을 `Api` 다음에 넣는다.

## Review Focus

1. **예외인정된 주를 담임이 다시 저장** — 출석으로 두면 "예외" 유지, 결석으로 바꾸면 해제되고 인정 횟수가 하나 돌아온다. → Task 3 `planSave` 테스트와 `setException` 횟수 테스트.
2. **명단에서 뺀 주일 이후에 그 사람 기록이 이미 있을 때** — 그 주 출석 명단에는 기록 쪽으로 계속 보이고(기존 규칙), 대시보드 재적 인원은 기록이 있는 주만 센다. → Task 1 `rosterAt` 테스트, Task 8 `dcWeeklyCounts` 테스트.
3. **같은 이름 새 친구를 두 번 추가(두 휴대폰에서 동시)** — 서버는 막지 않고 둘 다 넣는다(동명이인 가능). 화면이 한 번 더 확인한다. ID는 잠금 안에서 매겨 겹치지 않는다. → Task 4 ID 테스트.
4. **열쇠 만료 중 관리자 화면 동작** — 어떤 관리자 함수든 "다시 로그인해 주세요"를 받으면 비밀번호 화면으로 돌아가고 입력 중이던 것은 버린다. → Task 5 서버 테스트, Task 6 `isReloginError` 테스트.
5. **엑셀 파일의 빈 줄·앞뒤 공백·날짜 서식 셀·숫자 학년(1, 2)** — 빈 줄은 건너뛰고 공백은 지우며, 학년 숫자 `1`은 `1학년`으로 바꾼다. → Task 7 `rowsFromSheet` 테스트.

---

### Task 1: 학생 상태 없애기 — 시트 열, 소속 규칙, 시트 열 덧붙이기

**Files:**
- Modify: `src/Rules.gs` (`buildRoster`, `ACTIVE_STATUSES` 삭제, `membershipAt`, `rosterAt`, `TABLES`), `src/Data.gs` (`SETTING_ORDER`, `readSettings_`), `src/Setup.gs` (`setupSheets_`, `writeSettings_` 기본값), `dev/fake-data.js` (필요하면 열 이름 덧붙이기 흉내)
- Test: `tests/rules-membership.test.js`, `tests/rules-roster.test.js`, `tests/data-setup.test.js`

**Interfaces:**
- Produces:
  - `membershipAt(student, events, dateKey)` → `{ 반 }` 또는 `null` (명단에 없으면 `null`). 되돌리기: `반이동` → 반 = 이전, `빼기`(적용주일 > 그날) → 그날은 명단에 있음, `다시넣기`(적용주일 > 그날) → 그날은 빠져 있음, `등록`/`새친구추가`(적용주일 > 그날) → `null`. 출발점: `student.뺀주일`이 있고 `<= dateKey`이면 빠져 있음.
  - `isOnRoster_(student, events, dateKey)` 는 따로 만들지 않는다 — `membershipAt`이 `null`이 아니면 명단에 있음.
  - `rosterAt(data, classKey, dateKey)` 멤버 모양: `{ 학생ID, 이름, 학년, 구분, 장기결석: false, 상태, 사유, 예외 }` (`장기결석`은 Task 2가 채운다, 여기서는 항상 `false`; `예외`는 그날 기록의 `예외 === '예외'`).
  - `buildRoster` 학생 줄: `상태` 대신 `뺀주일: ''`. 변경이력 줄에 `처리자: '명단'`.
  - `readSettings_()` → `{ 학년도, 시작주일, 장기결석기준, 등반기준 }`.
  - `addMissingColumns_(sheet, headers)` (Setup.gs) → 덧붙인 열 이름 배열.

- [ ] **Step 1: 실패하는 테스트 쓰기**
  - `tests/rules-membership.test.js`: 기존 `st(...)` 도우미의 `상태` 인자를 `뺀주일`로 바꾸고(기존 `'재적'` → `''`, `'전출'` → `'2026-10-11'`), `상태변경` 이벤트를 쓰던 사례를 `빼기`로 바꾼다. 새 사례:

```js
test('membershipAt: 빼기·다시넣기 앞뒤', () => {
  const s = { 학생ID: 'S9', 반: '1학년 1반', 뺀주일: '', 등록일: '2026-01-04' };
  const evs = [ev('S9', '빼기', '', '', '2026-10-11'), ev('S9', '다시넣기', '', '', '2026-10-25')];
  assert.deepEqual(plain(R.membershipAt(s, evs, '2026-10-04')), { 반: '1학년 1반' });
  assert.equal(R.membershipAt(s, evs, '2026-10-18'), null);
  assert.deepEqual(plain(R.membershipAt(s, evs, '2026-10-25')), { 반: '1학년 1반' });
  const gone = Object.assign({}, s, { 뺀주일: '2026-10-11' });
  assert.equal(R.membershipAt(gone, [ev('S9', '빼기', '', '', '2026-10-11')], '2026-10-11'), null);
  assert.equal(R.membershipAt(Object.assign({}, s, { 등록일: '2026-10-18' }), [ev('S9', '새친구추가', '', '1학년 1반', '2026-10-18')], '2026-10-11'), null);
});
test('rosterAt: 뺀 사람은 그 주부터 빠지고, 그날 기록이 있으면 보인다', () => { /* data에 뺀주일 '2026-10-11'인 S4 — 10/04 명단에 있음, 10/11 없음, 10/18 기록이 있으면 있음 */ });
test('rosterAt: 그날 기록의 예외 표시', () => {
  const d2 = Object.assign({}, data, { attendance: [{ 날짜: '2026-10-04', 학생ID: 'S1', 이름: '강현성', 반: '1학년 1반', 구분: '학생', 상태: '출석', 사유: '병원', 예외: '예외' }] });
  const m = plain(R.rosterAt(d2, '1학년 1반', '2026-10-04')).find(x => x.학생ID === 'S1');
  assert.deepEqual([m.상태, m.예외], ['출석', true]);
});
```
  - `tests/rules-roster.test.js`: `r.students[2]` 기대값의 `상태: '재적'` → `뺀주일: ''`, `r.history[0]`에 `처리자: '명단'`.
  - `tests/data-setup.test.js`:

```js
test('설정: 장기결석기준 기본 4', () => {
  const ctx = fresh();
  assert.deepEqual(plain(ctx.readSettings_()), { 학년도: '', 시작주일: '', 장기결석기준: 4, 등반기준: 3 });
});
test('시트 처음 만들기: 이미 있는 탭에 빠진 열을 덧붙인다', () => {
  // SpreadsheetApp 흉내: getSheetByName('출석')이 열 ['날짜','학생ID','이름','반','구분','상태','사유','저장시각']을 가진 가짜 시트,
  // addMissingColumns_(sheet, TABLES.출석) → ['예외'], 시트 1행 끝에 '예외'가 쓰임. 두 번째 부르면 [].
});
```

- [ ] **Step 2: 실패 확인** — Run: `node --test tests/rules-membership.test.js tests/rules-roster.test.js tests/data-setup.test.js` → Expected: 새 사례 FAIL(`예외` 없음, `뺀주일` 무시, `장기결석기준` undefined, `addMissingColumns_` 없음).

- [ ] **Step 3: 구현** — 위 Produces대로. `setupSheets_`는 이미 있는 탭마다 `addMissingColumns_(sheet, TABLES[name])`을 부르고(새 열 서식 '@'), 덧붙인 열이 있으면 알림 문구에 `"'출석' 탭에 예외 열을 더했어요."`를 넣는다. 기본 설정 쓰기는 `장기결석기준: 4`. `ACTIVE_STATUSES`를 쓰던 곳(`rosterAt`)은 `membershipAt(...) !== null`로.

- [ ] **Step 4: 통과 확인** — Run: `node --test tests/rules-membership.test.js tests/rules-roster.test.js tests/data-setup.test.js` → Expected: PASS. 이 Task의 완료 확인 명령은 이 세 파일이다.

  > 상태 제거는 여러 파일에 걸쳐 있어 Task 1 끝에 `npm test` 전체가 초록일 수 없다(테스트 데이터·대시보드 쪽이 `상태`를 읽음). 전체 초록은 Task 2 Step 4의 계약이다. 이 Task 끝에 `npm test`를 한 번 돌려 깨진 테스트 이름을 ledger에 적어 두고 Task 2에서 모두 초록으로 만든다.

- [ ] **Step 5: 커밋** — `git add src/Rules.gs src/Data.gs src/Setup.gs dev/fake-data.js tests/rules-membership.test.js tests/rules-roster.test.js tests/data-setup.test.js` → `git commit -m "feat: 학생 상태를 없애고 명단에서 뺀 주일로 소속을 판단, 시트에 빠진 열 덧붙이기"`

---

### Task 2: 장기결석 자동 판정과 출석 화면, 테스트 데이터, "모두 출석으로" 삭제

**Files:**
- Modify: `src/Rules.gs` (새 `longAbsenceStreak`, `markLongAbsent`), `src/Api.gs` (`getClassSheet`), `src/TestData.gs`, `src/Stats.gs` (`movesOf_`, `buildDashboardData`의 `status`), `src/Attendance.html` (`markAllPresent` 삭제, 버튼 삭제, `memberTag`), `src/DashCalc.html`/`src/Dashboard.html`(상태를 읽는 곳만 최소 수정 — 자세한 표시 변경은 Task 8)
- Test: `tests/rules-longabsence.test.js`(새), `tests/api.test.js`, `tests/testdata.test.js`, `tests/attendance-ui.test.js`, 깨진 대시보드 테스트

**Interfaces:**
- Consumes: Task 1 `membershipAt`, `readSettings_().장기결석기준`
- Produces:
  - `longAbsenceStreak(records, excluded, startSunday, endSunday)` → `{ 연속, 마지막출석 }` — `records`는 그 사람 출석 줄들, `excluded`는 `{ 날짜: 사유 }` 맵. `endSunday` 포함, 최근부터 거꾸로, 제외 주·기록 없는 주 건너뜀, `상태 === '출석'`(예외 포함)이면 멈춤.
  - `markLongAbsent(members, attendance, excluded, startSunday, dateKey, threshold)` → 멤버마다 `장기결석` 채운 새 배열. 학생(`구분 === '학생'`)만, 기준 `endSunday = addWeeks(dateKey, -1)`(그날 제외). 그 뒤 기존 정렬(담임 → 장기결석 아님 이름순 → 장기결석) 다시 적용.
  - `excludedMap_(rows)` (Rules.gs, `{ 날짜: 사유 }`) — Stats.gs에서 지운 `excludedMap`을 이름 바꿔 Rules에 둔다.
  - `buildDashboardData` 사람 줄: `status` 삭제, `removed: s.뺀주일 || ''`, `moves[]`는 `{ from, cls }`, `기준: { 장기결석: settings.장기결석기준, 등반: settings.등반기준 }`.
  - `buildTestData`: `cases.longAbsent`는 W2부터 W7까지 모두 결석(제외 주 포함), 상태변경 이력 없음 → 장기결석(연속 5). `cases.removed` 새 사례: `'2학년 2반'` 마지막 학생을 W6부터 빼기(학생 줄 `뺀주일: W[6]`, 변경이력 `빼기`, W6·W7 기록 없음).

- [ ] **Step 1: 실패하는 테스트 쓰기**

`tests/rules-longabsence.test.js`:

```js
const R = load(['src/Rules.gs']);
const rec = (날짜, 상태, 예외) => ({ 날짜, 상태, 예외: 예외 || '' });
const W = ['2026-09-06','2026-09-13','2026-09-20','2026-09-27','2026-10-04','2026-10-11','2026-10-18'];
test('longAbsenceStreak: 제외 주와 기록 없는 주를 건너뛴다', () => {
  const rs = [rec(W[0],'출석'), rec(W[1],'결석'), rec(W[2],'결석'), rec(W[4],'결석'), rec(W[5],'결석'), rec(W[6],'결석')];
  assert.deepEqual(plain(R.longAbsenceStreak(rs, { [W[4]]: '수련회' }, W[0], W[6])), { 연속: 4, 마지막출석: W[0] });
});
test('longAbsenceStreak: 예외인정은 출석이라 끊긴다', () => {
  const rs = [rec(W[3],'결석'), rec(W[4],'출석','예외'), rec(W[5],'결석'), rec(W[6],'결석')];
  assert.deepEqual(plain(R.longAbsenceStreak(rs, {}, W[0], W[6])), { 연속: 2, 마지막출석: W[4] });
});
test('markLongAbsent: 4주 이상만, 학생만, 그날은 빼고 센다', () => {
  const members = [{ 학생ID: 'S1', 이름: '가', 구분: '학생', 장기결석: false, 상태: '' }, { 학생ID: 'H1', 이름: '나', 구분: '담임교사', 장기결석: false, 상태: '' }];
  const att = ['S1','H1'].flatMap(id => W.slice(2, 6).map(d => ({ 날짜: d, 학생ID: id, 상태: '결석' })));
  const out = plain(R.markLongAbsent(members, att, {}, W[0], W[6], 4));
  assert.deepEqual(out.map(m => [m.학생ID, m.장기결석]), [['H1', false], ['S1', true]]);
  assert.equal(plain(R.markLongAbsent(members, att, {}, W[0], W[5], 4)).find(m => m.학생ID === 'S1').장기결석, false);
});
```

`tests/api.test.js`: 기존 "장기결석 표시" 사례를 바꾼다 — `getClassSheet(la.반, W8)`의 마지막 멤버가 `d.cases.longAbsent`이고 `장기결석 === true`; 뺀 학생: `getClassSheet('2학년 2반', '2026-10-11')`에 `d.cases.removed` 없음, `'2026-09-27'`에는 있음.

`tests/testdata.test.js`: 장기결석 사례 기대값 갱신(`byId(longAbsent).뺀주일 === ''`, W2~W7 모두 결석, 상태변경 이력 없음), `removed` 사례(`뺀주일 === W[6]`, `빼기` 이력, W6·W7 기록 없음).

`tests/attendance-ui.test.js`: `markAllPresent` 테스트 삭제, `typeof V.markAllPresent === 'undefined'` 단언 추가.

- [ ] **Step 2: 실패 확인** — Run: `node --test tests/rules-longabsence.test.js tests/api.test.js tests/testdata.test.js tests/attendance-ui.test.js` → Expected: FAIL (`longAbsenceStreak is not a function` 등).

- [ ] **Step 3: 구현**
  - `getClassSheet`: `members = markLongAbsent(rosterAt(...), data.attendance, excludedMap_(excludedWeeks_()), settings.시작주일, dateKey, settings.장기결석기준)` 후 `addDisplayNames`.
  - `saveClassSheet`는 바꾸지 않는다(장기결석은 화면이 미입력 질문에서만 쓴다).
  - `Attendance.html`: `markAllPresent`와 `data-act="all"` 버튼과 그 처리 삭제.
  - 대시보드 쪽은 `status`를 읽던 곳을 최소로 고쳐 테스트를 초록으로: `DC_ACTIVE` 판정 → `dcMemberAt(...) !== null`, `p.status === '장기결석'` → Task 8 전까지 `false` 처리(태그 숨김), `dcLongAbsent`(상태 기반)는 Task 8에서 지우므로 여기서는 빈 배열을 돌려주게 두고 해당 테스트는 Task 8로 옮긴다고 표시(테스트는 `test.skip`이 아니라 삭제하고 Task 8에서 새로 씀).

- [ ] **Step 4: 통과 확인** — Run: `npm test` → Expected: 전부 PASS (Task 1에서 깨졌던 것 포함).

- [ ] **Step 5: 커밋** — `git commit -m "feat: 장기결석을 4주 연속 결석으로 자동 판정, 모두 출석으로 버튼 삭제"`

---

### Task 3: 예외인정 규칙 — 저장 계획, 대시보드 데이터, 사유 목록

**Files:**
- Modify: `src/Rules.gs` (`planSave`, 새 `exceptionCount`), `src/Stats.gs` (`buildDashboardData`, `buildAbsenceReasons`)
- Test: `tests/rules-save.test.js`, `tests/stats-dashboard-data.test.js`

**Interfaces:**
- Produces:
  - `planSave` 변경: 기존 줄의 `예외 === '예외'`이고 이번에 `출석`이면 `예외` 유지(바뀐 게 없으면 업데이트 없음). `결석`이면 `예외: ''`로 업데이트. 새 줄은 `예외: ''`.
  - `exceptionCount(attendance, personId, startSunday)` → 그 사람의 `예외 === '예외'`이고 `날짜 >= startSunday`인 줄 수.
  - `buildDashboardData` 사람 줄: 예외 날짜가 있으면 `exceptions: [날짜...]`(오름차순), 그 칸 값 1.
  - `buildAbsenceReasons` 줄: `{ id, person, name, week, reason, exception: bool }` — 결석이면서 사유 있는 줄 + 예외 줄(사유 없어도 포함).

- [ ] **Step 1: 실패하는 테스트 쓰기** (`tests/rules-save.test.js`)

```js
test('planSave: 예외인정 줄을 출석으로 두면 그대로, 결석으로 바꾸면 예외를 지운다', () => {
  const old = { _row: 5, 날짜: D, 학생ID: 'S1', 이름: '가', 반: C, 구분: '학생', 상태: '출석', 사유: '병원', 예외: '예외', 저장시각: 'x' };
  const base = { dateKey: D, classKey: C, roster: [m('S1')], existing: [old], savedAt: 's' };
  assert.deepEqual(plain(R.planSave(Object.assign({ entries: [{ 학생ID: 'S1', 상태: '출석', 사유: '' }] }, base))).updates, []);
  const p = plain(R.planSave(Object.assign({ entries: [{ 학생ID: 'S1', 상태: '결석', 사유: '병원' }] }, base)));
  assert.deepEqual([p.updates[0].상태, p.updates[0].예외], ['결석', '']);
});
test('exceptionCount', () => {
  const att = [{ 학생ID: 'S1', 날짜: '2026-09-06', 예외: '예외' }, { 학생ID: 'S1', 날짜: '2025-12-28', 예외: '예외' }, { 학생ID: 'S2', 날짜: '2026-09-06', 예외: '예외' }];
  assert.equal(R.exceptionCount(att, 'S1', '2026-08-30'), 1);
});
```

(`m`, `D`, `C`는 그 파일의 기존 도우미/상수를 쓴다. 출석으로 둘 때 사유가 ''로 오므로, 예외 줄은 출석 유지 시 사유를 바꾸지 않는다 — 이 규칙도 구현에 넣는다.)

`tests/stats-dashboard-data.test.js`:

```js
test('예외인정은 1이고 exceptions에 날짜가 있다', () => {
  const att = d.attendance.map(a => a.학생ID === d.cases.streak && a.날짜 === '2026-10-18' ? Object.assign({}, a, { 상태: '출석', 예외: '예외' }) : a);
  const p = plain(S.buildDashboardData(Object.assign({}, base, { attendance: att })));
  const s = p.roster.find(x => x.id === d.cases.streak);
  assert.equal(s['2026-10-18'], 1);
  assert.deepEqual(s.exceptions, ['2026-10-18']);
  assert.ok(!('exceptions' in p.roster.find(x => x.id !== d.cases.streak && x.role === '학생')));
  const reasons = plain(S.buildAbsenceReasons(d.students, att, '2026-08-30'));
  assert.ok(reasons.some(r => r.person === d.cases.streak && r.week === '2026-10-18' && r.exception === true));
});
```

(`base`는 `tests/helpers/dash-data.js`의 인자를 내보내 재사용 — helper에 `makeArgs()`를 추가해 `makeData`가 그것을 쓰게 한다.)

- [ ] **Step 2: 실패 확인** — Run: `node --test tests/rules-save.test.js tests/stats-dashboard-data.test.js` → Expected: FAIL.
- [ ] **Step 3: 구현** — 위 Produces대로.
- [ ] **Step 4: 통과 확인** — Run: `npm test` → PASS.
- [ ] **Step 5: 커밋** — `git commit -m "feat: 예외인정 규칙 - 저장 시 유지/해제, 대시보드 데이터와 사유 목록"`

---

### Task 4: 담임 새 친구 추가 (서버 + 출석 화면)

**Files:**
- Modify: `src/Rules.gs` (새 `validateNewFriend`, `nextPersonId`), `src/Api.gs` (`addNewFriend`), `src/Attendance.html`, `src/Styles.html`, `tests/public-api.test.js`
- Test: `tests/rules-newfriend.test.js`(새), `tests/api.test.js`, `tests/attendance-ui.test.js`

**Interfaces:**
- Produces:
  - `NAME_MAX = 20`
  - `validateNewFriend(p)` — `p = { cls, dateKey, name, grade, startSunday, today }` (`cls`는 반 탭 줄) → 오류 문구 배열. 규칙: 반 구분이 `학생`이 아니면 `'없는 반이에요. 반을 다시 골라 주세요.'`; `validateSunday(dateKey, startSunday, today)` 문구 그대로; 이름(공백 정리 뒤) 1~20글자 아니면 `'이름을 1~20글자로 넣어 주세요'`; 학년 무관 반(`cls.학년 === ''`)인데 `GRADES`에 없는 학년이면 `'학년을 골라 주세요'`.
  - `nextPersonId(students, prefix)` → `prefix + pad4_(가장 큰 번호 + 1)`.
  - `addNewFriend(classKey, dateKey, name, grade)` → `{ 학생ID, 이름 }`. 잠금 안에서 검사·ID·`appendRows_('학생', [{ 학생ID, 구분: '학생', 이름, 학년: 반 학년 또는 grade, 반: classKey, 뺀주일: '', 등록일: dateKey }])`·`appendRows_('변경이력', [{ 처리일시: nowStamp_(), 학생ID, 이름, 종류: '새친구추가', 이전: '', 이후: classKey, 적용주일: dateKey, 처리자: '담임' }])`. 잠금 밖에서 `clearDashCache_()`.
  - 출석 화면 함수: `newFriendConfirm(name, classKey, dateKey)` → `'○○○ 학생을 1학년 4반 명단에 넣을까요? (10월 25일 주일부터)'`(이름 자리에 실제 이름), `mergeMembers(fresh, current)` → 새로 받은 명단에 화면에서 눌러 둔 `상태`·`사유`를 학생ID로 덮어쓴 배열.

- [ ] **Step 1: 실패하는 테스트 쓰기**

`tests/rules-newfriend.test.js`: 정상 → `[]`; 행정팀 반 → 없는 반; 이름 `''`/21글자 → 이름 문구; 새친구반 학년 `''` → 학년 문구; 학년도 밖 날짜 → `validateSunday`의 문구; `nextPersonId([{학생ID:'S0009'},{학생ID:'S0012'},{학생ID:'T0001'}], 'S') === 'S0013'`.

`tests/api.test.js`:

```js
test('addNewFriend: 그 주부터 명단에 들어가고 이력이 남는다', () => {
  const ctx = fresh();
  const r = plain(ctx.addNewFriend('1학년 4반', W8, '  새친구 ', ''));
  assert.equal(r.이름, '새친구');
  assert.ok(plain(ctx.getClassSheet('1학년 4반', W8)).members.some(m => m.학생ID === r.학생ID));
  assert.ok(!plain(ctx.getClassSheet('1학년 4반', '2026-10-11')).members.some(m => m.학생ID === r.학생ID));
  const h = ctx.readTable_('변경이력').find(e => e.학생ID === r.학생ID);
  assert.deepEqual([h.종류, h.처리자, h.적용주일], ['새친구추가', '담임', W8]);
  const r2 = plain(ctx.addNewFriend('1학년 4반', W8, '새친구', ''));
  assert.notEqual(r2.학생ID, r.학생ID);
  assert.throws(() => ctx.addNewFriend('새친구반', W8, '가', ''), /학년을 골라 주세요/);
  assert.throws(() => ctx.addNewFriend('행정팀', W8, '가', ''), /없는 반이에요/);
});
```

`tests/attendance-ui.test.js`: `newFriendConfirm('김새봄', '1학년 4반', '2026-10-25') === '김새봄 학생을 1학년 4반 명단에 넣을까요? (10월 25일 주일부터)'`; `mergeMembers`가 눌러 둔 값을 유지하고 새 사람은 미입력으로 두는지.

`tests/public-api.test.js`: `PUBLIC`에 `addNewFriend` 추가.

- [ ] **Step 2: 실패 확인** — Run: `node --test tests/rules-newfriend.test.js tests/api.test.js tests/attendance-ui.test.js tests/public-api.test.js` → FAIL.
- [ ] **Step 3: 구현** — 출석 화면 명단 아래 `<button class="btn btn-block" data-act="new-friend">+ 새 친구 추가</button>`. 누르면 `promptDialog`와 비슷한 새 대화상자 `friendDialog(classInfo)`(이름 칸 + 학년 무관 반이면 학년 select) → `confirmDialog(newFriendConfirm(...))` → 같은 이름이 화면 명단에 있으면 `confirmDialog('같은 이름이 있어요. 그래도 넣을까요?', '넣기', '돌아가기')` → `callServer('addNewFriend', ...)` → `getClassSheet` 다시 → `members = mergeMembers(result.members, members)` → `showSaved('명단에 넣었어요')`. `snapshot`에는 새 사람을 미입력으로 넣어 dirty 판정이 기존과 같게 한다.
- [ ] **Step 4: 통과 확인** — Run: `npm test` → PASS. 미리보기(`?reset=1`, 375px)에서 1학년 4반 → 새 친구 추가 → 명단 끝에 미입력으로 나타남, 이미 눌러 둔 출석 유지.
- [ ] **Step 5: 커밋** — `git commit -m "feat: 담임이 출석 화면에서 새 친구를 추가"`

---

### Task 5: 관리자 서버 함수 (명단·예외인정·예외주차)

**Files:**
- Create: `src/AdminApi.gs`
- Modify: `src/Rules.gs` (새 `planMove`, `TABLES` 그대로), `tests/public-api.test.js`, `dev/build-preview.js`(`SERVER_FILES`에 `src/AdminApi.gs`를 `src/Api.gs` 다음에), `dev/build-deploy.js`(`ORDER`)
- Test: `tests/admin-api.test.js`(새)

**Interfaces:**
- Consumes: Task 1~4의 규칙, `isAdminToken_`, `withLock_`, `readTable_`, `appendRows_`, `updateRows_`, `deleteRows_`, `replaceRows_`, `clearDashCache_`, `markLongAbsent`, `exceptionCount`, `buildAbsenceReasons`
- Produces (AdminApi.gs):
  - `requireAdmin_(token)`
  - `getAdminData(token)` → `{ 학년도, 시작주일, 기준: {장기결석, 등반}, defaultSunday, sundays: [...], classes: sortedClasses_(), people: [{ 학생ID, 구분, 이름, 표시이름, 학년, 반, 뺀주일, 장기결석 }], excluded: [{ 날짜, 사유 }] }` — `장기결석`은 `markLongAbsent`(기준 = 다음 주일, 즉 최근 주일 포함)로.
  - `adminAddPerson(token, person, dateKey)` — `person = { 구분, 이름, 학년, 반 }`. 구분 학생/담임교사/행정교사, ID 접두어 S/H/T, 이름 검사(`NAME_MAX`), 반 존재, 학년별 반이면 학년 = 반 학년. 담임교사면 그 반 `담당교사`를 이 이름으로(반 탭 `updateRows_`). 이력 `등록`/처리자 `관리자`. → `{ 학생ID }`
  - `adminMovePerson(token, id, classKey, dateKey)` — 같은 반이면 `'이미 그 반이에요'`. 학생 탭 반 변경, 이력 `반이동`(이전/이후). 담임교사면 새 반 담당교사 = 이름, 옛 반 담당교사가 이 이름이면 ''. 학생의 학년: 학년별 반으로 옮기면 그 반 학년으로.
  - `adminRemovePerson(token, id, dateKey)` — 이미 `뺀주일`이 있으면 `'이미 명단에서 빠져 있어요'`. `뺀주일 = dateKey`, 이력 `빼기`.
  - `adminRestorePerson(token, id, dateKey)` — `뺀주일`이 비면 `'명단에 있는 사람이에요'`. `뺀주일 = ''`, 이력 `다시넣기`.
  - `adminRenamePerson(token, id, name)` — 학생 탭 이름만, 이력 `이름고치기`(이전/이후, 적용주일 = 오늘 기준 주일).
  - `getExceptionData(token)` → `{ items: [{ 날짜, 학생ID, 이름, 표시이름, 반, 사유, 예외: bool }], counts: { 학생ID: n } }` — 학년도 안의 결석·예외 줄 전부(사유 없는 것 포함), 날짜 내림차순.
  - `setException(token, id, dateKey, on)` — 그 줄을 찾음(없으면 `'출석 기록이 없어요'`). `on`: 결석 줄만(`'결석 기록만 인정할 수 있어요'`), `exceptionCount >= 2`면 `표시이름 + '은 이미 2번 인정했어요'`, 상태 출석·예외 '예외', 이력 `예외인정`(이후 = dateKey). `!on`: 예외 줄만, 상태 결석·예외 '', 이력 `예외취소`.
  - `addExcludedWeek(token, dateKey, reason)` — 학년도 안 주일 검사(`'학년도 안의 주일을 골라 주세요'`), 이미 있으면 사유만 바꿈. `removeExcludedWeek(token, dateKey)` — 그 줄 삭제(`deleteRows_`).
  - 모든 날짜 인자는 `validateSunday(dateKey, 시작주일, today)`로 검사하고 실패하면 `'학년도 안의 주일을 골라 주세요'`.
  - 쓰기 함수는 잠금 안, 끝나면 잠금 밖에서 `clearDashCache_()`.

- [ ] **Step 1: 실패하는 테스트 쓰기** (`tests/admin-api.test.js`, `fresh()`는 `src/AdminApi.gs` 포함, 비밀번호 `pw1234`, `const T = ctx.adminLogin('pw1234').token`)

```js
test('관리자 함수는 열쇠 없이 막힌다', () => {
  const ctx = fresh();
  for (const [name, args] of [['getAdminData', []], ['adminAddPerson', [{}, W8]], ['adminMovePerson', ['S0001', '1학년 2반', W8]],
    ['adminRemovePerson', ['S0001', W8]], ['adminRestorePerson', ['S0001', W8]], ['adminRenamePerson', ['S0001', '가']],
    ['getExceptionData', []], ['setException', ['S0001', W8, true]], ['addExcludedWeek', [W8, '수련회']], ['removeExcludedWeek', [W8]]]) {
    assert.throws(() => ctx[name]('bad', ...args), { message: '다시 로그인해 주세요' }, name);
  }
});
test('반 이동 뒤에도 지난 주 반별 인원은 그대로', () => {
  const ctx = fresh(); const T = token(ctx);
  // 3학년 6반은 마지막 주(W8) 기록이 없어서, 옮긴 주에 옛 반 기록 쪽으로 보이는 일이 없다.
  const before6 = plain(ctx.getClassSheet('3학년 6반', '2026-10-11')).members.length;
  const id = plain(ctx.getClassSheet('3학년 6반', W8)).members.find(m => m.구분 === '학생').학생ID;
  ctx.adminMovePerson(T, id, '3학년 5반', W8);
  assert.equal(plain(ctx.getClassSheet('3학년 6반', '2026-10-11')).members.length, before6);
  assert.ok(plain(ctx.getClassSheet('3학년 5반', W8)).members.some(m => m.학생ID === id));
  assert.ok(!plain(ctx.getClassSheet('3학년 6반', W8)).members.some(m => m.학생ID === id));
  const h = ctx.readTable_('변경이력').find(e => e.학생ID === id && e.종류 === '반이동');
  assert.deepEqual([h.이전, h.이후, h.적용주일, h.처리자], ['3학년 6반', '3학년 5반', W8, '관리자']);
});
test('담임 반 이동은 담당교사도 바꾼다', () => { /* H 줄 하나를 다른 반으로 → 반 탭 새 반 담당교사 = 그 이름, 옛 반 = '' */ });
test('빼기와 다시 넣기', () => { /* 빼기 → getClassSheet 그 주부터 없음, 두 번 빼면 '이미 명단에서 빠져 있어요', 다시넣기 → 있음, 명단에 있는 사람 다시넣기 → '명단에 있는 사람이에요', 이력 종류·처리자 '관리자' */ });
test('이름 고치기: 학생 탭만 바뀌고 지난 출석 줄 이름은 그대로', () => {});
test('예외인정: 2회 제한과 취소', () => {
  const ctx = fresh(); const T = token(ctx);
  const s = d.cases.streak;
  ctx.setException(T, s, '2026-10-18', true);
  ctx.setException(T, s, '2026-10-11', true);
  assert.throws(() => ctx.setException(T, s, '2026-09-20', true), /이미 2번 인정했어요/);
  ctx.setException(T, s, '2026-10-11', false);
  ctx.setException(T, s, '2026-09-20', true);
  const rec = ctx.readTable_('출석').find(a => a.학생ID === s && a.날짜 === '2026-10-18');
  assert.deepEqual([rec.상태, rec.예외], ['출석', '예외']);
  assert.throws(() => ctx.setException(T, s, '2026-08-30', true), /결석 기록만 인정할 수 있어요/);
  const data = plain(ctx.getDashboardData());
  assert.deepEqual(data.roster.find(p => p.id === s).exceptions, ['2026-09-20', '2026-10-18']);
  assert.equal(plain(ctx.getExceptionData(T)).counts[s], 2);
});
test('예외주차 추가·삭제가 대시보드에 반영된다', () => {
  const ctx = fresh(); const T = token(ctx);
  ctx.addExcludedWeek(T, '2026-10-11', '가을 행사');
  assert.ok(plain(ctx.getDashboardData()).excluded.some(e => e.week === '2026-10-11'));
  ctx.removeExcludedWeek(T, '2026-10-11');
  assert.ok(!plain(ctx.getDashboardData()).excluded.some(e => e.week === '2026-10-11'));
  assert.throws(() => ctx.addExcludedWeek(T, '2026-10-12', 'x'), { message: '학년도 안의 주일을 골라 주세요' });
});
test('getAdminData: 뺀 사람과 장기결석 표시', () => {
  const ctx = fresh(); const T = token(ctx);
  const p = plain(ctx.getAdminData(T));
  assert.equal(p.people.find(x => x.학생ID === d.cases.longAbsent).장기결석, true);
  assert.equal(p.people.find(x => x.학생ID === d.cases.removed).뺀주일, '2026-10-11');
  assert.equal(p.기준.장기결석, 4);
});
```

`tests/public-api.test.js`: `PUBLIC`에 Admin 함수 10개 추가.

- [ ] **Step 2: 실패 확인** — Run: `node --test tests/admin-api.test.js tests/public-api.test.js` → FAIL (`ENOENT src/AdminApi.gs`).
- [ ] **Step 3: 구현** — 위 Produces대로.
- [ ] **Step 4: 통과 확인** — Run: `npm test` → PASS.
- [ ] **Step 5: 커밋** — `git commit -m "feat: 관리자 서버 함수 - 명단, 예외인정, 예외주차"`

---

### Task 5b: 담임 예외인정 버튼 (출석 입력 화면) — 2026-10-25 사용자 결정으로 추가

**Files:**
- Modify: `src/Rules.gs` (`planSave`, `rosterAt` 멤버에 `예외횟수`는 넣지 않음 — Api에서 채움), `src/Api.gs` (`getClassSheet`, `saveClassSheet`), `src/Attendance.html`, `src/Styles.html`
- Test: `tests/rules-save.test.js`, `tests/api.test.js`, `tests/attendance-ui.test.js`

**Interfaces:**
- Consumes: Task 3 `exceptionCount`, `예외` 열; Task 1 `rosterAt` 멤버의 `예외: bool`
- Produces:
  - `EXCEPTION_MAX = 2` (Rules.gs). AdminApi.gs의 2회 제한도 이 상수를 쓰게 바꾼다.
  - `planSave(p)` 변경: `p.exceptionCounts`(`{ 학생ID: 이번 학년도에서 이 날짜를 뺀 예외 수 }`, 없으면 `{}`)를 받는다. entry의 `예외 === true`이면: `상태`는 `'결석'`으로 와야 하고(화면은 결석+사유 줄에서만 켬) 사유가 비면 오류 `'예외인정은 사유가 있어야 해요 (<이름>)'`, `exceptionCounts[id] >= EXCEPTION_MAX`면 오류 `'<이름>은 이미 2번 인정했어요'`. 저장값은 `상태 '출석'`, `예외 '예외'`, `사유` = 보낸 사유. entry에 `예외`가 없거나 거짓이면 `예외 ''`(Task 3의 "출석으로 다시 저장하면 예외 유지" 규칙은 이 규칙으로 바뀐다). 결과에 `exceptionEvents: [{ 학생ID, 이름, 종류: '예외인정'|'예외취소' }]` — 기존 줄의 예외 여부와 새 예외 여부가 다를 때만.
  - `saveClassSheet`: 잠금 안에서 `exceptionCounts`를 출석 탭에서 계산(학년도 시작주일 이후, 이 날짜 제외)해 넘기고, `plan.exceptionEvents`를 변경이력에 `{ 처리일시: savedAt, 학생ID, 이름, 종류, 이전: '', 이후: dateKey, 적용주일: dateKey, 처리자: '담임' }`로 붙인다.
  - `getClassSheet` 멤버에 `예외횟수`(이번 학년도, 이 날짜 제외) 추가.
  - 화면(Attendance.html) 순수 함수: `toggleException(member)` — `예외`면 `{ 상태: '결석', 예외: false }`(사유 유지), 아니고 `상태 === '결석'`이고 사유(공백 정리)가 있고 `예외횟수 < 2`면 `{ 예외: true }`(상태는 결석 그대로 두고 화면에서만 출석처럼 보임), 그 밖에는 그대로. `canException(member)` → bool. `exceptionLabel(member)` → `'예외인정 (<예외횟수>/2 사용)'` 또는 예외면 `'예외 취소'`. `toggleStatus`는 출석·결석 버튼을 누르면 `예외: false`로. 저장할 entry에 `예외: !!m.예외`. 미저장 판정(`dirty`)에 예외 포함.
  - 표시: 예외인 줄은 `is-present` 모양 + 이름 옆 `예외` 태그(기존 memberTag 자리와 함께), 사유 칸은 그대로 보이고 고칠 수 있음. 출석 버튼은 눌린 모양(`on`)으로 보이되 누르면 보통 출석(예외 해제, 사유 지움).
  - 화면 위 숫자 줄(`countStatuses`)은 예외를 출석으로 센다.

- [ ] **Step 1: 실패하는 테스트 쓰기**
  - `rules-save`: 예외 entry → 저장값(출석/예외/사유)과 `exceptionEvents` 예외인정; 사유 없으면 오류; `exceptionCounts` 2면 오류(아무것도 안 바뀜); 기존 예외 줄에 예외 없이 결석 entry → 예외 ''·결석·예외취소 이벤트; 기존 예외 줄에 예외 true entry → 업데이트 없음·이벤트 없음; 기존 예외 줄에 출석(예외 없음) entry → 보통 출석·예외취소 이벤트.
  - `api`: 결석+사유 학생에 예외로 저장 → 출석 탭 그 줄 `상태 '출석'`, `예외 '예외'`, 변경이력 `예외인정`/처리자 `담임`; 다시 열면 멤버 `예외 true`; 같은 학생 다른 두 주 예외 뒤 세 번째 주 예외 저장 → `/이미 2번 인정했어요/` 오류, 출석 탭 그대로; `getClassSheet` 멤버 `예외횟수`가 이 날짜를 빼고 셈.
  - `attendance-ui`: `toggleException` 전환과 막힘(사유 없음, 2회), `exceptionLabel` 문구, `countStatuses`가 예외를 출석으로, entry에 `예외`.
- [ ] **Step 2: 실패 확인** — Run: `node --test tests/rules-save.test.js tests/api.test.js tests/attendance-ui.test.js` → FAIL.
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `npm test` PASS. 미리보기(`?reset=1`, 375px): 1학년 4반 10/18에서 결석+사유인 학생 [예외인정] → 출석 모양 + "예외" → 저장 → 대시보드 새로 고침 시 그 칸 출석.
- [ ] **Step 5: 커밋** — `git commit -m "feat: 담임이 출석 화면에서 결석을 예외인정"`

---

### Task 6: 관리자 화면 (명단·예외인정·예외주차)

**Files:**
- Create: `src/Admin.html`
- Modify: `src/Index.html`(`include('Admin')`), `src/App.html`(`startApp`에서 `PAGE === 'admin'`이면 `AdminView.start()`, `adminKey`를 App.html로 옮겨 대시보드와 같이 씀), `src/Dashboard.html`(`adminKey` 정의 삭제 → App.html 것 사용), `src/Styles.html`
- Test: `tests/admin-ui.test.js`(새), `tests/dashboard-ui.test.js`(adminKey 테스트를 App 쪽으로)

**Interfaces:**
- Consumes: Task 5 서버 함수, App.html `callServer`, `confirmDialog`, `promptDialog`, `showSaved`, `showError`, `esc`, `formatSundayLabel`
- Produces (Admin.html 최상위, 테스트 대상):
  - `ADMIN_TABS = [{ id: 'roster', label: '명단' }, { id: 'exceptions', label: '예외인정' }, { id: 'excluded', label: '예외주차' }, { id: 'replace', label: '명단 교체' }]`
  - `isReloginError(err)` → `err.message === '다시 로그인해 주세요'`
  - `peopleOfClass(adminData, classKey)` → 지금 반이고 `뺀주일`이 빈 사람, 순서 담임교사 → 장기결석 아님 이름순 → 장기결석
  - `removedPeople(adminData)` → `뺀주일` 있는 사람, 뺀 주일 내림차순
  - `moveConfirm(p, toClass, dateKey)` → `'<표시이름>을 <M월 D일> 주일부터 <toClass>(으)로 옮길까요?'` (예: `'김하윤 (2학년)을 11월 1일 주일부터 1학년 3반(으)로 옮길까요?'`)
  - `exceptionRows(data, classKey, withEmpty)` → `{ done: [...예외 줄], todo: [...결석 줄(사유 있는 것만, withEmpty면 전부)] }`, 각 줄에 `count`(그 사람 인정 수)와 `canApprove = count < 2`
  - `AdminView.start()` — 열쇠 없으면 비밀번호 화면(`promptDialog` 대신 화면 안 입력칸 + 확인 버튼), 있으면 `getAdminData`. 서버 오류가 `isReloginError`면 `adminKey.clear()` 후 비밀번호 화면.
- 화면 동작(스펙 5.2):
  - 명단 탭: 반 select, 사람 줄(표시이름, 구분, 장기결석 표시, [반 이동] [이름 고치기] [빼기]), "+ 추가", 뺀 사람 목록 [다시 넣기]. 반 이동·빼기·다시 넣기·추가는 주일 select(기본 `defaultSunday`, `sundays` 최근부터)가 있는 화면 안 대화상자. 확인 → 서버 → `showSaved('바꿨어요')` → `getAdminData` 다시.
  - 예외인정 탭: 반 select, "사유 없는 결석도 보기" 체크, "인정한 결석" 표([취소]), 결석 표(날짜, 이름, 반, 사유, 인정 n/2, [인정] — `canApprove`가 거짓이면 disabled). 확인 문구: `'<표시이름> <M월 D일> 결석을 출석으로 인정할까요? (인정 <n+1>/2)'`.
  - 예외주차 탭: 목록 [지우기], 주일 select + 사유 입력 + [추가].
  - 명단 교체 탭: Task 7.
  - 맨 아래 "대시보드로", "출석 입력으로" 링크.

- [ ] **Step 1: 실패하는 테스트 쓰기** (`tests/admin-ui.test.js`, `load(['src/App.html', 'src/Admin.html'])`) — `ADMIN_TABS` 라벨, `isReloginError`, `peopleOfClass` 순서와 뺀 사람 제외, `removedPeople` 정렬, `moveConfirm` 문구, `exceptionRows`(사유 없는 줄 기본 숨김·withEmpty면 포함·count 2면 canApprove false).
- [ ] **Step 2: 실패 확인** — Run: `node --test tests/admin-ui.test.js` → FAIL.
- [ ] **Step 3: 구현**
- [ ] **Step 4: 통과 확인** — `npm test` PASS. 미리보기 `?page=admin&reset=1`(375px): 비밀번호 `test1234` → 명단 탭에서 1학년 4반, 장기결석 표시, 반 이동·빼기·다시 넣기, 예외인정 2회 뒤 버튼 꺼짐, 예외주차 추가 후 대시보드 반영. 페이지 가로 넘침 없음.
- [ ] **Step 5: 커밋** — `git commit -m "feat: 관리자 화면 - 명단, 예외인정, 예외주차"`

---

### Task 7: 엑셀 명단 교체 (서버 + 화면)

**Files:**
- Modify: `src/AdminApi.gs` (`previewRoster`, `replaceRoster`), `src/Data.gs` (저장소 `copySpreadsheet(name)` 래퍼 `copySpreadsheet_`), `dev/fake-data.js` (`copySpreadsheet`: `opts.copyFails`면 throw, 아니면 `'https://example.test/archive/' + name` 반환하고 `backend.copies`에 이름 기록), `src/Admin.html`(명단 교체 탭, `rowsFromSheet`, `rowsFromPaste`), `tests/public-api.test.js`
- Test: `tests/admin-replace.test.js`(새), `tests/admin-ui.test.js`

**Interfaces:**
- Produces:
  - `copySpreadsheet_(name)` → 보관 파일 주소. 시트 저장소: `var file = DriveApp.getFileById(ss.getId()); var parents = file.getParents(); var copy = parents.hasNext() ? file.makeCopy(name, parents.next()) : file.makeCopy(name); return copy.getUrl();`
  - `previewRoster(token, rows, settings)` → `{ errors: [...], counts: { 학생, 행정교사, 담임교사, 반 } }` — `settings = { 학년도, 시작주일 }`. 시작주일이 주일이 아니면 오류 `'시작주일은 주일 날짜로 골라 주세요'`, 학년도가 4자리 숫자가 아니면 `'학년도를 4자리로 넣어 주세요'`. 열 이름은 `validateRosterHeader(Object.keys(rows[0] || {}))`.
  - `replaceRoster(token, rows, settings)` → `{ archiveUrl, counts }`. `previewRoster`와 같은 검사 → 오류면 throw(첫 10개를 줄바꿈으로). 잠금 안: `copySpreadsheet_(readSettings_().학년도 + ' 출석부(보관)')` 실패 시 `throw new Error('보관 파일을 만들지 못해서 교체를 멈췄어요. 아무것도 바뀌지 않았어요.')` → `replaceRows_` 반·학생·변경이력, 출석·집계제외주 비우기, `writeSettings_({ 학년도, 시작주일 })`. 잠금 밖 `clearDashCache_()`.
  - 화면: `rowsFromSheet(aoa)` — SheetJS `sheet_to_json(ws, { header: 1, raw: false, defval: '' })` 결과(2차원 배열)를 `ROSTER_HEADERS` 키 객체 배열로. 1행은 열 이름(공백 정리), 빈 줄 건너뜀, 각 칸 공백 정리, `학년`이 `'1'`/`'2'`/`'3'`이면 `'N학년'`으로, 줄마다 `_row`(엑셀 줄 번호). `rowsFromPaste(text)` — 탭·줄바꿈으로 나눈 글자를 같은 모양으로(첫 줄이 `구분`으로 시작하면 열 이름으로 보고 건너뜀, 아니면 열 순서 `ROSTER_HEADERS`).
  - `XLSX_URL` 상수(Global Constraints 값).

- [ ] **Step 1: 실패하는 테스트 쓰기**

`tests/admin-replace.test.js`:

```js
const rows = [
  { 구분: '학생', 이름: '가', 학년: '1학년', 반: '1반', 담당교사: '김선생', _row: 2 },
  { 구분: '행정교사', 이름: '정팀장', 학년: '', 반: '행정팀', 담당교사: '정팀장', _row: 3 },
];
const settings = { 학년도: '2027', 시작주일: '2027-03-07' };
test('previewRoster: 인원과 오류, 아무것도 안 바뀜', () => {
  const ctx = fresh(); const T = token(ctx);
  const before = ctx.readTable_('학생').length;
  assert.deepEqual(plain(ctx.previewRoster(T, rows, settings)), { errors: [], counts: { 학생: 1, 행정교사: 1, 담임교사: 1, 반: 2 } });
  assert.deepEqual(plain(ctx.previewRoster(T, [Object.assign({}, rows[0], { 이름: '' })], settings)).errors, ['2번째 줄: 이름이 비어 있어요']);
  assert.deepEqual(plain(ctx.previewRoster(T, rows, { 학년도: '2027', 시작주일: '2027-03-08' })).errors, ['시작주일은 주일 날짜로 골라 주세요']);
  assert.equal(ctx.readTable_('학생').length, before);
});
test('replaceRoster: 보관 복사 뒤 교체', () => {
  const ctx = fresh(); const T = token(ctx);
  const r = plain(ctx.replaceRoster(T, rows, settings));
  assert.equal(r.archiveUrl, 'https://example.test/archive/2026 출석부(보관)');
  assert.deepEqual(ctx.readTable_('학생').map(s => s.학생ID), ['S0001', 'T0001', 'H0001']);
  assert.equal(ctx.readTable_('출석').length, 0);
  assert.equal(ctx.readTable_('집계제외주').length, 0);
  assert.deepEqual([ctx.readSettings_().학년도, ctx.readSettings_().시작주일], ['2027', '2027-03-07']);
});
test('replaceRoster: 보관 복사가 실패하면 아무것도 바뀌지 않는다', () => {
  const ctx = fresh({ copyFails: true }); const T = token(ctx);
  const before = JSON.stringify(ctx.DB_BACKEND.tables);
  assert.throws(() => ctx.replaceRoster(T, rows, settings), { message: '보관 파일을 만들지 못해서 교체를 멈췄어요. 아무것도 바뀌지 않았어요.' });
  assert.equal(JSON.stringify(ctx.DB_BACKEND.tables), before);
});
test('명단 교체 함수도 열쇠가 필요하다', () => {
  const ctx = fresh();
  assert.throws(() => ctx.previewRoster('bad', rows, settings), { message: '다시 로그인해 주세요' });
  assert.throws(() => ctx.replaceRoster('bad', rows, settings), { message: '다시 로그인해 주세요' });
});
```

(`fresh(opts)`는 `createFakeBackend({}, Object.assign({ today: '2026-10-24', now: '2026-10-24 15:00', secrets: { ADMIN_PASSWORD: 'pw1234' } }, opts))` 후 `loadTestData_()`. `replaceRoster`의 시작주일 검사는 학년도 범위 검사(`validateSunday`)가 아니라 주일인지만 본다 — 새 학년도는 미래일 수 있다.)

`tests/admin-ui.test.js`:

```js
test('rowsFromSheet: 빈 줄·공백·숫자 학년', () => {
  const aoa = [['구분', '이름 ', '학년', '반', '담당교사'], ['학생', ' 가 ', '1', '1반', '김선생'], ['', '', '', '', ''], ['행정교사', '나', '', '행정팀', '나']];
  assert.deepEqual(plain(V.rowsFromSheet(aoa)), [
    { 구분: '학생', 이름: '가', 학년: '1학년', 반: '1반', 담당교사: '김선생', _row: 2 },
    { 구분: '행정교사', 이름: '나', 학년: '', 반: '행정팀', 담당교사: '나', _row: 4 },
  ]);
});
test('rowsFromPaste: 열 이름 줄이 있어도 없어도', () => {
  assert.equal(V.rowsFromPaste('구분\t이름\t학년\t반\t담당교사\n학생\t가\t1학년\t1반\t김').length, 1);
  assert.equal(V.rowsFromPaste('학생\t가\t1학년\t1반\t김\n학생\t나\t1학년\t1반\t김\n').length, 2);
});
```

`tests/public-api.test.js`: `previewRoster`, `replaceRoster` 추가 → 최종 목록.

- [ ] **Step 2: 실패 확인** — Run: `node --test tests/admin-replace.test.js tests/admin-ui.test.js tests/public-api.test.js` → FAIL.
- [ ] **Step 3: 구현** — 화면: 학년도 입력(기본 지금 학년도 + 1), 시작주일 `<input type="date">`, 파일 `<input type="file" accept=".xlsx">` → `loadScript(XLSX_URL)` → `XLSX.read(arrayBuffer, { type: 'array' })` → 시트 `출석명단` 또는 첫 시트 → `rowsFromSheet` → `previewRoster` → 결과(인원 표, 오류 목록) → 오류 없으면 [교체하기] 켜짐 → `confirmDialog` 스펙 6장 문구 → `replaceRoster` → 보관 파일 링크와 `showSaved('명단을 바꿨어요')`. SheetJS를 못 불러오면 붙여넣기 `<textarea>` + [확인] → `rowsFromPaste`.
- [ ] **Step 4: 통과 확인** — `npm test` PASS. 미리보기 명단 교체 탭에서 `참고자료/중등부_출석부_명단_예시.xlsx` 선택 → "학생 179명, 행정교사 10명, 담임교사 26명, 반 27개" → 교체 → 보관 링크(가짜 주소) → 대시보드가 새 명단.
- [ ] **Step 5: 커밋** — `git commit -m "feat: 관리자 화면에서 엑셀 파일로 명단 교체 (보관 복사 후)"`

---

### Task 8: 대시보드 표시 변경 (장기결석 판정, 예외, 뺀 사람)

**Files:**
- Modify: `src/DashCalc.html`, `src/Dashboard.html`, `src/Styles.html`
- Test: `tests/dashcalc-weekly.test.js`, `tests/dashcalc-people.test.js`, `tests/dashcalc-reference.test.js`, `tests/dashboard-ui.test.js`, `tests/helpers/reference-data.js`(모양 갱신: `status` 대신 `removed: ''`, `moves: [{ from, cls }]`, `기준: { 장기결석: 3, 등반: 3 }` — reference는 3주 기준이었으므로 맞춰 보기 테스트는 3으로)

**Interfaces:**
- Consumes: Task 2·3의 데이터 모양(`removed`, `moves {from, cls}`, `exceptions`, `기준.장기결석`)
- Produces:
  - `dcMemberAt(person, week)` → `{ cls }` 또는 `null`(`cls === ''`). `DC_ACTIVE` 삭제.
  - `dcIsException(person, week)` → bool
  - `dcCell` → `{ state, excluded, exception }`
  - `dcStreaks(data)` → 장기결석 목록(기준 `data.기준.장기결석`, 대상: 학생이고 `removed`가 비었거나 최근주일보다 뒤). 열 그대로.
  - `dcLongAbsentIds(data)` → `{ 학생ID: true }` (dcStreaks 결과로)
  - `dcLongAbsent` 삭제. `dcRateTable(opt)`의 `includeInactive` → `includeRemoved`(뺀 사람 포함). `dcRosterView`의 `hot` = 장기결석, 반 카드 순서 담임 → 장기결석 아님 → 장기결석.
  - `dcPersonDetail` → `absences`에서 예외 날짜 빠짐, `exceptions: [{ week, weekNo, reason }]` 추가(reasonMap 없으면 reason null). `strip[]`에 `exception`.
  - Dashboard: `cellHtml(cell, hasReason)` — `exception`이면 `'<span class="dash-badge is-o is-exception" aria-label="출석(예외인정)"><small>예외</small></span>'`. `summaryLine` → `{ week, present, enrolled, longAbsent, threshold, excluded }`(요약 문구 `'장기결석 학생 N명'`). 장기결석 탭은 목록 하나 + 등반. "졸업·전출 포함" → `'명단에서 뺀 사람 포함'`. 관리자 로그인 시 머리에 `<a class="dash-link" href="' + pageUrl('admin') + '">관리자 화면</a>'`. 이름 옆 "장기결석" 표시는 `dcLongAbsentIds`.
  - `getAbsenceReasons` 줄의 `exception: true`는 상세 패널의 `exceptions[].reason`에 쓰인다(`dcReasonMap`은 그대로 week→reason).

- [ ] **Step 1: 실패하는 테스트 쓰기**
  - `dashcalc-people`: `dcStreaks`는 기준 4 — 테스트 데이터 `longAbsent`(연속 5)와 `promoteYes`(연속 4) 포함, `streak` 사례(3) 제외; `dcLongAbsentIds`; 예외 칸(`makeData`에 예외 하나 넣은 데이터): `dcCell(...).exception === true`, `dcCount`가 출석으로 셈, `dcStreaks`에서 끊김, `dcPersonDetail`의 `absences`에 없고 `exceptions`에 있음; `dcRateTable({ includeRemoved: false })`는 `removed` 사례 제외, `true`면 포함.
  - `dashcalc-weekly`: `dcMemberAt`이 `{ cls }`; 뺀 사람(`removed` 사례)은 W6부터 재적 인원에서 빠짐(`dcWeeklyCounts(data,'c:2학년 2반',[W5,W6])` 차이 1).
  - `dashboard-ui`: `cellHtml({ state: 'o', exception: true }, false)` 문자열, `summaryLine(makeData()).longAbsent >= 2`, `threshold === 4`.
- [ ] **Step 2: 실패 확인** — Run: `node --test tests/dashcalc-*.test.js tests/dashboard-ui.test.js` → FAIL.
- [ ] **Step 3: 구현** — `.dash-badge.is-exception small { font-size: 10px; margin-left: 10px; color: var(--dash-ok); }` 처럼 점 옆 작은 글자(배지 너비 auto, 최소 26px).
- [ ] **Step 4: 통과 확인** — `npm test` PASS. 미리보기 대시보드: 장기결석 탭에 장유지(연속 5)·권지희(연속 4), 박우원 없음; 관리자 화면에서 예외인정한 칸이 "예외"로 보임; 관리자 로그인 시 "관리자 화면" 링크.
- [ ] **Step 5: 커밋** — `git commit -m "feat: 대시보드 장기결석 4주 판정, 예외인정 표시, 명단에서 뺀 사람"`

---

### Task 9: 배포 파일, 안내, 기준 문서

**Files:**
- Modify: `deploy/Code.gs`(다시 만듦), `manual/배포안내.md`, `CLAUDE.md`(진행 상태)

- [ ] **Step 1:** Run: `node dev/build-deploy.js` → Expected: `deploy/Code.gs N줄`, `grep -c "function replaceRoster" deploy/Code.gs` → `1`.
- [ ] **Step 2: 배포안내.md**
  - 파일 표에 `AdminApi.gs`(스크립트, 파일별 붙여 넣기용)와 `Admin.html`(HTML) 추가 — 합친 방법은 Code + HTML 7개.
  - "3단계로 올릴 때" 절: 코드 다시 붙여 넣기 → `Admin` HTML 새로 만들기 → 시트 메뉴 **출석부 → 시트 처음 만들기**(드라이브 권한 승인 창 → 승인, 빠진 열 추가) → 테스트 시트면 **테스트 데이터 만들기** → 새 버전 배포.
  - 관리자 화면 주소 `…/exec?page=admin`, 할 수 있는 일 4가지, 명단 교체 순서(학년도·시작주일 → 엑셀 파일 → 미리 확인 → 교체, 보관 파일은 같은 폴더).
  - 담임 안내 문장: "새 친구가 오면 출석 화면 명단 아래 **+ 새 친구 추가**". "모두 출석으로"가 없어졌다는 안내.
  - 설정 탭 설명: `장기결석기준`(기본 4), `연속결석기준` 줄은 지워도 됨.
  - 막혔을 때 표: 드라이브 권한, "이미 2번 인정했어요", "보관 파일을 만들지 못해서…".
- [ ] **Step 3:** `CLAUDE.md` 진행 상태를 "3단계 구현 완료(실제 배포 확인 대기)"로, 계획 링크 추가, 붙여 넣는 HTML 7개.
- [ ] **Step 4:** Run: `npm test` → 전부 PASS.
- [ ] **Step 5: 커밋** — `git commit -m "docs: 3단계 배포 파일과 안내"`
