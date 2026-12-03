/* =========================================================
   SW 스튜디오 — 방문자 집계 (화면 표시 없음)
   abacus.jasoncameron.dev · 네임스페이스 sw-web-site-prod
   집계 키: total, day-YYYY-MM-DD(KST), ref-soomgo/naver/google/direct
   ========================================================= */
(function () {
  'use strict';

  var NS = 'sw-web-site-prod';
  var API = 'https://abacus.jasoncameron.dev';

  /* --- KST 기준 날짜(YYYY-MM-DD) --- */
  function kstDay(date) {
    var d = date || new Date();
    try {
      var p = new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Seoul',
        year: 'numeric', month: '2-digit', day: '2-digit'
      }).formatToParts(d).reduce(function (o, x) { o[x.type] = x.value; return o; }, {});
      if (p.year && p.month && p.day) return p.year + '-' + p.month + '-' + p.day;
    } catch (e) { /* fall through */ }
    var t = new Date(d.getTime() + 9 * 3600 * 1000);
    return t.getUTCFullYear() + '-' +
      ('0' + (t.getUTCMonth() + 1)).slice(-2) + '-' +
      ('0' + t.getUTCDate()).slice(-2);
  }

  function hit(key) {
    try {
      fetch(API + '/hit/' + NS + '/' + encodeURIComponent(key), {
        mode: 'cors',
        cache: 'no-store',
        credentials: 'omit',
        keepalive: true
      }).catch(function () {});
    } catch (e) { /* 무시 */ }
  }

  /* --- 제외 1: 내 브라우저(통계 페이지 토글) --- */
  try {
    if (window.localStorage.getItem('sw_ignore_visit') === '1') return;
  } catch (e) { /* 저장소 차단 시 계속 진행 */ }

  /* --- 제외 2: 봇/자동화 --- */
  if (navigator.webdriver) return;
  if (/bot|crawl|spider/i.test(navigator.userAgent || '')) return;

  /* --- 제외 3: 같은 세션·같은 날 중복 --- */
  var day = kstDay();
  var flag = 'sw_counted_' + day;
  try {
    if (window.sessionStorage.getItem(flag)) return;
    window.sessionStorage.setItem(flag, '1');
  } catch (e) { /* 저장소 차단 시 중복 가능하지만 집계는 유지 */ }

  /* --- 유입 경로 --- */
  var ref = '';
  try { ref = document.referrer || ''; } catch (e) {}
  var r = ref.toLowerCase();
  var refKey = 'ref-direct';              /* 직접 유입 / 기타 */
  if (r.indexOf('soomgo') > -1) refKey = 'ref-soomgo';
  else if (r.indexOf('naver') > -1) refKey = 'ref-naver';
  else if (r.indexOf('google') > -1) refKey = 'ref-google';

  /* --- 집계 --- */
  hit('total');
  hit('day-' + day);
  hit(refKey);
})();
