# 우리 반 출석 기록 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 출석 체크 화면 명단 위에 접었다 펴는 "우리 반 출석 기록" 칸(학생마다 최근 8주 점 + 올해 출석률 + 장기결석 표시)을 만든다.

**Architecture:** 서버 `getClassHistory`가 기억해 둔 대시보드 데이터에서 그 주일 그 반 학생 줄만 골라 대시보드 모양으로 돌려준다. 화면은 칸을 펼칠 때만 부르고, 기존 `DashCalc`(dcRate)로 계산해 대시보드와 숫자를 맞춘다. 받은 것은 휴대폰에 저장해 다음엔 먼저 보인다.

**Tech Stack:** Apps Script V8(.gs), 화면 HTML/JS(ES2019, var·function), node:test.

**Spec:** [manual/superpowers/specs/2026-12-05-class-history-design.md](../specs/2026-12-05-class-history-design.md)

## Global Constraints
- 첫 화면 비밀번호(member) 이상이면 볼 수 있고, 서버는 **요청한 반의 그 주일 명단 학생만** 보낸다. 결석 사유는 넣지 않는다.
- 학생만(담임교사·행정교사 제외), 순서는 출석 명단과 같다.
- 8주 = 열린 주일까지 거꾸로, 집계 제외 주를 뺀 최근 8개 주일. 점: ● 출석(예외인정 포함) / ○ 결석 / · 기록 없음. 왼쪽이 오래된 주.
- 올해 출석률 = 학년도 시작~열린 주일, 출석 ÷ (출석+결석), 미입력·제외 주 뺌. 기록 없으면 "—".
- 처음엔 접힘. 접힘/펼침은 휴대폰에 기억(`attendance.historyOpen`). 펼칠 때만 서버를 부른다.
- 문구: 접힘 "우리 반 출석 기록 보기", 펼침 "우리 반 출석 기록 접기", 설명 "● 출석 ○ 결석 · 기록 없음 · 수련회처럼 빠진 주는 세지 않아요".
- LF 줄끝, 서버 함수 규칙(공개 함수만 `_` 없음), `docs/`는 `node dev/build-pwa.js`로만.

## Review Focus
- 반을 옮긴 학생: 그 주일 소속 반 명단에 있으면 나오고, 점은 그 사람의 모든 기록(옛 반 기록 포함)으로 찍힌다 → Task 1 테스트.
- 지난 주일을 연 경우: 8주와 출석률이 그 주일까지만 센다(그 뒤 기록은 안 셈) → Task 1·2 테스트.
- 새친구처럼 기록이 짧은 학생: 점이 있는 만큼만, 출석률 "—" 가능 → Task 2 테스트.
- 첫 화면 열쇠로 다른 반·없는 반 요청: 그 반 것만 / "없는 반이에요" → Task 1 테스트.
- 칸을 펼친 채 반·날짜를 바꾸면 새 반 기록을 다시 받는다(옛 반 것이 남지 않음) → Task 2 미리보기 확인.

---

### Task 1: 서버 `getClassHistory`

**Files:**
- Modify: `src/Api.gs` (getDashboardData 본문을 `dashboardDataCached_()`로 빼고, `getClassHistory` 추가)
- Modify: `src/Stats.gs` (순수 함수 `classHistoryOf`)
- Modify: `src/Router.gs` (API_ACTIONS에 `getClassHistory`), `tests/public-api.test.js` (PUBLIC에 추가)
- Test: `tests/class-history.test.js`

**Interfaces:**
- Produces: `classHistoryOf(data, classKey, dateKey)` → `{ 시작주일, weeks, excluded, roster }` (weeks는 dateKey 이하만, roster는 role '학생'이고 dateKey 소속이 classKey인 대시보드 줄)
- Produces: `getClassHistory(token, classKey, dateKey)` → 위 모양. member 열쇠 필요(`requireMember_`), `findClass_`·`checkSunday_`로 반·주일 확인.
- 소속 판정: 줄의 `moves`에서 `from <= dateKey`인 마지막 항목의 `cls`.

- [ ] **Step 1: 테스트** — `classHistoryOf`: 테스트 데이터로 한 반을 고르면 그 반 학생 id들만, 담임 없음, weeks 마지막이 dateKey 이하; 반 이동 학생(`d.cases.moved`)은 옮기기 전 주일엔 옛 반에, 뒤엔 새 반에 나온다. `getClassHistory`: 열쇠 없으면 '다시 로그인해 주세요', 없는 반이면 '없는 반이에요', member 열쇠로 결과에 `사유` 문자열이 없다.
- [ ] **Step 2:** `npm test` → 새 테스트 FAIL 확인.
- [ ] **Step 3:** 구현 (`getDashboardData`는 `dashboardDataCached_()`를 부르도록만 바꾼다).
- [ ] **Step 4:** `npm test` → 모두 PASS.
- [ ] **Step 5:** 커밋 `feat: 반별 출석 기록 서버(getClassHistory)`.

### Task 2: 출석 화면의 접는 칸

**Files:**
- Modify: `src/Attendance.html` (순수 함수 `historyRows`, 칸 그리기·펼치기·불러오기·저장)
- Modify: `src/Styles.html` (칸 모양)
- Test: `tests/attendance-ui.test.js`

**Interfaces:**
- Consumes: Task 1의 `getClassHistory` 결과, `dcRate(data, person, from, to)`(DashCalc), `cachePutSheet`/`readJson`/`sheetKey`(기존).
- Produces: `historyRows(hist, members, dateKey)` → `[{ 학생ID, 이름(표시이름), dots: ['o'|'x'|'-' …최대 8, 오래된 것부터], rate: number|null, 장기결석: bool }]` — members 순서, 구분 '학생'만, hist.roster에 없는 사람은 dots 빈 배열·rate null.

- [ ] **Step 1: 테스트** — `historyRows`: 담임 빠짐; 제외 주는 점에서 빠지고 8개까지; 예외인정(1) = 'o'; 기록 없는 주 '-'; dateKey 뒤 주는 안 셈; rate는 dcRate와 같음; 기록 없는 학생 rate null.
- [ ] **Step 2:** `npm test` → FAIL 확인.
- [ ] **Step 3:** 구현 — `renderSheet`의 hero 위에 칸. 펼침 상태면 저장된 기록(`cache.history.v1`, 키 `sheetKey`) 먼저 그리고 `getClassHistory`로 새로 받아 바꾼다. 받는 중엔 "불러오는 중이에요", 실패하면 칸 안에 짧은 문구(인터넷이면 저장된 것 유지). 반·날짜가 바뀌면 그 키로 다시.
- [ ] **Step 4:** `npm test` PASS, `node dev/build-pwa.js`, `node dev/build-deploy.js`, `npm test` 다시 PASS(docs 최신 검사).
- [ ] **Step 5:** 커밋 `feat: 출석 화면에 우리 반 출석 기록 칸`.

### Task 3: 확인·문서·배포

- [ ] **Step 1:** PWA 미리보기(`pwa`, 5174)에서 휴대폰 크기로: 접힘 → 펼침(점·% 보임) → 새로고침해도 펼침 유지·바로 보임 → 지난 주일로 바꾸면 그 기준으로 바뀜 → 반 바꾸면 새 반 기록. 콘솔 오류 없음. 스크린샷.
- [ ] **Step 2:** CLAUDE.md "출석 입력 화면"에 한 줄 추가, 설계 문서 링크.
- [ ] **Step 3:** 커밋, `git push`(pwa 브랜치 → Pages 반영).
- [ ] **Step 4:** Apps Script에 Code·HTML 반영 후 **"PWA 시험" 배포만** 새 버전으로. 기존 링크(버전 8)는 사용자 확인 뒤에만.
