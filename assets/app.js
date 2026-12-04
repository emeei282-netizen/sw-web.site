/* SW STUDIO — interactions (vanilla, no dependencies) */
(function () {
  'use strict';

  var doc = document;
  var body = doc.body;

  /* ---------- viewport guard (cafe24 replaces <head>; mobile must not fall back to 980px) ---------- */
  (function ensureViewport() {
    var name = 'viewport';
    var content = 'width=device-width, initial-scale=1.0, viewport-fit=cover';
    var m = doc.querySelector('meta[name="' + name + '"]');
    if (!m) {
      m = doc.createElement('meta');
      m.setAttribute('name', name);
      m.setAttribute('content', content);
      (doc.head || doc.documentElement).appendChild(m);
    }
  })();

  /* ---------- header: light after hero ---------- */
  var hd = doc.getElementById('hd');
  var darkZone = doc.querySelector('[data-dark-zone]');
  var mcta = doc.querySelector('.mcta');
  function onScroll() {
    var trigger = darkZone ? darkZone.getBoundingClientRect().bottom : 40;
    if (hd) hd.classList.toggle('is-light', trigger <= 72);
    if (mcta) mcta.classList.toggle('on', window.scrollY > window.innerHeight * 0.55);
  }
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  /* ---------- mobile menu ---------- */
  var burger = doc.getElementById('burger');
  var mnav = doc.getElementById('mnav');
  function setMenu(open) {
    body.classList.toggle('menu-open', open);
    if (burger) {
      burger.setAttribute('aria-expanded', open ? 'true' : 'false');
      burger.setAttribute('aria-label', open ? '메뉴 닫기' : '메뉴 열기');
    }
    if (mnav) mnav.setAttribute('aria-hidden', open ? 'false' : 'true');
    body.style.overflow = open ? 'hidden' : '';
  }
  if (burger && mnav) {
    burger.addEventListener('click', function () {
      setMenu(!body.classList.contains('menu-open'));
    });
    mnav.querySelectorAll('a').forEach(function (a) {
      a.addEventListener('click', function () { setMenu(false); });
    });
    doc.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && body.classList.contains('menu-open')) setMenu(false);
    });
    window.addEventListener('resize', function () {
      if (window.innerWidth > 960) setMenu(false);
    });
  }

  /* ---------- reveal on scroll ---------- */
  var rvs = [].slice.call(doc.querySelectorAll('.rv'));
  if ('IntersectionObserver' in window && rvs.length) {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (en) {
        if (en.isIntersecting) { en.target.classList.add('in'); io.unobserve(en.target); }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.06 });
    rvs.forEach(function (el) { io.observe(el); });
  } else {
    rvs.forEach(function (el) { el.classList.add('in'); });
  }


  /* ---------- hero background: animated WebP always moves, video takes over only when it really plays ---------- */
  var heroBg = doc.querySelector('.hero-bg');
  var heroVideo = doc.querySelector('.hero-video');
  if (heroVideo && heroBg) {
    var reduceMotion = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var isSmall = function () { return window.matchMedia('(max-width: 768px)').matches; };
    var videoWanted = false;

    var showWebp = function () {
      heroBg.classList.remove('video-on');
    };
    var playHero = function () {
      if (!videoWanted) return;
      heroVideo.muted = true;
      heroVideo.setAttribute('muted', '');
      var pr = heroVideo.play();
      if (pr && typeof pr.catch === 'function') pr.catch(function () { showWebp(); });
    };
    var useVideo = function () {
      if (reduceMotion || isSmall()) { showWebp(); return; }
      if (videoWanted) { playHero(); return; }
      var src = heroVideo.getAttribute('data-src');
      if (!src) return;
      videoWanted = true;
      heroVideo.src = src;
      heroVideo.load();
      playHero();
    };
    var dropVideo = function () {
      showWebp();
      if (!videoWanted) return;
      videoWanted = false;
      heroVideo.pause();
      heroVideo.removeAttribute('src');
      heroVideo.load();
    };

    /* only reveal the video once frames are actually running */
    heroVideo.addEventListener('playing', function () {
      if (videoWanted) heroBg.classList.add('video-on');
    });
    heroVideo.addEventListener('pause', function () {
      if (doc.hidden) return;
      showWebp();
      if (videoWanted) playHero();
    });
    heroVideo.addEventListener('error', showWebp);
    heroVideo.addEventListener('stalled', function () { if (heroVideo.readyState < 3) showWebp(); });

    useVideo();

    /* a phone saved its battery/data and silently paused the video: leave the animation to the WebP */
    doc.addEventListener('visibilitychange', function () {
      if (doc.hidden) return;
      if (videoWanted && heroVideo.paused) playHero();
    });
    window.addEventListener('resize', function () {
      if (isSmall() || reduceMotion) dropVideo(); else useVideo();
    });
  }

  /* ---------- services tabs (one service at a time, hash-linked) ---------- */
  var svcTabs = doc.getElementById('svcTabs');
  if (svcTabs) {
    var tabLinks = [].slice.call(svcTabs.querySelectorAll('a[role="tab"]'));
    var panels = [].slice.call(doc.querySelectorAll('.svc-panel'));
    var panelIds = panels.map(function (p) { return p.id; });
    function hdH() { return hd ? hd.offsetHeight : 0; }
    function activate(id, scroll) {
      if (panelIds.indexOf(id) === -1) id = panelIds[0];
      panels.forEach(function (p) {
        var on = p.id === id;
        p.classList.toggle('is-active', on);
        if (on) p.removeAttribute('hidden'); else p.setAttribute('hidden', '');
        p.setAttribute('aria-hidden', on ? 'false' : 'true');
      });
      tabLinks.forEach(function (a) {
        var on = a.getAttribute('href') === '#' + id.replace(/^panel-/, '');
        a.classList.toggle('is-on', on);
        a.setAttribute('aria-selected', on ? 'true' : 'false');
      });
      if (scroll) {
        var y = svcTabs.getBoundingClientRect().top + window.scrollY - hdH() - 1;
        if (window.scrollY > y) window.scrollTo({ top: y, behavior: 'smooth' });
      }
    }
    function panelFromHash() {
      var h = (location.hash || '').replace('#', '');
      if (!h) return null;
      var id = 'panel-' + h;
      return panelIds.indexOf(id) > -1 ? id : null;
    }
    tabLinks.forEach(function (a) {
      a.addEventListener('click', function (e) {
        var slug = (a.getAttribute('href') || '').slice(1);
        if (panelIds.indexOf('panel-' + slug) === -1) return;
        e.preventDefault();
        activate('panel-' + slug, true);
        history.replaceState(null, '', '#' + slug);
      });
    });
    /* 푸터 등에서 services.html#hash 로 들어오면 탭 전환 후 맨 위로 올린다 */
    window.addEventListener('hashchange', function () {
      var h = panelFromHash();
      if (!h) return;
      activate(h, false);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    });
    /* 현재 페이지가 services.html 이면 푸터 서비스 링크도 같은 탭/다른 탭 모두 위로 */
    var onServicesPage = /(^|\/)services(\.html)?$/.test(location.pathname);
    doc.querySelectorAll('.ft a[href*="services.html#"]').forEach(function (a) {
      a.addEventListener('click', function (e) {
        var slug = (a.getAttribute('href') || '').split('#')[1] || '';
        if (!onServicesPage || panelIds.indexOf('panel-' + slug) === -1) return;
        e.preventDefault();
        activate('panel-' + slug, false);
        if (location.hash !== '#' + slug) history.replaceState(null, '', '#' + slug);
        window.scrollTo({ top: 0, behavior: 'smooth' });
      });
    });
    var initialPanel = panelFromHash();
    activate(initialPanel || panelIds[0], false);
    /* deep link(#ppt 등)으로 들어오면 화면을 아래로 내리지 않고 맨 위에서 해당 탭만 연다 */
    if (initialPanel) {
      window.scrollTo(0, 0);
      window.addEventListener('load', function () { window.scrollTo(0, 0); });
    }
  }

  /* ---------- current nav ---------- */
  var path = location.pathname.replace(/index\.html$/, '');
  doc.querySelectorAll('.nav a, .mnav-list a').forEach(function (a) {
    var href = a.getAttribute('href') || '';
    if (href === path && href !== '/') a.setAttribute('aria-current', 'page');
  });

  /* ---------- works filter (category sections) ---------- */
  var filters = [].slice.call(doc.querySelectorAll('[data-filter]'));
  var cards = [].slice.call(doc.querySelectorAll('[data-cat]'));
  var catGroups = [].slice.call(doc.querySelectorAll('[data-catgroup]'));
  if (filters.length && cards.length) {
    var counts = { all: cards.length };
    cards.forEach(function (c) {
      var k = c.getAttribute('data-cat');
      counts[k] = (counts[k] || 0) + 1;
    });
    filters.forEach(function (f) {
      var n = f.querySelector('.n');
      if (n) n.textContent = String(counts[f.getAttribute('data-filter')] || 0).padStart(2, '0');
      f.addEventListener('click', function () {
        var key = f.getAttribute('data-filter');
        filters.forEach(function (x) {
          x.classList.toggle('is-on', x === f);
          x.setAttribute('aria-selected', x === f ? 'true' : 'false');
        });
        cards.forEach(function (c) {
          c.hidden = key !== 'all' && c.getAttribute('data-cat') !== key;
        });
        catGroups.forEach(function (g) {
          g.hidden = key !== 'all' && g.getAttribute('data-catgroup') !== key;
        });
        var shownBlocks = catGroups.filter(function (g) {
          return !g.hidden && g.classList.contains('cat-block');
        });
        shownBlocks.forEach(function (g, i) {
          g.classList.toggle('is-first', i === 0);
        });
        doc.querySelectorAll('.works').forEach(function (g) {
          var note = g.nextElementSibling;
          if (!note || !note.classList.contains('works-note')) return;
          var any = [].slice.call(g.children).some(function (c) { return !c.hidden; });
          note.hidden = !any;
        });
        if (key !== 'all') {
          var target = doc.querySelector('[data-catgroup="' + key + '"]');
          if (target) {
            var y = target.getBoundingClientRect().top + window.scrollY - (hd ? hd.offsetHeight : 0) - 16;
            if (window.scrollY > y) window.scrollTo({ top: y, behavior: 'smooth' });
          }
        }
      });
    });
    filters[0].click();
  }

  /* ---------- lightbox ---------- */
  var lb = doc.getElementById('lb');
  if (lb) {
    var lbImg = doc.getElementById('lbImg');
    var lbCap = doc.getElementById('lbCap');
    var lbCount = doc.getElementById('lbCount');
    var btnPrev = doc.getElementById('lbPrev');
    var btnNext = doc.getElementById('lbNext');
    var current = [];
    var idx = 0;
    var lastFocus = null;

    function isHidden(el) {
      var n = el;
      while (n && n !== doc.body) {
        if (n.hidden) return true;
        n = n.parentElement;
      }
      return false;
    }
    function collect() {
      return [].slice.call(doc.querySelectorAll('.work button.fr')).filter(function (b) {
        return !isHidden(b);
      });
    }
    function galleryOf(b) {
      var list = [b.getAttribute('data-full')];
      (b.getAttribute('data-gallery') || '').split('|').filter(Boolean).forEach(function (src) {
        if (src && list.indexOf(src) === -1) list.push(src);
      });
      return list;
    }
    function render() {
      var b = current[idx];
      if (!b) return;
      var gallery = galleryOf(b);
      var full = gallery[0];
      lbImg.src = full;
      lbImg.alt = b.querySelector('img') ? b.querySelector('img').alt : '';
      var title = b.getAttribute('data-title') || '';
      var desc = b.getAttribute('data-desc') || '';
      lbCap.textContent = title + (desc ? ' — ' + desc : '');
      if (lbCount) lbCount.textContent = (idx + 1) + ' / ' + current.length + (gallery.length > 1 ? '  ·  1/' + gallery.length : '');
      var multi = gallery.length > 1;
      if (btnPrev) btnPrev.style.visibility = multi || current.length > 1 ? 'visible' : 'hidden';
      if (btnNext) btnNext.style.visibility = multi || current.length > 1 ? 'visible' : 'hidden';
      lb.setAttribute('data-gallery', gallery.join('|'));
      lb.setAttribute('data-gi', '0');
    }
    function open(b) {
      current = collect();
      idx = current.indexOf(b);
      lastFocus = doc.activeElement;
      lb.classList.add('open');
      lb.setAttribute('aria-hidden', 'false');
      body.style.overflow = 'hidden';
      render();
      doc.getElementById('lbClose').focus();
    }
    function close() {
      lb.classList.remove('open');
      lb.setAttribute('aria-hidden', 'true');
      body.style.overflow = '';
      lbImg.src = '';
      if (lastFocus) lastFocus.focus();
    }
    function step(dir) {
      var gallery = (lb.getAttribute('data-gallery') || '').split('|').filter(Boolean);
      if (gallery.length > 1) {
        var gi = (parseInt(lb.getAttribute('data-gi'), 10) + dir + gallery.length) % gallery.length;
        lb.setAttribute('data-gi', String(gi));
        lbImg.src = gallery[gi];
        if (lbCount) lbCount.textContent = (idx + 1) + ' / ' + current.length + '  ·  ' + (gi + 1) + '/' + gallery.length;
      } else {
        idx = (idx + dir + current.length) % current.length;
        render();
      }
    }
    doc.querySelectorAll('.work button.fr').forEach(function (b) {
      b.addEventListener('click', function () { open(b); });
    });
    doc.getElementById('lbClose').addEventListener('click', close);
    btnPrev.addEventListener('click', function () { step(-1); });
    btnNext.addEventListener('click', function () { step(1); });
    lb.addEventListener('click', function (e) { if (e.target === lb) close(); });
    doc.addEventListener('keydown', function (e) {
      if (!lb.classList.contains('open')) return;
      if (e.key === 'Escape') close();
      if (e.key === 'ArrowLeft') step(-1);
      if (e.key === 'ArrowRight') step(1);
    });
  }

  /* ---------- inquiry form ---------- */
  var form = doc.getElementById('inqForm');
  if (form) {
    var smsBtn = doc.getElementById('smsBtn');
    var copyBtn = doc.getElementById('copyBtn');
    var smsTo = '01075572830';

    function val(id) {
      var el = doc.getElementById(id);
      return el ? el.value.trim() : '';
    }
    function kinds() {
      return [].slice.call(form.querySelectorAll('input[name="kind"]:checked')).map(function (c) { return c.value; });
    }
    function bodyText() {
      var lines = [];
      lines.push('[SW 스튜디오 견적 문의]');
      lines.push('');
      lines.push('서비스: ' + (kinds().join(', ') || '미선택'));
      lines.push('업체·브랜드: ' + (val('f_biz') || '-'));
      lines.push('연락처: ' + (val('f_tel') || '-'));
      lines.push('참고 사이트·자료: ' + (val('f_ref') || '-'));
      lines.push('예산: ' + (val('f_budget') || '미정'));
      lines.push('');
      lines.push('요청 내용:');
      lines.push(val('f_need') || '-');
      lines.push('');
      lines.push('보낸 날짜: ' + new Date().toLocaleDateString('ko-KR'));
      return lines.join('\n');
    }
    function syncSms() {
      if (!smsBtn) return;
      smsBtn.href = 'sms:' + smsTo + '?body=' + encodeURIComponent(bodyText());
    }
    form.addEventListener('input', syncSms);
    form.addEventListener('change', syncSms);
    syncSms();

    if (copyBtn) {
      copyBtn.addEventListener('click', function () {
        var text = bodyText();
        var done = function () {
          var old = copyBtn.textContent;
          copyBtn.textContent = '복사되었습니다';
          copyBtn.classList.add('copy-ok');
          setTimeout(function () { copyBtn.textContent = old; copyBtn.classList.remove('copy-ok'); }, 2200);
        };
        if (navigator.clipboard && navigator.clipboard.writeText) {
          navigator.clipboard.writeText(text).then(done).catch(function () { fallbackCopy(text, done); });
        } else {
          fallbackCopy(text, done);
        }
      });
    }
    function fallbackCopy(text, cb) {
      var ta = doc.createElement('textarea');
      ta.value = text;
      ta.setAttribute('readonly', '');
      ta.style.position = 'fixed';
      ta.style.top = '-1000px';
      doc.body.appendChild(ta);
      ta.select();
      try { doc.execCommand('copy'); cb(); } catch (e) { alert('복사가 되지 않으면 내용을 직접 선택해 주세요.'); }
      doc.body.removeChild(ta);
    }
  }

  /* ---------- year ---------- */
  doc.querySelectorAll('[data-year]').forEach(function (el) {
    el.textContent = String(new Date().getFullYear());
  });
})();
