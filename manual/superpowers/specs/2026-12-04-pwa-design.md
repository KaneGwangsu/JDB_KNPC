# PWA 전환 설계 (2026-12-04)

## 목적
Apps Script가 그리던 화면을 GitHub Pages의 정적 PWA로 옮겨 홈 화면 설치, 빠른 첫 화면, 오프라인 입력을 지원한다. 비용 0원, 데이터는 지금처럼 구글 시트.

## 결정 (사용자 승인)
- 브랜치 `pwa`는 `phase2-dashboard`에서 출발. main은 건드리지 않고, 시험 뒤 pwa를 main에 합친다.
- 저장소는 공개(GitHub Pages 무료). 파일에 비밀번호를 적지 않고, 전환 때 첫 화면 비밀번호를 새로 정한다.
- 기존 `docs/` 문서는 `manual/`로 옮기고 `docs/`는 PWA 화면 전용.
- 장기결석 기준은 4주 그대로(요청서의 3주가 아니라 2026-10-25 결정).
- 오프라인 보관은 반 출석부 저장과 전체 반 출석 체크만(다시 보내도 결과가 같음). 게시판·관리자 기능은 보관하지 않는다.

## 구조
- 서버: `src/Router.gs`. `doPost`(본문 text/plain JSON `{action, args}`)와 `doGet ?action=&args=`가 `API_ACTIONS` 목록의 함수만 부르고 `{ok, result|error}` JSON을 돌려준다. 각 함수는 지금처럼 첫 인자의 열쇠로 권한을 확인한다. `action`이 없는 doGet은 예전 화면.
- 화면: `src/*.html` 한 벌을 Apps Script 화면과 PWA가 함께 쓴다. `App.html`의 `callServerOnce`가 `config.js`의 `API_URL`이 있으면 fetch, 없으면 `google.script.run`.
- `node dev/build-pwa.js`가 `docs/`(index.html, manifest.json, sw.js, icons, .nojekyll, config.js 처음 한 번)를 만든다. `tests/pwa.test.js`가 docs가 최신인지 확인한다.
- service worker: 같은 사이트 파일은 캐시 먼저(화면 주소는 index.html로), CDN(jsdelivr·cdnjs)은 캐시 후 뒤에서 갱신, POST(서버)는 건드리지 않음. 버전은 화면 파일 내용의 해시.
- 휴대폰 저장: 앱 정보(이번 주일 것만), 반 명단 최근 8개를 먼저 보여 주고 뒤에서 새로 받는다(그사이 누른 사람은 화면 값 유지 `mergeFresh`).
- 보관함(`Outbox`, localStorage `outbox.v1`): 인터넷 끊김·시간 초과·서버 바쁨이면 보관. 같은 반·주일은 마지막 것만, 전체 반 체크는 사람을 합침. online·화면 돌아옴·1분마다·"지금 보내기"로 재전송. 보관 중인 출석은 명단을 열 때 덮어써 보인다.
- 미리보기: `dev/pwa-serve.js`(포트 5174)가 docs를 내보내고 /api를 진짜 서버 코드 + 가짜 저장소로 답한다. `/__fail?on=1`로 연결 끊김 흉내.
