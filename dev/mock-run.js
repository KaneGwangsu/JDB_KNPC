// 미리보기용 가짜 google.script.run. 실제 서버 함수(Api.gs)를 브라우저 안의 가짜 저장소로 돌린다.
// 주소 뒤에 붙여 상황을 흉내 낸다:
//   ?page=dashboard        다른 화면
//   ?fail=saveClassSheet   그 함수가 연결 끊김으로 실패
//   ?busy=1                다른 선생님이 저장 중 (잠금 대기 초과)
(function () {
  var params = new URLSearchParams(location.search);
  PAGE = params.get('page') || 'attendance';
  var now = new Date();
  DB_BACKEND = createFakeBackend({}, { today: toDateKey(now), now: formatTimestamp(now) });
  loadTestData();
  DB_BACKEND.lockBusy = params.get('busy') === '1';
  var failName = params.get('fail');

  function makeRunner(onSuccess, onFailure) {
    return new Proxy({}, {
      get: function (_, name) {
        if (name === 'withSuccessHandler') return function (fn) { return makeRunner(fn, onFailure); };
        if (name === 'withFailureHandler') return function (fn) { return makeRunner(onSuccess, fn); };
        return function () {
          var args = JSON.parse(JSON.stringify(Array.prototype.slice.call(arguments)));
          setTimeout(function () {
            try {
              if (name === failName) throw new Error('NetworkError: Connection failure due to HTTP 0');
              var result = window[name].apply(null, args);
              if (onSuccess) onSuccess(result === undefined ? null : JSON.parse(JSON.stringify(result)));
            } catch (e) {
              if (onFailure) onFailure({ message: e.message });
            }
          }, 400);
        };
      },
    });
  }
  window.google = { script: { run: makeRunner(null, null) } };
})();
