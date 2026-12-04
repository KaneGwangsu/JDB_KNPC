# 1단계 출석 입력 구현 계획

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 선생님이 휴대폰으로 반을 고르고 주일 출석을 체크·저장·수정하는 Apps Script 웹앱과, 시트 준비·명단 가져오기·테스트 데이터 메뉴, 비개발자용 배포 안내를 만든다.

**Architecture:** 구글 시트에 붙은 Apps Script 프로젝트 하나. 계산 규칙은 순수 함수(`Rules.gs`)로 모아 Node.js로 테스트하고, 시트 접근은 `Data.gs`의 저장소 객체 뒤에 숨겨 테스트와 화면 미리보기에서는 메모리 가짜 저장소로 바꿔 끼운다. 화면은 HtmlService 한 페이지에 순수 JavaScript로 그린다.

**Tech Stack:** Google Apps Script(V8), HtmlService, Google Sheets, Node.js v24 내장 테스트 도구(`node --test`). 외부 라이브러리 없음.

**Spec:** [manual/superpowers/specs/2026-10-24-attendance-webapp-design.md](../specs/2026-10-24-attendance-webapp-design.md) (요구사항 기준: [CLAUDE.md](../../../CLAUDE.md))

**실행 전 준비:** 이 폴더는 아직 git 저장소가 아니다. 실행을 시작할 때 `git init`을 하고, 각 Task 끝의 커밋 단계를 따른다.

## 파일 구성

| 파일 | 하는 일 | Task |
|---|---|---|
| `package.json` | `npm test` 명령만 정의 (의존성 없음) | 1 |
| `tests/helpers/load.js` | `.gs`·`.html`의 스크립트를 한 vm 문맥에 올려 테스트에서 부르게 함 | 1 |
| `src/Rules.gs` | 날짜, 반 이름, 명단 변환, 그날 소속, 저장 계획, 시트 구조 상수 | 1–4 |
| `src/TestData.gs` | 가짜 명단·출석 만들기 (고정 시드) | 5 |
| `src/Data.gs` | 저장소 객체(시트 / 가짜) 바꿔 끼우기, 표 읽기·쓰기, 설정 읽기·쓰기 | 6 |
| `dev/fake-data.js` | 메모리 가짜 저장소 (테스트와 미리보기 공용) | 6 |
| `src/Setup.gs` | 시트 처음 만들기, 명단 가져오기, 테스트 데이터 넣기, 시트 메뉴 동작 | 6 |
| `src/Api.gs` | 화면이 부르는 서버 함수 3개 | 7 |
| `src/Code.gs` | `doGet`, `include`, `onOpen` | 8 |
| `src/Index.html` | 공통 화면 틀 | 8 |
| `src/Styles.html` | 디자인 | 8 |
| `src/App.html` | 공통 화면 함수 (서버 호출, 안내, 저장 완료 표시, 날짜 글자) | 8 |
| `dev/build-preview.js`, `dev/mock-run.js`, `dev/serve.js`, `.claude/launch.json` | 컴퓨터 브라우저 미리보기 | 8 |
| `src/Attendance.html` | 반 선택·출석 체크·저장 화면 | 9 |
| `manual/배포안내.md` | 비개발자용 배포·운영 안내 | 10 |

`src/` 안의 파일 이름이 곧 Apps Script 편집기의 파일 이름이다. `tests/`와 `dev/`는 배포하지 않는다.

## Global Constraints

- 글자 18px 이상, 누르는 버튼 높이 48px 이상
- 한 화면에 한 가지 일만. 안내 문구는 짧은 존댓말
- 날짜는 "2026-10-25" 형태의 글자, 시각은 "2026-10-25 12:31" 형태의 글자로 저장한다
- 시간대는 Asia/Seoul
- 출석 상태는 `출석` / `결석`. 미입력은 출석 탭에 줄이 없다
- 사유는 결석일 때만, 최대 100자
- 학생ID는 학생 `S0001`부터, 행정교사 `T0001`부터 (4자리)
- 반 이름 규칙: 반이름이 "숫자+반"이면 "학년 반이름"(예: "1학년 1반"), 그 밖에는 반이름 그대로 (성경고사반, 새친구반, 행정팀)
- 학생 상태: `재적` / `장기결석` / `졸업` / `전출`
- 저장 잠금은 최대 20초 기다림, 화면의 서버 응답 대기는 30초
- 서버 코드와 화면 코드 모두 ES2019 문법까지만 쓴다 (`?.`, `??` 금지)
- 파일 최상위 선언은 `function`과 `var`만 쓴다 (Apps Script 파일끼리, 그리고 테스트 vm 문맥에서 서로 보이게)
- 날짜 값 판별은 `Object.prototype.toString.call(v) === '[object Date]'`로 한다 (`instanceof Date`는 vm 문맥 사이에서 틀림)
- 한글 이름 정렬은 문자열 코드포인트 비교(`a < b`)로 한다. 한글 음절은 코드 순서가 가나다순이다
- 서버 함수가 화면에 돌려주는 값은 글자·숫자·불리언·배열·객체만 (Date 금지)
- 사용자에게 보이는 문구는 아래 "정해진 문구"를 글자 그대로 쓴다

**정해진 문구**

| 자리 | 문구 |
|---|---|
| 반 선택 제목 | `중등부 출석부` / `내 반을 눌러 주세요` |
| 버튼 | `모두 출석으로`, `저장하기`, `저장 중…`, `반 바꾸기`, `대시보드 보기`, `다시 저장`, `출석`, `결석` |
| 사유 칸 안내 | `사유(선택)` |
| 장기결석 표시 | `(장기결석)` |
| 저장 완료 | `저장됐어요 · {반} · {M월 D일} · {N}명` |
| 미입력 확인 | `{N}명이 아직 미입력이에요. 이대로 저장할까요?` [저장] [돌아가기] |
| 저장 안 한 변경 | `저장하지 않은 내용이 있어요. 저장하지 않고 옮길까요?` [옮기기] [돌아가기] |
| 집계 제외 주 | `이 주는 집계 제외 주예요 ({사유}). 입력은 할 수 있어요.` |
| 잠금 대기 초과 | `다른 선생님이 저장 중이에요. 잠시 후 다시 눌러 주세요.` |
| 응답 없음 | `인터넷 연결을 확인해 주세요` |
| 불러오는 중 | `불러오는 중…` |
| 명단 없음 | `아직 명단이 없어요. 관리자에게 알려 주세요.` |
| 주일 없음 | `아직 출석을 받을 주일이 없어요.` |
| 반 명단 비어 있음 | `이 날짜에 이 반 명단이 없어요.` |
| 대시보드·관리 자리 | `준비 중이에요` |

## Review Focus

1. **사유에 `<`, `>`, `&`, `"` 같은 글자가 들어감** → 그대로 저장되고 화면에는 글자 그대로 보여야 한다 (HTML로 해석되거나 화면이 깨지면 안 됨). 테스트: Task 4 `특수문자 사유를 그대로 저장한다`, Task 8 `esc`, Task 9 미리보기 확인.
2. **응답이 늦어 같은 내용을 다시 저장하거나, 두 휴대폰이 같은 반을 저장** → 한 학생의 한 주일은 언제나 한 줄이어야 한다. 테스트: Task 4 `같은 내용을 다시 저장하면 바뀌는 것이 없다`, Task 7 `두 번 저장해도 줄이 늘지 않는다`.
3. **휴대폰에 기억해 둔 반이 사라짐** (새 학년 교체 뒤 "1학년 9반"이 없어지는 경우) → 오류 없이 반 선택 화면이 나와야 한다. 테스트: Task 9 `pickStartClass`.
4. **엑셀에서 붙여 넣은 값의 앞뒤 공백과 빈 줄** → 공백은 지우고 빈 줄은 건너뛰어야 한다. 테스트: Task 2 `앞뒤 공백과 빈 줄을 정리한다`.
5. **관리자가 집계제외주 탭에 날짜를 직접 적어 구글 시트가 날짜 형식으로 바꿔 버림** → 글자 날짜와 똑같이 읽혀야 한다. 테스트: Task 1 `normalizeCell`, Task 7 `날짜 형식 셀로 적힌 집계 제외 주도 알아본다`.

---

### Task 1: 날짜 규칙과 테스트 도구

**Files:**
- Create: `package.json`, `tests/helpers/load.js`, `src/Rules.gs`
- Test: `tests/rules-date.test.js`

**Interfaces:**
- Produces (`tests/helpers/load.js`):
  - `load(files: string[]) -> object` — 프로젝트 루트 기준 경로의 파일들을 한 vm 문맥에 차례로 올리고 그 문맥을 돌려준다. `.gs`·`.js`는 그대로, `.html`은 `src` 속성이 없는 `<script>` 블록 안쪽만 올린다. 문맥에는 `console`과 빈 `document`·`window`·`localStorage` 흉내를 넣는다. 맨 위에서 `process.env.TZ = 'Asia/Seoul'`.
  - `plain(value) -> any` — `JSON.parse(JSON.stringify(value))`. vm 문맥의 배열·객체를 `deepStrictEqual`로 비교할 때 쓴다.
- Produces (`src/Rules.gs`):
  - `normalizeCell(value: any) -> string` — 날짜 값: 시·분이 0이면 `toDateKey`, 아니면 `formatTimestamp`. `null`·`undefined` → `''`. 숫자 → `String`. 글자 → 앞뒤 공백 제거.
  - `toDateKey(date: Date) -> string` — 그 문맥의 시간대(Asia/Seoul) 기준 `yyyy-MM-dd`
  - `formatTimestamp(date: Date) -> string` — `yyyy-MM-dd HH:mm`
  - `isSundayKey(key: string) -> boolean` — 형식이 `yyyy-MM-dd`이고 실제 있는 날짜이며 일요일
  - `addWeeks(key: string, n: number) -> string`
  - `defaultSunday(todayKey: string) -> string` — 일요일이면 그날, 아니면 지난 일요일
  - `sundaysBetween(startKey: string, endKey: string) -> string[]` — 오름차순, 양 끝 포함. 시작이 일요일이 아니면 다음 일요일부터. 시작이 끝보다 뒤면 `[]`
  - 날짜 계산은 `Date.UTC`로 해서 시간대 영향을 받지 않게 한다.

- [ ] **Step 1: `package.json` 만들기**

```json
{ "name": "jungdeungbu-attendance", "private": true, "scripts": { "test": "node --test \"tests/*.test.js\"" } }
```

- [ ] **Step 2: `tests/helpers/load.js`와 실패하는 테스트 쓰기**

```js
// tests/rules-date.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const R = load(['src/Rules.gs']);

test('toDateKey는 서울 시간 기준 날짜 글자를 만든다', () => {
  assert.equal(R.toDateKey(new Date(2026, 9, 25, 23, 59)), '2026-10-25');
});
test('normalizeCell: 날짜 셀, 시각 셀, 숫자, 공백, 빈 값', () => {
  assert.equal(R.normalizeCell(new Date(2026, 7, 2)), '2026-08-02');
  assert.equal(R.normalizeCell(new Date(2026, 9, 25, 12, 31)), '2026-10-25 12:31');
  assert.equal(R.normalizeCell(27), '27');
  assert.equal(R.normalizeCell('  강현성 '), '강현성');
  assert.equal(R.normalizeCell(null), '');
});
test('isSundayKey', () => {
  assert.equal(R.isSundayKey('2026-10-25'), true);
  assert.equal(R.isSundayKey('2026-10-24'), false);
  assert.equal(R.isSundayKey('2026-02-29'), false);
  assert.equal(R.isSundayKey('2026-10-25 12:00'), false);
});
test('defaultSunday: 주일은 그날, 월~토는 지난 주일', () => {
  assert.equal(R.defaultSunday('2026-10-25'), '2026-10-25');
  assert.equal(R.defaultSunday('2026-10-24'), '2026-10-18');
  assert.equal(R.defaultSunday('2026-10-26'), '2026-10-25');
});
test('addWeeks와 sundaysBetween', () => {
  assert.equal(R.addWeeks('2026-12-27', 1), '2027-01-03');
  assert.equal(R.addWeeks('2026-01-04', -1), '2025-12-28');
  assert.deepEqual(plain(R.sundaysBetween('2026-10-04', '2026-10-25')),
    ['2026-10-04', '2026-10-11', '2026-10-18', '2026-10-25']);
  assert.deepEqual(plain(R.sundaysBetween('2026-10-01', '2026-10-11')), ['2026-10-04', '2026-10-11']);
  assert.deepEqual(plain(R.sundaysBetween('2026-11-01', '2026-10-25')), []);
});
```

- [ ] **Step 3: 실패 확인**

Run: `node --test tests/rules-date.test.js`
Expected: FAIL (`src/Rules.gs` 없음 또는 `R.toDateKey is not a function`)

- [ ] **Step 4: `src/Rules.gs`에 위 Interfaces의 날짜 함수 7개 구현**

- [ ] **Step 5: 통과 확인**

Run: `node --test tests/rules-date.test.js`
Expected: PASS 5개

- [ ] **Step 6: 커밋**

```bash
git add package.json tests/helpers/load.js tests/rules-date.test.js src/Rules.gs
git commit -m "feat: 날짜 규칙과 테스트 도구"
```

---

### Task 2: 반 이름 규칙과 명단 변환

**Files:**
- Modify: `src/Rules.gs`
- Test: `tests/rules-roster.test.js`

**Interfaces:**
- Consumes: 없음
- Produces (`src/Rules.gs`):
  - `var ROSTER_HEADERS = ['구분', '이름', '학년', '반', '담당교사']`
  - `var GRADES = ['1학년', '2학년', '3학년']`, `var KINDS = ['학생', '행정교사']`
  - `classKeyOf(grade: string, className: string) -> string` — `/^\d+반$/`이면 `grade + ' ' + className`, 아니면 `className`
  - `validateRosterHeader(headers: string[]) -> string[]` — 빠진 열마다 `열 이름이 달라요: '{열}' 열이 없어요`. 다른 열이 더 있어도 괜찮다.
  - `buildRoster(rows: RosterRow[], startSunday: string, stamp: string) -> { errors: string[], classes: ClassRow[], students: StudentRow[], history: HistoryRow[] }`
    - `RosterRow = { 구분, 이름, 학년, 반, 담당교사, _row? }` (`_row`는 시트 줄 번호, 없으면 순번 + 1)
    - `ClassRow = { 반, 학년, 반이름, 담당교사, 구분, 순서: number }` — 학년별 반이 아니면 `학년`은 `''`. 학생이 한 명이라도 있으면 `구분`은 `학생`, 아니면 `행정교사`.
    - `StudentRow = { 학생ID, 구분, 이름, 학년, 반, 상태: '재적', 등록일: startSunday }`
    - `HistoryRow = { 처리일시: stamp, 학생ID, 이름, 종류: '등록', 이전: '', 이후: 반, 적용주일: startSunday }`
    - 반 순서: ① 학년별 반을 `GRADES` 순서, 반 번호 순 ② 학년과 상관없는 학생 반을 처음 나온 순 ③ 행정교사 반을 처음 나온 순. `순서`는 1부터.
    - ID는 입력 순서대로 `S0001…`, `T0001…`
    - 모든 칸은 앞뒤 공백을 지운다. 모든 칸이 빈 줄은 건너뛴다.
    - 오류 문구 (하나라도 있으면 `classes`·`students`·`history`는 빈 배열):
      - `{줄}번째 줄: 이름이 비어 있어요`
      - `{줄}번째 줄: 구분은 '학생' 또는 '행정교사'여야 해요`
      - `{줄}번째 줄: 학년은 1학년, 2학년, 3학년 중 하나여야 해요` (학년이 비어 있지 않은데 목록에 없을 때)
      - `{줄}번째 줄: 반이 비어 있어요`
      - `{줄}번째 줄: {반이름}은 학년이 필요해요` (학년별 반인데 학년이 빔)
      - `{반}: 담당교사가 줄마다 달라요 ({이름1}, {이름2})` (다른 오류가 없는 줄끼리 비교한다. 빈 담당교사는 비교에서 뺀다. 이름은 처음 나온 순)

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
// tests/rules-roster.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const R = load(['src/Rules.gs']);

const rows = [
  { 구분: '학생', 이름: '강현성', 학년: '1학년', 반: '1반', 담당교사: '김형석' },
  { 구분: '학생', 이름: '박나원', 학년: '1학년', 반: '1반', 담당교사: '김형석' },
  { 구분: '학생', 이름: '강현성', 학년: '2학년', 반: '3반', 담당교사: '권은정' },
  { 구분: '학생', 이름: '김하윤', 학년: '1학년', 반: '성경고사반', 담당교사: '조태호' },
  { 구분: '학생', 이름: '서태아', 학년: '1학년', 반: '새친구반', 담당교사: '신민규' },
  { 구분: '학생', 이름: '윤예서', 학년: '2학년', 반: '새친구반', 담당교사: '신민규' },
  { 구분: '행정교사', 이름: '정재현', 학년: '', 반: '행정팀', 담당교사: '정재현' },
];

test('classKeyOf', () => {
  assert.equal(R.classKeyOf('1학년', '1반'), '1학년 1반');
  assert.equal(R.classKeyOf('2학년', '10반'), '2학년 10반');
  assert.equal(R.classKeyOf('1학년', '성경고사반'), '성경고사반');
  assert.equal(R.classKeyOf('', '행정팀'), '행정팀');
});
test('buildRoster: 반 순서, 학년과 상관없는 반, ID, 등록 이력', () => {
  const r = plain(R.buildRoster(rows, '2026-01-04', '2026-01-04 09:00'));
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.classes.map(c => c.반), ['1학년 1반', '2학년 3반', '성경고사반', '새친구반', '행정팀']);
  assert.deepEqual(r.classes[2], { 반: '성경고사반', 학년: '', 반이름: '성경고사반', 담당교사: '조태호', 구분: '학생', 순서: 3 });
  assert.equal(r.classes[4].구분, '행정교사');
  assert.deepEqual(r.students.map(s => s.학생ID), ['S0001', 'S0002', 'S0003', 'S0004', 'S0005', 'S0006', 'T0001']);
  assert.deepEqual(r.students[2], { 학생ID: 'S0003', 구분: '학생', 이름: '강현성', 학년: '2학년', 반: '2학년 3반', 상태: '재적', 등록일: '2026-01-04' });
  assert.equal(r.history.length, 7);
  assert.deepEqual(r.history[0], { 처리일시: '2026-01-04 09:00', 학생ID: 'S0001', 이름: '강현성', 종류: '등록', 이전: '', 이후: '1학년 1반', 적용주일: '2026-01-04' });
});
test('buildRoster: 앞뒤 공백과 빈 줄을 정리한다', () => {
  const r = plain(R.buildRoster([
    { 구분: ' 학생', 이름: ' 강현성 ', 학년: '1학년 ', 반: ' 1반', 담당교사: '김형석 ' },
    { 구분: '', 이름: '', 학년: '', 반: '', 담당교사: '' },
  ], '2026-01-04', '2026-01-04 09:00'));
  assert.deepEqual(r.errors, []);
  assert.equal(r.students.length, 1);
  assert.equal(r.students[0].이름, '강현성');
  assert.equal(r.students[0].반, '1학년 1반');
  assert.equal(r.classes[0].담당교사, '김형석');
});
test('buildRoster: 잘못된 줄을 줄 번호와 함께 알려 준다', () => {
  const base = { 구분: '학생', 이름: '가', 학년: '1학년', 반: '1반', 담당교사: '김형석' };
  const r = plain(R.buildRoster([
    Object.assign({}, base, { 이름: '', _row: 2 }),
    Object.assign({}, base, { 구분: '선생님', _row: 3 }),
    Object.assign({}, base, { 학년: '4학년', _row: 4 }),
    Object.assign({}, base, { 학년: '', 반: '2반', _row: 5 }),
    Object.assign({}, base, { 반: '', _row: 6 }),
    Object.assign({}, base, { _row: 7 }),
    Object.assign({}, base, { 담당교사: '이영희', _row: 8 }),
  ], '2026-01-04', '2026-01-04 09:00'));
  assert.deepEqual(r.errors, [
    '2번째 줄: 이름이 비어 있어요',
    "3번째 줄: 구분은 '학생' 또는 '행정교사'여야 해요",
    '4번째 줄: 학년은 1학년, 2학년, 3학년 중 하나여야 해요',
    '5번째 줄: 2반은 학년이 필요해요',
    '6번째 줄: 반이 비어 있어요',
    '1학년 1반: 담당교사가 줄마다 달라요 (김형석, 이영희)',
  ]);
  assert.deepEqual(r.students, []);
});
test('validateRosterHeader', () => {
  assert.deepEqual(plain(R.validateRosterHeader(['구분', '이름', '학년', '반', '담당교사', '비고'])), []);
  assert.deepEqual(plain(R.validateRosterHeader(['구분', '이름', '학년', '반'])), ["열 이름이 달라요: '담당교사' 열이 없어요"]);
});
```

줄 단위 오류를 먼저 줄 순서대로, 반 단위 오류(담당교사)를 그 뒤에 둔다.

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/rules-roster.test.js`
Expected: FAIL (`R.classKeyOf is not a function`)

- [ ] **Step 3: `src/Rules.gs`에 Interfaces의 상수 3개와 함수 3개 구현**

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: PASS (Task 1·2 테스트 모두)

- [ ] **Step 5: 커밋**

```bash
git add src/Rules.gs tests/rules-roster.test.js
git commit -m "feat: 반 이름 규칙과 명단 변환"
```

---

### Task 3: 그날의 소속과 반 명단

**Files:**
- Modify: `src/Rules.gs`
- Test: `tests/rules-membership.test.js`

**Interfaces:**
- Consumes: Task 2의 `StudentRow`, `HistoryRow`
- Produces (`src/Rules.gs`):
  - `var ACTIVE_STATUSES = ['재적', '장기결석']`
  - `membershipAt(student: StudentRow, events: HistoryRow[], dateKey: string) -> { 반, 상태 } | null` — 설계 문서 5.2. 지금 상태에서 출발해, 그 학생의 이력 중 `적용주일 > dateKey`인 것을 적용주일·처리일시가 늦은 것부터 되돌린다. `등록`을 되돌리면 `null`. `반이동`은 반을 `이전`으로, `상태변경`은 상태를 `이전`으로. 이력에 `등록`이 없고 `student.등록일 > dateKey`이면 `null` (시트를 직접 고친 경우).
  - `rosterAt(data: { students: StudentRow[], history: HistoryRow[], attendance: AttendanceRow[] }, classKey: string, dateKey: string) -> Member[]`
    - `AttendanceRow = { 날짜, 학생ID, 이름, 반, 구분, 상태, 사유, 저장시각, _row? }`
    - `Member = { 학생ID, 이름, 학년, 구분, 장기결석: boolean, 상태: '출석'|'결석'|'', 사유: string }`
    - 명단 = (그날 소속이 `classKey`이고 그날 상태가 `ACTIVE_STATUSES`인 사람) + (`날짜 === dateKey && 반 === classKey`인 출석 기록의 사람). 기록이 있으면 `상태`·`사유`를 채운다.
    - `장기결석`은 그날 상태가 `장기결석`인지. 학생 탭에 없는 기록이면 이름은 기록에서, 학년 `''`, 장기결석 `false`.
    - 정렬: 장기결석이 아닌 사람 먼저, 그다음 이름, 그다음 학생ID (코드포인트 비교)
  - `addDisplayNames(members: Member[]) -> Array<Member & { 표시이름 }>` — 이름이 겹치지 않으면 이름 그대로. 겹치는 사람들의 학년이 모두 다르고 비어 있지 않으면 `이름 (학년)`, 아니면 `이름 (학생ID)`.

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
// tests/rules-membership.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const R = load(['src/Rules.gs']);

const st = (id, 이름, 반, 상태, 등록일) => ({ 학생ID: id, 구분: '학생', 이름, 학년: '1학년', 반, 상태, 등록일: 등록일 || '2026-01-04' });
const ev = (id, 종류, 이전, 이후, 적용주일) => ({ 처리일시: 적용주일 + ' 09:00', 학생ID: id, 이름: '', 종류, 이전, 이후, 적용주일 });
const data = {
  students: [
    st('S1', '강현성', '1학년 1반', '재적'),
    st('S2', '라온유', '1학년 3반', '재적'),
    st('S3', '다은비', '1학년 1반', '장기결석'),
    st('S4', '마서진', '1학년 1반', '전출'),
    st('S5', '나민준', '1학년 1반', '재적', '2026-10-11'),
    st('S6', '바하늘', '1학년 1반', '재적', '2026-10-18'),
  ],
  history: [
    ev('S1', '등록', '', '1학년 1반', '2026-01-04'),
    ev('S2', '등록', '', '1학년 2반', '2026-01-04'),
    ev('S2', '반이동', '1학년 2반', '1학년 3반', '2026-10-04'),
    ev('S3', '등록', '', '1학년 1반', '2026-01-04'),
    ev('S3', '상태변경', '재적', '장기결석', '2026-10-11'),
    ev('S4', '등록', '', '1학년 1반', '2026-01-04'),
    ev('S4', '상태변경', '재적', '전출', '2026-10-11'),
    ev('S5', '등록', '', '1학년 1반', '2026-10-11'),
  ],
  attendance: [
    { 날짜: '2026-10-11', 학생ID: 'S1', 이름: '강현성', 반: '1학년 1반', 구분: '학생', 상태: '출석', 사유: '', 저장시각: '' },
    { 날짜: '2026-10-18', 학생ID: 'S4', 이름: '마서진', 반: '1학년 1반', 구분: '학생', 상태: '결석', 사유: '이사', 저장시각: '' },
  ],
};
const eventsOf = id => data.history.filter(e => e.학생ID === id);
const ids = list => plain(list).map(m => m.학생ID);

test('membershipAt: 반 이동 전후', () => {
  const s2 = data.students[1];
  assert.deepEqual(plain(R.membershipAt(s2, eventsOf('S2'), '2026-09-27')), { 반: '1학년 2반', 상태: '재적' });
  assert.deepEqual(plain(R.membershipAt(s2, eventsOf('S2'), '2026-10-04')), { 반: '1학년 3반', 상태: '재적' });
});
test('membershipAt: 등록 전이면 null (이력이 없으면 등록일로 판단)', () => {
  assert.equal(R.membershipAt(data.students[4], eventsOf('S5'), '2026-10-04'), null);
  assert.equal(R.membershipAt(data.students[5], [], '2026-10-11'), null);
});
test('rosterAt: 상태 변경과 등록 시점을 따르고 장기결석은 맨 아래', () => {
  assert.deepEqual(ids(R.rosterAt(data, '1학년 1반', '2026-10-04')), ['S1', 'S3', 'S4']);
  const oct11 = plain(R.rosterAt(data, '1학년 1반', '2026-10-11'));
  assert.deepEqual(oct11.map(m => m.학생ID), ['S1', 'S5', 'S3']);
  assert.equal(oct11[2].장기결석, true);
  assert.equal(oct11[0].상태, '출석');
  assert.equal(oct11[1].상태, '');
});
test('rosterAt: 전출한 사람도 그날 기록이 있으면 보인다', () => {
  const m = plain(R.rosterAt(data, '1학년 1반', '2026-10-18')).find(x => x.학생ID === 'S4');
  assert.deepEqual([m.상태, m.사유], ['결석', '이사']);
});
test('rosterAt: 반 이동 전 날짜는 이전 반 명단에 있다', () => {
  assert.deepEqual(ids(R.rosterAt(data, '1학년 2반', '2026-09-27')), ['S2']);
  assert.deepEqual(ids(R.rosterAt(data, '1학년 2반', '2026-10-04')), []);
});
test('addDisplayNames', () => {
  const m = (id, 이름, 학년) => ({ 학생ID: id, 이름, 학년 });
  assert.deepEqual(plain(R.addDisplayNames([m('S7', '김하윤', '2학년'), m('S8', '김하윤', '3학년'), m('S1', '강현성', '1학년')])).map(x => x.표시이름),
    ['김하윤 (2학년)', '김하윤 (3학년)', '강현성']);
  assert.deepEqual(plain(R.addDisplayNames([m('S7', '김하윤', '2학년'), m('S8', '김하윤', '2학년')])).map(x => x.표시이름),
    ['김하윤 (S7)', '김하윤 (S8)']);
});
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/rules-membership.test.js`
Expected: FAIL (`R.membershipAt is not a function`)

- [ ] **Step 3: `src/Rules.gs`에 Interfaces의 상수 1개와 함수 3개 구현**

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/Rules.gs tests/rules-membership.test.js
git commit -m "feat: 그날의 소속과 반 명단 계산"
```

---

### Task 4: 저장 계획과 날짜 검사

**Files:**
- Modify: `src/Rules.gs`
- Test: `tests/rules-save.test.js`

**Interfaces:**
- Consumes: Task 3의 `Member`, `AttendanceRow`; Task 1의 `isSundayKey`, `defaultSunday`
- Produces (`src/Rules.gs`):
  - `var MAX_REASON = 100`
  - `validateSunday(dateKey: string, startSunday: string, todayKey: string) -> string | null` — 차례로 검사해 첫 오류 문구를 돌려준다:
    - `주일 날짜가 아니에요`
    - `학년도 시작({startSunday}) 전 날짜예요`
    - `아직 오지 않은 주일이에요` (`dateKey > defaultSunday(todayKey)`)
  - `planSave(p: { dateKey, classKey, roster: Member[], existing: AttendanceRow[], entries: Entry[], savedAt }) -> { errors: string[], inserts: AttendanceRow[], updates: AttendanceRow[], deletes: number[], saved: number }`
    - `Entry = { 학생ID, 상태: '출석'|'결석'|'', 사유 }`
    - `existing`는 그 날짜의 출석 기록 전부 (반 상관없이, `_row` 포함)
    - 오류 문구 (하나라도 있으면 나머지 배열은 비우고 `saved: 0`):
      - `명단에 없는 학생이 있어요 ({학생ID})` (roster에 없는 ID)
      - `출석 상태 값이 잘못됐어요 ({학생ID})`
      - `사유는 100자까지 쓸 수 있어요 ({이름})` (앞뒤 공백을 지운 뒤 101자 이상)
    - 사유는 앞뒤 공백을 지우고, 상태가 `출석`이면 `''`
    - `상태 === ''`: 기존 줄이 있으면 그 `_row`를 `deletes`에
    - 기존 줄이 있고 `반`·`상태`·`사유` 중 하나라도 다르면 `updates`에 (`_row` 유지, `반 = classKey`, `저장시각 = savedAt`). 같으면 아무것도 하지 않는다.
    - 기존 줄이 없으면 `inserts`에 `{ 날짜, 학생ID, 이름, 반: classKey, 구분, 상태, 사유, 저장시각: savedAt }` (이름·구분은 roster에서)
    - `saved` = 상태가 `출석`·`결석`인 entry 수

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
// tests/rules-save.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const R = load(['src/Rules.gs']);

const D = '2026-10-25', C = '1학년 1반', AT = '2026-10-25 12:31';
const mem = (id, 이름) => ({ 학생ID: id, 이름, 학년: '1학년', 구분: '학생', 장기결석: false, 상태: '', 사유: '' });
const roster = [mem('S1', '강현성'), mem('S2', '박나원'), mem('S3', '신채진')];
const rec = (row, id, 이름, 상태, 사유) => ({ _row: row, 날짜: D, 학생ID: id, 이름, 반: C, 구분: '학생', 상태, 사유, 저장시각: '2026-10-25 12:00' });
const existing = [rec(5, 'S1', '강현성', '출석', ''), rec(6, 'S2', '박나원', '결석', '감기')];
const plan = entries => plain(R.planSave({ dateKey: D, classKey: C, roster, existing, entries, savedAt: AT }));

test('새로 쓰기, 고치기, 그대로 두기', () => {
  const p = plan([
    { 학생ID: 'S1', 상태: '출석', 사유: '' },
    { 학생ID: 'S2', 상태: '출석', 사유: '감기' },
    { 학생ID: 'S3', 상태: '결석', 사유: ' 병원 ' },
  ]);
  assert.deepEqual(p.errors, []);
  assert.deepEqual(p.updates.map(u => [u._row, u.상태, u.사유, u.저장시각]), [[6, '출석', '', AT]]);
  assert.deepEqual(p.inserts, [{ 날짜: D, 학생ID: 'S3', 이름: '신채진', 반: C, 구분: '학생', 상태: '결석', 사유: '병원', 저장시각: AT }]);
  assert.deepEqual(p.deletes, []);
  assert.equal(p.saved, 3);
});
test('미입력으로 되돌리면 줄을 지운다', () => {
  const p = plan([{ 학생ID: 'S1', 상태: '', 사유: '' }]);
  assert.deepEqual(p.deletes, [5]);
  assert.equal(p.saved, 0);
});
test('같은 내용을 다시 저장하면 바뀌는 것이 없다', () => {
  const p = plan([{ 학생ID: 'S1', 상태: '출석', 사유: '' }, { 학생ID: 'S2', 상태: '결석', 사유: '감기' }]);
  assert.deepEqual([p.inserts, p.updates, p.deletes], [[], [], []]);
});
test('특수문자 사유를 그대로 저장한다', () => {
  const p = plan([{ 학생ID: 'S3', 상태: '결석', 사유: '<b>병원</b> & "검사"' }]);
  assert.equal(p.inserts[0].사유, '<b>병원</b> & "검사"');
});
test('잘못된 값은 아무것도 저장하지 않고 이유를 알려 준다', () => {
  assert.deepEqual(plan([{ 학생ID: 'S9', 상태: '출석', 사유: '' }]).errors, ['명단에 없는 학생이 있어요 (S9)']);
  assert.deepEqual(plan([{ 학생ID: 'S1', 상태: '지각', 사유: '' }]).errors, ['출석 상태 값이 잘못됐어요 (S1)']);
  const p = plan([{ 학생ID: 'S3', 상태: '결석', 사유: '가'.repeat(101) }, { 학생ID: 'S1', 상태: '', 사유: '' }]);
  assert.deepEqual(p.errors, ['사유는 100자까지 쓸 수 있어요 (신채진)']);
  assert.deepEqual([p.inserts, p.updates, p.deletes, p.saved], [[], [], [], 0]);
  assert.deepEqual(plan([{ 학생ID: 'S3', 상태: '결석', 사유: '가'.repeat(100) }]).errors, []);
});
test('validateSunday', () => {
  assert.equal(R.validateSunday('2026-10-24', '2026-01-04', '2026-10-24'), '주일 날짜가 아니에요');
  assert.equal(R.validateSunday('2025-12-28', '2026-01-04', '2026-10-24'), '학년도 시작(2026-01-04) 전 날짜예요');
  assert.equal(R.validateSunday('2026-10-25', '2026-01-04', '2026-10-24'), '아직 오지 않은 주일이에요');
  assert.equal(R.validateSunday('2026-10-18', '2026-01-04', '2026-10-24'), null);
  assert.equal(R.validateSunday('2026-10-25', '2026-01-04', '2026-10-25'), null);
});
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/rules-save.test.js`
Expected: FAIL (`R.planSave is not a function`)

- [ ] **Step 3: `src/Rules.gs`에 Interfaces의 상수 1개와 함수 2개 구현**

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/Rules.gs tests/rules-save.test.js
git commit -m "feat: 출석 저장 계획과 날짜 검사"
```

---

### Task 5: 가짜 데이터 만들기

**Files:**
- Create: `src/TestData.gs`
- Test: `tests/testdata.test.js`

**Interfaces:**
- Consumes: `buildRoster`, `addWeeks`, `membershipAt` (Task 1–3)
- Produces (`src/TestData.gs`):
  - `buildTestData(endSunday: string, weeks: number, seed: number) -> TestData`. `weeks < 8`이면 `'테스트 데이터는 8주 이상이어야 해요'`를 던진다.
  - `TestData = { settings: { 학년도, 시작주일 }, classes, students, history, attendance, excluded: [{ 날짜, 사유 }], cases }`
  - 주차: `W1 = addWeeks(endSunday, -(weeks - 1))` … `Wn = endSunday`. `시작주일 = W1`, `학년도 = W1의 연도`.
  - 반 구성은 예시 명단과 같게: 1학년 1~9반·2학년 1~9반·3학년 1~6반 (반마다 6~8명), 성경고사반 (1학년 8명), 새친구반 (1·2·3학년 섞어 9명), 행정팀 (행정교사 10명, 담당교사는 그중 첫 사람). 이름과 담당교사는 시드로 만든 가짜 이름 (`mulberry32` 같은 고정 시드 난수). 겹치는 이름은 다시 뽑되, 아래 동명이인만 일부러 겹친다.
  - 명단은 `buildRoster(rows, 시작주일, 시작주일 + ' 09:00')`로 만들고, 그 뒤 아래 상황을 학생 탭·변경이력에 반영한다.
  - 보통 학생 출석: 매주 85% 출석, 나머지 결석. 결석 사유는 `['감기', '가족 행사', '학원', '늦잠', '']` 중 하나. 모든 기록의 `반`은 그날 소속(`membershipAt`), `저장시각`은 `날짜 + ' 12:30'`.
  - `cases` (테스트와 2단계에서 씀):
    - `sameNameOtherClass: [id, id]` — 1학년 1반과 2학년 3반의 `강현성`
    - `sameNameSameClass: [id, id]` — 새친구반의 `김하윤` (2학년, 3학년)
    - `moved: id` — 1학년 2반 → 1학년 3반, 적용주일 W4
    - `longAbsent: id` — 재적 → 장기결석, 적용주일 W3. W3부터는 결석이거나 기록 없음
    - `streak: id` — W1~W3 출석, W4 결석, W5 기록 없음, W6 결석, W7 결석, W8 결석
    - `promoteYes: id` — 새친구반, W1·W2·W3 출석, 나머지 결석
    - `promoteNo: id` — 새친구반, W2·W6·W7 출석, 나머지 결석
    - `specialReason: { 학생ID, 날짜, 반 }` — 사유가 `<b>병원</b> & "검사"`인 결석 기록 하나
    - `emptyClass: 반` — Wn에 기록이 하나도 없는 반
    - `partialClass: 반` — Wn에 2명만 기록이 없는 반
  - `excluded = [{ 날짜: W6, 사유: '테스트 수련회' }]`

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
// tests/testdata.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const R = load(['src/Rules.gs', 'src/TestData.gs']);
const d = plain(R.buildTestData('2026-10-18', 8, 20261024));
const W = ['2026-08-30', '2026-09-06', '2026-09-13', '2026-09-20', '2026-09-27', '2026-10-04', '2026-10-11', '2026-10-18'];
const recs = id => d.attendance.filter(a => a.학생ID === id);
const statusOn = (id, date) => { const a = d.attendance.find(x => x.학생ID === id && x.날짜 === date); return a ? a.상태 : ''; };
const byId = id => d.students.find(s => s.학생ID === id);

test('명단 구성은 예시 명단과 같다', () => {
  assert.deepEqual(d.settings, { 학년도: '2026', 시작주일: '2026-08-30' });
  assert.equal(d.classes.length, 27);
  assert.equal(d.students.filter(s => s.구분 === '행정교사').length, 10);
  const n = d.students.filter(s => s.구분 === '학생').length;
  assert.ok(n >= 170 && n <= 190, n);
  assert.deepEqual(d.excluded, [{ 날짜: W[5], 사유: '테스트 수련회' }]);
});
test('동명이인', () => {
  const [a, b] = d.cases.sameNameOtherClass.map(byId);
  assert.equal(a.이름, b.이름); assert.notEqual(a.반, b.반);
  const [c, e] = d.cases.sameNameSameClass.map(byId);
  assert.equal(c.이름, e.이름); assert.equal(c.반, e.반); assert.notEqual(c.학년, e.학년);
});
test('반 이동과 장기결석이 이력과 기록에 반영된다', () => {
  const moved = byId(d.cases.moved);
  assert.equal(moved.반, '1학년 3반');
  assert.ok(d.history.some(h => h.학생ID === moved.학생ID && h.종류 === '반이동' && h.이전 === '1학년 2반' && h.적용주일 === W[3]));
  assert.equal(recs(moved.학생ID).find(a => a.날짜 === W[2]).반, '1학년 2반');
  assert.equal(recs(moved.학생ID).find(a => a.날짜 === W[3]).반, '1학년 3반');
  assert.equal(byId(d.cases.longAbsent).상태, '장기결석');
  assert.ok(d.history.some(h => h.학생ID === d.cases.longAbsent && h.종류 === '상태변경' && h.적용주일 === W[2]));
  assert.ok(recs(d.cases.longAbsent).filter(a => a.날짜 >= W[2]).every(a => a.상태 === '결석'));
});
test('연속 결석과 새친구 등반 상황', () => {
  assert.deepEqual(W.map(w => statusOn(d.cases.streak, w)), ['출석', '출석', '출석', '결석', '', '결석', '결석', '결석']);
  assert.deepEqual(W.map(w => statusOn(d.cases.promoteYes, w)), ['출석', '출석', '출석', '결석', '결석', '결석', '결석', '결석']);
  assert.deepEqual(W.map(w => statusOn(d.cases.promoteNo, w)), ['결석', '출석', '결석', '결석', '결석', '출석', '출석', '결석']);
  const sr = d.cases.specialReason;
  assert.equal(d.attendance.find(a => a.학생ID === sr.학생ID && a.날짜 === sr.날짜).사유, '<b>병원</b> & "검사"');
});
test('미입력이 남은 반', () => {
  assert.equal(d.attendance.filter(a => a.반 === d.cases.emptyClass && a.날짜 === W[7]).length, 0);
  const members = R.rosterAt({ students: d.students, history: d.history, attendance: [] }, d.cases.partialClass, W[7]);
  const recorded = d.attendance.filter(a => a.반 === d.cases.partialClass && a.날짜 === W[7]).length;
  assert.equal(members.length - recorded, 2);
});
test('기록은 한 사람·한 주일에 한 줄이고, 반은 그날 소속이다', () => {
  const keys = d.attendance.map(a => a.날짜 + a.학생ID);
  assert.equal(new Set(keys).size, keys.length);
  for (const a of d.attendance) {
    const m = R.membershipAt(byId(a.학생ID), d.history.filter(h => h.학생ID === a.학생ID), a.날짜);
    assert.equal(m && m.반, a.반, a.학생ID + ' ' + a.날짜);
  }
});
test('같은 시드면 같은 결과', () => {
  assert.deepEqual(plain(R.buildTestData('2026-10-18', 8, 20261024)), d);
  assert.throws(() => R.buildTestData('2026-10-18', 7, 1), /8주 이상/);
});
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/testdata.test.js`
Expected: FAIL (`R.buildTestData is not a function`)

- [ ] **Step 3: `src/TestData.gs`에 `buildTestData` 구현**

장기결석 학생은 W1~W2에도 기록을 넣어 2단계 출석률 확인에 쓸 수 있게 한다. `streak`·`promoteYes`·`promoteNo`·`longAbsent` 학생은 85% 무작위 대상에서 뺀다. 그 밖의 학생과 행정교사는 모든 주에 기록이 있다 (`emptyClass`·`partialClass`의 Wn만 예외). `emptyClass`·`partialClass`는 `streak`·`moved`·`longAbsent` 학생이 없는 학년별 반으로 고른다.

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/TestData.gs tests/testdata.test.js
git commit -m "feat: 고정 시드 가짜 데이터"
```

---

### Task 6: 저장소 계층, 설정, 명단 가져오기와 테스트 데이터 넣기

**Files:**
- Create: `src/Data.gs`, `dev/fake-data.js`, `src/Setup.gs`
- Modify: `src/Rules.gs` (시트 구조 상수 추가)
- Test: `tests/data-setup.test.js`

**Interfaces:**
- Consumes: `normalizeCell`, `buildRoster`, `validateRosterHeader`, `sundaysBetween`, `defaultSunday`, `buildTestData`, `ROSTER_HEADERS`
- Produces (`src/Rules.gs`):
  - `var TABLES = { 학생: ['학생ID','구분','이름','학년','반','상태','등록일'], 반: ['반','학년','반이름','담당교사','구분','순서'], 출석: ['날짜','학생ID','이름','반','구분','상태','사유','저장시각'], 변경이력: ['처리일시','학생ID','이름','종류','이전','이후','적용주일'], 집계제외주: ['날짜','사유'], 설정: ['항목','값'], 명단붙여넣기: ROSTER_HEADERS }`
- Produces (`src/Data.gs`) — 다른 파일은 아래 함수만 쓴다:
  - `var DB_BACKEND = null` — 비어 있으면 처음 쓸 때 `createSheetBackend_()`로 채운다. 테스트·미리보기는 가짜 저장소를 넣는다.
  - `readTable(name) -> Array<Record<string,string> & { _row: number }>` — 첫 줄의 열 이름으로 객체를 만들고, 값은 `normalizeCell`을 거친다. 모든 칸이 빈 줄은 건너뛴다. `_row`는 시트 줄 번호.
  - `readHeader(name) -> string[]`
  - `appendRows(name, records)`, `updateRows(name, records)` (각 record에 `_row`), `deleteRows(name, rowNumbers: number[])`, `replaceRows(name, records)` (열 이름 줄만 남기고 비운 뒤 씀)
  - `withLock(fn) -> fn의 결과`, `todayKey() -> 'yyyy-MM-dd'`, `nowStamp() -> 'yyyy-MM-dd HH:mm'`
  - `readSettings() -> { 학년도: string, 시작주일: string, 연속결석기준: number, 등반기준: number }` — 값이 없으면 `''`, 기준은 `3`
  - `writeSettings(values: object)` — 주어진 항목만 바꾸거나 추가. 순서는 학년도, 시작주일, 연속결석기준, 등반기준, 그 밖의 항목
  - `createSheetBackend_()` — SpreadsheetApp 구현:
    - 탭이 없으면 `'{탭}' 탭이 없어요. 시트 메뉴에서 "출석부 → 시트 처음 만들기"를 눌러 주세요.`를 던진다
    - 쓰기는 그 탭 첫 줄의 열 순서에 맞추고 값은 모두 글자로 쓴다. `deleteRows`는 큰 줄 번호부터 지운다
    - 잠금: `LockService.getScriptLock().tryLock(20000)`, 실패하면 `다른 선생님이 저장 중이에요. 잠시 후 다시 눌러 주세요.`
    - 날짜·시각: `Utilities.formatDate(new Date(), 'Asia/Seoul', …)`
  - 저장소 객체(backend)의 메서드: `readTable`, `readHeader`, `appendRows`, `updateRows`, `deleteRows`, `replaceRows`, `withLock`, `todayKey`, `nowStamp` (위 공개 함수와 같은 이름·인자)
- Produces (`dev/fake-data.js`) — 브라우저와 Node 양쪽에서 쓰는 일반 스크립트 (require·export 없음):
  - `createFakeBackend(tables: Record<string, object[]>, opts: { today, now, lockBusy? }) -> backend` — 위 메서드를 모두 가진다. `TABLES`의 모든 탭을 만들고 주어진 줄을 원래 값 그대로(Date도) 넣는다. `readTable`은 `normalizeCell`을 거친 사본을 돌려준다. `_row`는 순번 + 2이고, 지우면 아래 줄이 당겨진다 (시트와 같음). `readHeader`는 `TABLES`의 열 이름을 돌려준다.
  - `backend.tables: Record<탭, object[]>` — 탭마다 원래 값 줄의 배열 (열 이름 줄 없음). 테스트가 직접 넣거나 들여다볼 수 있다.
  - `backend.lockBusy: boolean` (처음 값은 `opts.lockBusy`) — `true`면 `withLock`이 위 잠금 문구를 던진다.
- Produces (`src/Setup.gs`) — `importRoster`와 `loadTestData`는 선생님 저장과 겹치지 않게 `withLock` 안에서 한다:
  - `importRoster(rows: RosterRow[]) -> { errors: string[], students: number, classes: number }` — `buildRoster(rows, readSettings().시작주일, nowStamp())`. 오류가 있으면 아무것도 쓰지 않는다. 없으면 반·학생·변경이력을 새 값으로, 출석을 빈 값으로 `replaceRows`. 집계제외주는 그대로 둔다.
  - `loadTestData() -> { students: number, attendance: number }` — `buildTestData(defaultSunday(todayKey()), 8, 20261024)`를 `writeSettings`와 반·학생·변경이력·출석·집계제외주 `replaceRows`로 넣는다.
  - `setupSheets()` — 없는 탭만 만들고 열 이름을 쓴다. 첫 줄 굵게·고정, 탭 전체 서식 글자(`@`), 시트 시간대 `Asia/Seoul`. 설정이 비어 있으면 학년도 = 올해, 시작주일 = 올해 첫 일요일. `Session.getScriptTimeZone()`이 `Asia/Seoul`이 아니면 "Apps Script 프로젝트 설정에서 시간대를 서울로 바꿔 주세요"를 알린다. 이미 있는 데이터는 건드리지 않는다.
  - 시트 메뉴 동작 (`SpreadsheetApp.getUi()` 대화상자):
    - `menuSetup()` → `setupSheets()` 후 `시트 준비가 끝났어요.`
    - `menuImportRoster()` → `validateRosterHeader(readHeader('명단붙여넣기'))` 오류를 먼저 확인한다. 이어서 `학생·반·출석·변경이력 탭을 비우고 새 명단을 넣어요. 출석 기록 {N}줄도 지워져요. 계속할까요?` [예/아니요]를 묻고 `importRoster(readTable('명단붙여넣기'))`를 실행한다. 성공하면 `명단을 넣었어요: 학생 {N}명, 반 {M}개`를 띄운다. 실패하면 앞 10개 오류를 줄바꿈으로 보여 준다 (그 이상은 `외 {K}개`).
    - `menuLoadTestData()` → `테스트 데이터로 모든 탭을 덮어써요. 진짜 명단이 있다면 지워져요. 계속할까요?` [예/아니요] 다음 `loadTestData()`, `테스트 데이터를 넣었어요: {N}명, 출석 {M}줄`

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
// tests/data-setup.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');

function fresh(tables, opts) {
  const ctx = load(['src/Rules.gs', 'src/TestData.gs', 'src/Data.gs', 'src/Setup.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend(tables || {}, Object.assign({ today: '2026-10-24', now: '2026-10-24 15:00' }, opts));
  return ctx;
}

test('가짜 저장소: 쓰기, 고치기, 지우면 줄 번호가 당겨진다', () => {
  const ctx = fresh();
  ctx.appendRows('집계제외주', [{ 날짜: '2026-08-02', 사유: 'a' }, { 날짜: '2026-08-09', 사유: 'b' }, { 날짜: '2026-08-16', 사유: 'c' }]);
  ctx.updateRows('집계제외주', [{ _row: 3, 날짜: '2026-08-09', 사유: 'B' }]);
  ctx.deleteRows('집계제외주', [2]);
  assert.deepEqual(plain(ctx.readTable('집계제외주')), [{ _row: 2, 날짜: '2026-08-09', 사유: 'B' }, { _row: 3, 날짜: '2026-08-16', 사유: 'c' }]);
});
test('날짜 형식 셀도 글자 날짜로 읽는다', () => {
  const ctx = fresh({ 집계제외주: [{ 날짜: new Date(2026, 7, 2), 사유: '여름수련회' }] });
  assert.equal(ctx.readTable('집계제외주')[0].날짜, '2026-08-02');
});
test('설정: 기본값과 쓰기', () => {
  const ctx = fresh();
  assert.deepEqual(plain(ctx.readSettings()), { 학년도: '', 시작주일: '', 연속결석기준: 3, 등반기준: 3 });
  ctx.writeSettings({ 학년도: '2026', 시작주일: '2026-01-04' });
  ctx.writeSettings({ 등반기준: 4 });
  assert.deepEqual(plain(ctx.readSettings()), { 학년도: '2026', 시작주일: '2026-01-04', 연속결석기준: 3, 등반기준: 4 });
  assert.deepEqual(plain(ctx.readTable('설정')).map(r => r.항목), ['학년도', '시작주일', '등반기준']);
});
test('importRoster: 반·학생·이력을 채우고 출석을 비운다', () => {
  const ctx = fresh({ 설정: [{ 항목: '시작주일', 값: '2026-01-04' }], 출석: [{ 날짜: '2026-01-04', 학생ID: 'S0001', 상태: '출석' }], 집계제외주: [{ 날짜: '2026-08-02', 사유: '여름수련회' }] });
  const r = plain(ctx.importRoster([
    { 구분: '학생', 이름: '강현성', 학년: '1학년', 반: '1반', 담당교사: '김형석', _row: 2 },
    { 구분: '행정교사', 이름: '정재현', 학년: '', 반: '행정팀', 담당교사: '정재현', _row: 3 },
  ]));
  assert.deepEqual(r, { errors: [], students: 2, classes: 2 });
  assert.deepEqual(plain(ctx.readTable('학생')).map(s => s.학생ID), ['S0001', 'T0001']);
  assert.equal(ctx.readTable('변경이력').length, 2);
  assert.equal(ctx.readTable('변경이력')[0].처리일시, '2026-10-24 15:00');
  assert.equal(ctx.readTable('출석').length, 0);
  assert.equal(ctx.readTable('집계제외주').length, 1);
});
test('importRoster: 오류가 있으면 아무것도 바꾸지 않는다', () => {
  const ctx = fresh({ 학생: [{ 학생ID: 'S0001', 이름: '기존' }] });
  const r = plain(ctx.importRoster([{ 구분: '학생', 이름: '', 학년: '1학년', 반: '1반', 담당교사: '김형석', _row: 2 }]));
  assert.deepEqual(r.errors, ['2번째 줄: 이름이 비어 있어요']);
  assert.equal(ctx.readTable('학생')[0].이름, '기존');
});
test('loadTestData: 오늘 기준 8주 가짜 데이터를 넣는다', () => {
  const ctx = fresh();
  const r = plain(ctx.loadTestData());
  const d = plain(ctx.buildTestData('2026-10-18', 8, 20261024));
  assert.deepEqual(r, { students: d.students.length, attendance: d.attendance.length });
  assert.equal(ctx.readSettings().시작주일, '2026-08-30');
  assert.equal(ctx.readTable('집계제외주')[0].날짜, '2026-10-04');
});
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/data-setup.test.js`
Expected: FAIL (`ctx.createFakeBackend is not a function`)

- [ ] **Step 3: `src/Rules.gs`에 `TABLES` 추가, `src/Data.gs`·`dev/fake-data.js`·`src/Setup.gs` 구현**

`Data.gs`의 공개 함수는 모두 `DB_BACKEND`(없으면 `createSheetBackend_()`)에 넘긴다. `readSettings`·`writeSettings`만 `readTable`·`replaceRows` 위에 직접 짠다.

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/Rules.gs src/Data.gs src/Setup.gs dev/fake-data.js tests/data-setup.test.js
git commit -m "feat: 저장소 계층, 설정, 명단 가져오기, 테스트 데이터 넣기"
```

---

### Task 7: 화면이 부르는 서버 함수

**Files:**
- Create: `src/Api.gs`
- Test: `tests/api.test.js`

**Interfaces:**
- Consumes: `readTable`, `appendRows`, `updateRows`, `deleteRows`, `withLock`, `todayKey`, `nowStamp`, `readSettings` (Task 6); `rosterAt`, `addDisplayNames`, `planSave`, `validateSunday`, `defaultSunday`, `sundaysBetween` (Task 1–4)
- Produces (`src/Api.gs`):
  - `getAppInfo() -> { 학년도, 시작주일, defaultSunday, sundays: string[], classes: ClassInfo[], excluded: [{ 날짜, 사유 }] }`
    - `ClassInfo = { 반, 학년, 반이름, 담당교사, 구분 }`, `순서`를 숫자로 비교해 정렬
    - `defaultSunday = defaultSunday(todayKey())`, `sundays = sundaysBetween(시작주일, defaultSunday)` (시작주일이 비었거나 미래면 `[]`)
  - `getClassSheet(classKey, dateKey) -> { 반, 담당교사, 날짜, excluded: string | null, members: Array<Member & { 표시이름 }> }`
    - 반이 없으면 `없는 반이에요. 반을 다시 골라 주세요.`를 던진다. 날짜는 `validateSunday`의 문구를 그대로 던진다.
    - `excluded`는 그 주가 집계 제외 주면 사유, 아니면 `null`
  - `saveClassSheet(classKey, dateKey, entries: Entry[]) -> { saved: number, savedAt: string }`
    - `withLock` 안에서 표를 새로 읽은 뒤 검사·계획·쓰기를 한다. 쓰는 순서는 `updateRows` → `appendRows` → `deleteRows`
    - 검사 실패는 `planSave`·`validateSunday`의 오류 문구를 줄바꿈(`\n`)으로 이어 던진다. 이때는 아무것도 쓰지 않는다.
  - 세 함수 모두 돌려주는 값은 JSON으로 그대로 오갈 수 있는 값만 담는다.

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
// tests/api.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const d = plain(load(['src/Rules.gs', 'src/TestData.gs']).buildTestData('2026-10-18', 8, 20261024));
const W8 = '2026-10-18';

function fresh() {
  const ctx = load(['src/Rules.gs', 'src/TestData.gs', 'src/Data.gs', 'src/Setup.gs', 'src/Api.gs', 'dev/fake-data.js']);
  ctx.DB_BACKEND = ctx.createFakeBackend({}, { today: '2026-10-24', now: '2026-10-24 15:00' });
  ctx.loadTestData();
  return ctx;
}
const rowsOf = (ctx, 반, 날짜) => ctx.readTable('출석').filter(a => a.반 === 반 && a.날짜 === 날짜);

test('getAppInfo', () => {
  const p = plain(fresh().getAppInfo());
  assert.equal(p.defaultSunday, W8);
  assert.deepEqual([p.sundays[0], p.sundays[7], p.sundays.length], ['2026-08-30', W8, 8]);
  assert.equal(p.classes.length, 27);
  assert.deepEqual(p.classes[0], { 반: '1학년 1반', 학년: '1학년', 반이름: '1반', 담당교사: d.classes[0].담당교사, 구분: '학생' });
  assert.deepEqual(p.excluded, [{ 날짜: '2026-10-04', 사유: '테스트 수련회' }]);
});
test('getClassSheet: 그날 명단, 집계 제외, 장기결석 표시', () => {
  const ctx = fresh();
  assert.ok(plain(ctx.getClassSheet('1학년 2반', '2026-09-13')).members.some(m => m.학생ID === d.cases.moved));
  assert.ok(plain(ctx.getClassSheet('1학년 3반', '2026-09-20')).members.some(m => m.학생ID === d.cases.moved));
  assert.equal(ctx.getClassSheet('1학년 1반', '2026-10-04').excluded, '테스트 수련회');
  assert.equal(ctx.getClassSheet('1학년 1반', W8).excluded, null);
  const la = d.students.find(s => s.학생ID === d.cases.longAbsent);
  const ms = plain(ctx.getClassSheet(la.반, W8)).members;
  assert.equal(ms[ms.length - 1].학생ID, la.학생ID);
  assert.equal(ms[ms.length - 1].장기결석, true);
  assert.ok(ms.every(m => typeof m.표시이름 === 'string'));
});
test('getClassSheet: 없는 반과 잘못된 날짜', () => {
  const ctx = fresh();
  assert.throws(() => ctx.getClassSheet('9학년 9반', W8), /없는 반이에요/);
  assert.throws(() => ctx.getClassSheet('1학년 1반', '2026-10-24'), /주일 날짜가 아니에요/);
});
test('saveClassSheet: 저장하고 다시 열면 보인다', () => {
  const ctx = fresh();
  const C = d.cases.emptyClass;
  const ms = plain(ctx.getClassSheet(C, W8)).members;
  const entries = ms.map((m, i) => ({ 학생ID: m.학생ID, 상태: i === 0 ? '결석' : '출석', 사유: i === 0 ? '감기' : '' }));
  assert.deepEqual(plain(ctx.saveClassSheet(C, W8, entries)), { saved: ms.length, savedAt: '2026-10-24 15:00' });
  const again = plain(ctx.getClassSheet(C, W8)).members;
  assert.deepEqual([again[0].상태, again[0].사유, again[1].상태], ['결석', '감기', '출석']);
  assert.equal(rowsOf(ctx, C, W8).length, ms.length);
});
test('saveClassSheet: 두 번 저장해도 줄이 늘지 않는다', () => {
  const ctx = fresh();
  const C = d.cases.emptyClass;
  const entries = plain(ctx.getClassSheet(C, W8)).members.map(m => ({ 학생ID: m.학생ID, 상태: '출석', 사유: '' }));
  ctx.saveClassSheet(C, W8, entries);
  ctx.saveClassSheet(C, W8, entries);
  assert.equal(rowsOf(ctx, C, W8).length, entries.length);
  entries[0].상태 = '';
  ctx.saveClassSheet(C, W8, entries);
  assert.equal(rowsOf(ctx, C, W8).length, entries.length - 1);
});
test('saveClassSheet: 잘못된 값과 잠금 대기 초과', () => {
  const ctx = fresh();
  const before = ctx.readTable('출석').length;
  assert.throws(() => ctx.saveClassSheet('1학년 1반', W8, [{ 학생ID: 'S9999', 상태: '출석', 사유: '' }]), /명단에 없는 학생이 있어요 \(S9999\)/);
  assert.equal(ctx.readTable('출석').length, before);
  ctx.DB_BACKEND.lockBusy = true;
  assert.throws(() => ctx.saveClassSheet('1학년 1반', W8, []), { message: '다른 선생님이 저장 중이에요. 잠시 후 다시 눌러 주세요.' });
});
test('날짜 형식 셀로 적힌 집계 제외 주도 알아본다', () => {
  const ctx = fresh();
  ctx.DB_BACKEND.tables['집계제외주'].push({ 날짜: new Date(2026, 9, 11), 사유: '추석' });
  assert.equal(ctx.getClassSheet('1학년 1반', '2026-10-11').excluded, '추석');
});
```

`backend.tables[탭]`과 `backend.lockBusy`는 Task 6 Interfaces에 정의되어 있다.

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/api.test.js`
Expected: FAIL (`ctx.getAppInfo is not a function`)

- [ ] **Step 3: `src/Api.gs`에 Interfaces의 함수 3개 구현**

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: 커밋**

```bash
git add src/Api.gs tests/api.test.js
git commit -m "feat: 출석 화면용 서버 함수"
```

---

### Task 8: 웹앱 진입점, 공통 화면, 미리보기

**Files:**
- Create: `src/Code.gs`, `src/Index.html`, `src/Styles.html`, `src/App.html`, `src/Attendance.html` (빈 틀), `dev/build-preview.js`, `dev/mock-run.js`, `dev/serve.js`, `.claude/launch.json`, `.gitignore` (`dev/out/`, `node_modules/`)
- Test: `tests/app.test.js`

**Interfaces:**
- Consumes: Task 6의 메뉴 함수, Task 7의 서버 함수, `createFakeBackend`, `buildTestData`, `toDateKey`, `defaultSunday`
- Produces (`src/Code.gs`):
  - `doGet(e) -> HtmlOutput` — `page`는 `attendance`·`dashboard`·`admin` 중 하나 (그 밖에는 `attendance`). 템플릿 `Index`에 `page`와 `baseUrl = ScriptApp.getService().getUrl()`를 넣는다. 출력에는 `.setTitle('중등부 출석부')`와 `.addMetaTag('viewport', 'width=device-width, initial-scale=1')`를 붙인다. HtmlService는 HTML 안의 viewport 메타 태그를 무시하므로 `addMetaTag`가 꼭 필요하다.
  - `include(name) -> string` — `HtmlService.createHtmlOutputFromFile(name).getContent()`
  - `onOpen()` — 시트 메뉴 `출석부`: `시트 처음 만들기`(menuSetup), `명단 가져오기`(menuImportRoster), `테스트 데이터 만들기`(menuLoadTestData)
- Produces (`src/Index.html`): `<base target="_top">`, `<?!= include('Styles') ?>`, `<main id="app"></main>`, 안내용 빈 요소들, `<script>var PAGE = "<?= page ?>"; var BASE_URL = "<?= baseUrl ?>";</script>`, `<?!= include('App') ?>`, `<?!= include('Attendance') ?>`, `<script>startApp();</script>`
- Produces (`src/App.html`) — 최상위에서는 함수만 정의하고 DOM은 건드리지 않는다:
  - `esc(text) -> string` — `& < > " '`를 `&amp; &lt; &gt; &quot; &#39;`로
  - `formatShortDate(key) -> '10월 25일'`, `formatSundayLabel(key) -> '10월 25일 (주일)'`
  - `cleanErrorMessage(message) -> string` — 앞에 붙은 `Error: `·`Exception: `을 지운다
  - `pageUrl(page) -> string` — `attendance`면 `BASE_URL`, 아니면 `BASE_URL + '?page=' + page`
  - `callServer(name, ...args) -> Promise` — `google.script.run.withSuccessHandler().withFailureHandler()[name](...args)`. 실패하면 `cleanErrorMessage`를 거친 `Error`로 거부한다. 30초 안에 응답이 없으면 `인터넷 연결을 확인해 주세요`로 거부한다.
  - `showSaved(message)` — 화면 가운데 큰 초록 체크와 문구를 2초 동안 띄운다
  - `showError(message, onRetry?)` — 화면 아래쪽에 빨간 안내를 띄운다. `onRetry`가 있으면 `다시 저장` 버튼을 붙인다. 같은 안내가 다시 오면 새것으로 바꾼다.
  - `hideError()`
  - `confirmDialog(message, okLabel, cancelLabel) -> Promise<boolean>` — `window.confirm` 대신 쓰는 화면 안 대화상자
  - `store.get(key) -> string | null`, `store.set(key, value)` — localStorage를 try/catch로 감싼다. 실패하면 `null`을 돌려주거나 조용히 넘어간다
  - `startApp()` — `PAGE === 'attendance'`면 `AttendanceView.start()`. 아니면 `준비 중이에요`와 출석 입력으로 가는 링크를 보여 준다.
- Produces (`src/Styles.html`): CSS 변수로 색을 정한다. 기본 글자 18px, 버튼 최소 높이 48px, 아래 고정 저장 막대, 완료 표시·안내·대화상자 모양
- Produces (미리보기):
  - `dev/build-preview.js` — `node dev/build-preview.js`를 실행하면 `dev/out/index.html`을 만든다. `src/Index.html`의 `<?!= include('X') ?>`를 `src/X.html` 내용으로, `<?= page ?>`를 `attendance`로, `<?= baseUrl ?>`를 `index.html`로 바꾼다. `PAGE` 줄 바로 뒤에 `<script>` 하나를 넣는데, 안에는 `src/Rules.gs`, `src/TestData.gs`, `src/Data.gs`, `src/Setup.gs`, `src/Api.gs`, `dev/fake-data.js`, `dev/mock-run.js`의 내용을 차례로 담는다. `module.exports = { buildPreview }`도 둔다.
  - `dev/mock-run.js` — `PAGE`를 주소의 `?page=`로 바꾼다. `DB_BACKEND = createFakeBackend({}, { today: toDateKey(new Date()), now: … })` 다음 `loadTestData()`를 실행한다. `google.script.run`을 흉내 내는데, 0.4초 뒤 같은 이름의 전역 함수를 부르고 결과는 JSON으로 한 번 오가게 한다. 주소에 `?fail=함수이름`이 있으면 그 함수가 `인터넷 연결을 확인해 주세요`로 실패하고, `?busy=1`이면 잠금 대기 초과를 흉내 낸다.
  - `dev/serve.js` — 의존성 없는 정적 서버, 포트 5173. `index.html`을 요청할 때마다 `buildPreview()`로 새로 만든다.
  - `.claude/launch.json` — `{ "version": "0.0.1", "configurations": [{ "name": "preview", "runtimeExecutable": "node", "runtimeArgs": ["dev/serve.js"], "port": 5173 }] }`

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
// tests/app.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const { load } = require('./helpers/load');
const A = load(['src/App.html']);

test('esc는 HTML 특수문자를 글자로 바꾼다', () => {
  assert.equal(A.esc('<b>병원</b> & "검사" \'x\''), '&lt;b&gt;병원&lt;/b&gt; &amp; &quot;검사&quot; &#39;x&#39;');
  assert.equal(A.esc(''), '');
});
test('날짜 글자', () => {
  assert.equal(A.formatShortDate('2026-10-25'), '10월 25일');
  assert.equal(A.formatSundayLabel('2026-01-04'), '1월 4일 (주일)');
});
test('cleanErrorMessage', () => {
  assert.equal(A.cleanErrorMessage('Error: 없는 반이에요. 반을 다시 골라 주세요.'), '없는 반이에요. 반을 다시 골라 주세요.');
  assert.equal(A.cleanErrorMessage('Exception: 주일 날짜가 아니에요'), '주일 날짜가 아니에요');
  assert.equal(A.cleanErrorMessage('주일 날짜가 아니에요'), '주일 날짜가 아니에요');
});
test('pageUrl', () => {
  A.BASE_URL = 'https://script.google.com/macros/s/X/exec';
  assert.equal(A.pageUrl('attendance'), 'https://script.google.com/macros/s/X/exec');
  assert.equal(A.pageUrl('dashboard'), 'https://script.google.com/macros/s/X/exec?page=dashboard');
});
test('미리보기 파일에는 템플릿 조각이 남지 않는다', () => {
  require('../dev/build-preview.js').buildPreview();
  const html = fs.readFileSync('dev/out/index.html', 'utf8');
  assert.ok(!html.includes('<?'));
  assert.ok(html.includes('function createFakeBackend'));
  assert.ok(html.includes('function startApp'));
});
```

이 단계에서 `src/Attendance.html`은 `var AttendanceView = { start: function () {} };`만 담은 빈 틀로 만들어 둔다 (Task 9에서 채운다).

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/app.test.js`
Expected: FAIL (`src/App.html` 없음)

- [ ] **Step 3: Interfaces의 파일들 구현**

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: 미리보기로 화면 확인**

`.claude/launch.json`의 `preview`로 미리보기 서버를 켜고, 브라우저 창을 휴대폰 크기(375×812)로 맞춘다. 그리고 다음을 확인한다.
- `http://localhost:5173/index.html?page=dashboard`에 `준비 중이에요`와 출석 입력 링크가 보인다
- 콘솔에 오류가 없다

- [ ] **Step 6: 커밋**

```bash
git add src/Code.gs src/Index.html src/Styles.html src/App.html src/Attendance.html dev/build-preview.js dev/mock-run.js dev/serve.js .claude/launch.json .gitignore tests/app.test.js
git commit -m "feat: 웹앱 진입점, 공통 화면, 미리보기"
```

---

### Task 9: 출석 입력 화면

**Files:**
- Modify: `src/Attendance.html`
- Test: `tests/attendance-ui.test.js`

**Interfaces:**
- Consumes: `getAppInfo`, `getClassSheet`, `saveClassSheet` (Task 7, `callServer`로 부름); `esc`, `formatShortDate`, `formatSundayLabel`, `showSaved`, `showError`, `hideError`, `confirmDialog`, `store`, `pageUrl` (Task 8)
- Produces (`src/Attendance.html`) — 화면 상태를 다루는 순수 함수 (모두 새 배열·객체를 돌려주고 입력은 바꾸지 않는다):
  - `groupClasses(classes: ClassInfo[]) -> Array<{ title, items }>` — `1학년`, `2학년`, `3학년`, `그 외`(학년 `''`) 순서. 빈 묶음은 뺀다. 묶음 안은 받은 순서 그대로.
  - `pickStartClass(saved: string | null, classes) -> string | null` — 저장된 반이 지금 목록에 있을 때만 그 반
  - `toggleStatus(member, status) -> member` — 같은 상태를 다시 누르면 `상태: ''`, `사유: ''`. `출석`으로 바꾸면 `사유: ''`
  - `markAllPresent(members) -> members` — `상태 === ''`이고 장기결석이 아닌 사람만 `출석`
  - `countStatuses(members) -> { 출석, 결석, 미입력 }`
  - `pendingCount(members) -> number` — 미입력 중 장기결석이 아닌 사람 수
  - `isDirty(members, snapshot) -> boolean` — 학생ID별로 상태 또는 앞뒤 공백을 지운 사유가 다르면 `true`
  - `toEntries(members) -> Entry[]`
  - `savedMessage(classKey, dateKey, saved) -> '저장됐어요 · 1학년 1반 · 10월 25일 · 6명'`
  - `pendingMessage(n) -> '{n}명이 아직 미입력이에요. 이대로 저장할까요?'`
  - `excludedMessage(reason) -> '이 주는 집계 제외 주예요 ({reason}). 입력은 할 수 있어요.'`
  - `var AttendanceView = { start: function () {…} }` — 화면 흐름 (설계 문서 6.2)
    - 시작: `불러오는 중…` → `getAppInfo`. 반이 없으면 `아직 명단이 없어요. 관리자에게 알려 주세요.`, 주일이 없으면 `아직 출석을 받을 주일이 없어요.`
    - `pickStartClass(store.get('attendance.lastClass'), classes)`가 있으면 그 반의 `defaultSunday` 출석 화면, 없으면 반 선택 화면
    - 반 선택: 제목 `중등부 출석부`, `내 반을 눌러 주세요`, `groupClasses` 묶음마다 `[반이름 담당교사]` 버튼. 누르면 `store.set('attendance.lastClass', 반)`
    - 출석 화면: `{반} · {담당교사}`와 `[반 바꾸기]`. 날짜 줄은 `◀`, 가운데 `<select>`, `▶`이다. `<select>`는 `sundays`를 최근 것부터 담고 `formatSundayLabel`로 보인다. 양 끝에서는 화살표를 잠근다. 그 아래 `출석 {n} · 결석 {n} · 미입력 {n}`, 집계 제외 안내, `[모두 출석으로]`, 학생 줄(`표시이름`, 장기결석이면 `(장기결석)`, `[출석]` `[결석]`, 결석이면 `maxlength="100"`인 `사유(선택)` 칸), 아래 고정 `[저장하기]`, `[대시보드 보기]`(`pageUrl('dashboard')`) 순서로 놓는다. 명단이 비면 `이 날짜에 이 반 명단이 없어요.`
    - 버튼을 누르면 목록을 다시 그린다. 사유 칸은 `input` 이벤트로 상태만 바꾸고 다시 그리지 않는다 (입력 중 커서가 튀지 않게).
    - 저장: `pendingCount > 0`이면 `confirmDialog(pendingMessage(n), '저장', '돌아가기')`로 묻는다. 그다음 버튼을 `저장 중…`으로 잠그고 `saveClassSheet`를 부른다. 성공하면 `showSaved(savedMessage(...))`를 띄우고 snapshot을 지금 상태로 바꾼다. 실패하면 입력은 그대로 두고 `showError(message, 저장 다시 시도)`를 띄운다.
    - 날짜를 바꾸거나 `반 바꾸기`를 누를 때 `isDirty`이면 `confirmDialog('저장하지 않은 내용이 있어요. 저장하지 않고 옮길까요?', '옮기기', '돌아가기')`로 묻는다. `isDirty`인 동안에는 `beforeunload`로 창 닫기를 막는다.
    - 모든 이름·사유·반 이름은 `esc`를 거쳐 그린다.

- [ ] **Step 1: 실패하는 테스트 쓰기**

```js
// tests/attendance-ui.test.js
const test = require('node:test');
const assert = require('node:assert/strict');
const { load, plain } = require('./helpers/load');
const V = load(['src/App.html', 'src/Attendance.html']);

const cls = (반, 학년, 반이름) => ({ 반, 학년, 반이름, 담당교사: 't', 구분: '학생' });
const classes = [cls('1학년 1반', '1학년', '1반'), cls('2학년 1반', '2학년', '1반'), cls('성경고사반', '', '성경고사반'), cls('행정팀', '', '행정팀')];
const m = (id, 상태, 사유, 장기결석) => ({ 학생ID: id, 이름: id, 표시이름: id, 학년: '1학년', 구분: '학생', 장기결석: !!장기결석, 상태, 사유: 사유 || '' });

test('groupClasses', () => {
  assert.deepEqual(plain(V.groupClasses(classes)).map(g => [g.title, g.items.map(c => c.반)]),
    [['1학년', ['1학년 1반']], ['2학년', ['2학년 1반']], ['그 외', ['성경고사반', '행정팀']]]);
});
test('pickStartClass: 기억해 둔 반이 없어졌으면 반 선택으로', () => {
  assert.equal(V.pickStartClass('2학년 1반', classes), '2학년 1반');
  assert.equal(V.pickStartClass('1학년 9반', classes), null);
  assert.equal(V.pickStartClass(null, classes), null);
});
test('toggleStatus', () => {
  assert.deepEqual(plain(V.toggleStatus(m('S1', '결석', '감기'), '결석')).상태, '');
  assert.deepEqual(plain(V.toggleStatus(m('S1', '결석', '감기'), '출석')), m('S1', '출석', ''));
  assert.equal(V.toggleStatus(m('S1', '', ''), '결석').상태, '결석');
});
test('markAllPresent는 미입력만, 장기결석은 빼고 바꾼다', () => {
  const out = plain(V.markAllPresent([m('S1', ''), m('S2', '결석', '감기'), m('S3', '', '', true)]));
  assert.deepEqual(out.map(x => x.상태), ['출석', '결석', '']);
});
test('countStatuses와 pendingCount', () => {
  const list = [m('S1', '출석'), m('S2', '결석'), m('S3', ''), m('S4', '', '', true)];
  assert.deepEqual(plain(V.countStatuses(list)), { 출석: 1, 결석: 1, 미입력: 2 });
  assert.equal(V.pendingCount(list), 1);
});
test('isDirty와 toEntries', () => {
  const snap = [m('S1', '출석'), m('S2', '결석', '감기')];
  assert.equal(V.isDirty([m('S1', '출석'), m('S2', '결석', ' 감기 ')], snap), false);
  assert.equal(V.isDirty([m('S1', ''), m('S2', '결석', '감기')], snap), true);
  assert.deepEqual(plain(V.toEntries(snap)), [{ 학생ID: 'S1', 상태: '출석', 사유: '' }, { 학생ID: 'S2', 상태: '결석', 사유: '감기' }]);
});
test('정해진 문구', () => {
  assert.equal(V.savedMessage('1학년 1반', '2026-10-25', 6), '저장됐어요 · 1학년 1반 · 10월 25일 · 6명');
  assert.equal(V.pendingMessage(2), '2명이 아직 미입력이에요. 이대로 저장할까요?');
  assert.equal(V.excludedMessage('여름수련회'), '이 주는 집계 제외 주예요 (여름수련회). 입력은 할 수 있어요.');
});
```

- [ ] **Step 2: 실패 확인**

Run: `node --test tests/attendance-ui.test.js`
Expected: FAIL (`V.groupClasses is not a function`)

- [ ] **Step 3: `src/Attendance.html`에 Interfaces의 순수 함수와 `AttendanceView` 구현**

- [ ] **Step 4: 통과 확인**

Run: `npm test`
Expected: PASS

- [ ] **Step 5: 미리보기로 화면 흐름 확인 (375×812)**

미리보기 서버를 켜고 `http://localhost:5173/index.html`에서 차례로 확인한다. 하나라도 다르면 고친 뒤 다시 확인한다.
1. 처음 열면 반 선택 화면이 나오고 묶음은 1학년, 2학년, 3학년, 그 외 순서다. 버튼에는 담당교사 이름이 있다.
2. 반을 누르면 지난 주일 날짜로 출석 화면이 열린다. 새로고침하면 반 선택 없이 같은 반이 열린다.
3. `모두 출석으로` → 한 명 `결석` → 사유 입력. 입력하는 동안 커서가 튀지 않는다. 숫자 줄이 맞게 바뀐다.
4. 한 명을 미입력으로 두고 `저장하기` → 미입력 확인 → `저장` → 가운데 완료 표시가 2초 뜬다.
5. `◀`로 지난 주에 갔다가 돌아오면 저장한 내용이 그대로 보인다.
6. 아무것도 바꾸고 저장하지 않은 채 `◀` → `저장하지 않은 내용이 있어요…`가 뜬다. `돌아가기`를 누르면 입력이 남아 있다.
7. 집계 제외 주(W6)를 열면 안내가 뜬다. 장기결석 학생은 맨 아래 `(장기결석)`으로 보이고, `모두 출석으로`를 눌러도 바뀌지 않는다.
8. `cases.specialReason`의 반·날짜를 열면 사유 칸에 `<b>병원</b> & "검사"`가 글자 그대로 보인다 (Review Focus 1).
9. `?fail=saveClassSheet`로 열어 저장하면 빨간 안내와 `다시 저장`이 뜨고, 입력은 그대로다.
10. `?busy=1`로 열어 저장하면 `다른 선생님이 저장 중이에요. 잠시 후 다시 눌러 주세요.`가 뜬다.
11. 콘솔에서 `localStorage.setItem('attendance.lastClass', '1학년 99반')`을 실행하고 새로고침하면 반 선택 화면이 나온다 (Review Focus 3).
12. 화면이 옆으로 밀리지 않고, 글자는 18px 이상, 버튼 높이는 48px 이상이다.

- [ ] **Step 6: 커밋**

```bash
git add src/Attendance.html tests/attendance-ui.test.js
git commit -m "feat: 출석 입력 화면"
```

---

### Task 10: 배포 안내 문서와 실제 배포 확인

**Files:**
- Create: `manual/배포안내.md`
- Modify: `CLAUDE.md` (진행 상태)

**Interfaces:**
- Consumes: `src/`의 모든 파일, 시트 메뉴 `출석부` (Task 8)

- [ ] **Step 1: `manual/배포안내.md` 쓰기**

비개발자가 순서대로 따라 하게 번호를 붙이고, 누를 메뉴 이름을 화면에 보이는 한글 그대로 적는다. 담을 내용:
1. 구글 시트 새로 만들기 (이름: `중등부 출석부`) → `확장 프로그램 → Apps Script`
2. Apps Script `프로젝트 설정(톱니바퀴) → 시간대`를 `(GMT+09:00) 서울`로 바꾸기
3. 파일 만들기: `src/`의 `.gs` 파일은 `+ → 스크립트`, `.html` 파일은 `+ → HTML`로 만든다. 이름은 확장자를 빼고 똑같이 짓는다. 처음 있는 `Code.gs`는 내용을 지우고 붙여 넣는다. 파일 목록 표: Code, Data, Rules, Api, Setup, TestData, Index, Styles, App, Attendance. `src` 폴더 파일은 메모장으로 열어 `Ctrl+A`, `Ctrl+C`로 복사한다.
4. 저장(`Ctrl+S`) → 시트 탭을 새로고침하면 메뉴에 `출석부`가 생긴다
5. `출석부 → 시트 처음 만들기`. 권한 승인 화면에서 "확인되지 않은 앱"이 뜨면 `고급 → (프로젝트 이름)(으)로 이동 → 허용`을 누른다. 내 시트에 내 코드가 접근하는 것이라 괜찮다는 설명도 붙인다.
6. 처음에는 `출석부 → 테스트 데이터 만들기`로 연습. 진짜 명단은 `명단붙여넣기` 탭에 예시 엑셀과 같은 열로 붙여 넣고 `출석부 → 명단 가져오기`. 그 전에 `설정` 탭의 학년도와 시작주일을 확인한다.
7. 배포: `배포 → 새 배포 → 유형 선택(톱니바퀴) → 웹 앱`, 실행 사용자 `나`, 액세스 권한이 있는 사용자 `모든 사용자` → `배포` → 웹 앱 URL 복사
8. 휴대폰에서 URL을 열어 확인 → 교사 단톡방에 공유. 대시보드·관리 링크는 2·3단계에서 안내
9. **코드를 고친 뒤 다시 배포하는 법:** `배포 → 배포 관리 → 연필 → 버전: 새 버전 → 배포`. `새 배포`를 누르면 링크가 바뀌어 선생님들 링크가 끊긴다는 경고를 굵게 적는다.
10. 알아 둘 것: 위쪽에 "Google이 아닌 사용자가 만든 앱" 띠가 보이는 것은 정상이다. 카카오톡에서 열 때 화면이 이상하면 `다른 브라우저로 열기`. 엑셀로 내보내기는 `파일 → 다운로드 → Microsoft Excel`. 시트에서 직접 고쳐도 되는 것과 안 되는 것은 설계 문서 4.7을 요약해 넣는다.

- [ ] **Step 2: 전체 테스트 통과 확인**

Run: `npm test`
Expected: PASS (Task 1–9 테스트 모두)

- [ ] **Step 3: 사용자와 함께 실제 배포 확인**

사용자가 안내 문서대로 테스트용 시트에 배포한 뒤, 휴대폰으로 Task 9 Step 5의 1~7번을 해 본다. 저장 후 시트 `출석` 탭에서 다음을 같이 확인한다.
- 한 학생·한 주일이 한 줄인지
- 날짜가 `2026-10-18` 같은 글자인지
- 반이 그날 소속인지

문서에서 막힌 곳은 고친다.

- [ ] **Step 4: `CLAUDE.md` 진행 상태 갱신**

`현재 단계`를 "1단계 출석 입력 완료, 2단계 대시보드 계획 전"으로 바꾸고, 배포 안내 문서 경로를 적는다.

- [ ] **Step 5: 커밋**

```bash
git add manual/배포안내.md CLAUDE.md
git commit -m "docs: 1단계 배포 안내"
```
