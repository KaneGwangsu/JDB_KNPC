// 미리보기용 가짜 google.script.run. 실제 서버 함수(Api.gs)를 브라우저 안의 가짜 저장소로 돌린다.
// 저장한 내용은 이 브라우저에 남아서 새로고침하거나 다른 화면(?page=)으로 가도 이어진다.
// 주소 뒤에 붙여 상황을 흉내 낸다:
//   ?page=dashboard        다른 화면
//   ?fail=saveClassSheet   그 함수가 연결 끊김으로 실패
//   ?busy=1                다른 선생님이 저장 중 (잠금 대기 초과)
//   ?reset=1               저장한 내용을 버리고 테스트 데이터로 새로 시작
//   ?nod3=1                그래프 도구(d3)를 못 불러온 것처럼
(function () {
  var STORE_KEY = 'preview.db';
  var params = new URLSearchParams(location.search);
  PAGE = params.get('page') || 'attendance';
  var now = new Date();
  var today = toDateKey(now);

  var saved = null;
  try {
    if (params.get('reset') !== '1') saved = JSON.parse(localStorage.getItem(STORE_KEY));
  } catch (e) { saved = null; }
  var fresh = !saved || saved.today !== today;
  // 미리보기 비밀번호: 관리자 test1234, 열람 view1234, 첫 화면 entry1234
  DB_BACKEND = createFakeBackend(fresh ? {} : saved.tables, { today: today, now: formatTimestamp(now), secrets: { ADMIN_PASSWORD: 'test1234', VIEWER_PASSWORD: 'view1234', ENTRY_PASSWORD: 'entry1234', TOKEN_SECRET: 'preview-secret' } });
  if (fresh) loadTestData_();
  else {
    DB_BACKEND.cache = saved.cache || {};
    DB_BACKEND.photos = saved.photos || {};
  }

  function persist() {
    try {
      localStorage.setItem(STORE_KEY, JSON.stringify({ today: today, tables: DB_BACKEND.tables, cache: DB_BACKEND.cache, photos: DB_BACKEND.photos }));
    } catch (e) { /* 저장 공간이 없으면 이번 창에서만 유지된다 */ }
  }
  persist();
  DB_BACKEND.lockBusy = params.get('busy') === '1';
  var failName = params.get('fail');
  window.PREVIEW_NO_D3 = params.get('nod3') === '1';

  function makeRunner(onSuccess, onFailure) {
    return new Proxy({}, {
      get: function (_, name) {
        if (name === 'withSuccessHandler') return function (fn) { return makeRunner(fn, onFailure); };
        if (name === 'withFailureHandler') return function (fn) { return makeRunner(onSuccess, fn); };
        return function () {
          var args = JSON.parse(JSON.stringify(Array.prototype.slice.call(arguments)));
          setTimeout(function () {
            try {
              // 실제 Apps Script처럼 이름이 _로 끝나는 함수는 화면에서 부를 수 없다.
              if (/_$/.test(name) || typeof window[name] !== 'function') throw new Error('Script function not found: ' + name);
              if (name === failName) throw new Error('NetworkError: Connection failure due to HTTP 0');
              var result = window[name].apply(null, args);
              persist();
              if (onSuccess) onSuccess(result === undefined ? null : JSON.parse(JSON.stringify(result)));
            } catch (e) {
              if (onFailure) onFailure({ message: e.message });
            }
          }, 400);
        };
      },
    });
  }
  // google.script.history 흉내: 이 창의 브라우저 기록으로 대신한다.
  var history = {
    push: function (state) { window.history.pushState(state, ''); },
    setChangeHandler: function (fn) {
      window.addEventListener('popstate', function (event) { fn({ state: event.state, location: {} }); });
    },
  };
  window.google = { script: { run: makeRunner(null, null), history: history } };
})();
