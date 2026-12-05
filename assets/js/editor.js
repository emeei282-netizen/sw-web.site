/* ============================================================
   SW STUDIO — 화면 편집기 (?edit=1)
   - URL에 ?edit=1 이 없으면 즉시 종료합니다. 일반 방문자에게는
     툴바·아웃라인·이벤트가 전혀 생기지 않습니다.
   - 글자를 더블클릭하면 그 자리에서 수정, '저장 & 배포'를 누르면
     GitHub Contents API로 원본 HTML을 갱신합니다.
   ============================================================ */
(function () {
  'use strict';

  var search = '';
  try { search = window.location.search || ''; } catch (e) { search = ''; }
  if (!/(?:^|[?&])edit=1(?:&|$)/.test(search)) return;
  if (window.__swEditor) return;

  /* ---------- 설정 ---------- */
  var REPO_OWNER = 'emeei282-netizen';
  var REPO_NAME = 'sw-web.site';
  var REPO_BRANCH = 'main';
  var TOKEN_KEY = 'sw_gh_token';
  var API_BASE = 'https://api.github.com/repos/' + REPO_OWNER + '/' + REPO_NAME + '/contents/';
  var TOKEN_URL = 'https://github.com/settings/tokens?type=beta';

  var PAGES = [
    { file: 'index.html', label: '홈' },
    { file: 'services.html', label: '서비스·단가' },
    { file: 'portfolio.html', label: '포트폴리오' },
    { file: 'faq.html', label: '작업 안내' },
    { file: 'contact.html', label: '문의' }
  ];

  var FILE = (function () {
    var name = (window.location.pathname.split('/').pop() || 'index.html');
    if (!/\.html?$/i.test(name)) name = 'index.html';
    for (var i = 0; i < PAGES.length; i++) if (PAGES[i].file === name) return name;
    return null;
  })();
  if (!FILE) return;

  var PAGE_LABEL = '';
  for (var pl = 0; pl < PAGES.length; pl++) if (PAGES[pl].file === FILE) PAGE_LABEL = PAGES[pl].label;

  /* ---------- 편집 대상 ---------- */
  var SEL = 'h1,h2,h3,h4,h5,h6,p,span,td,th,a,li,dt,dd,button,summary,strong,b,em,small,label,figcaption,blockquote,q,cite,time,address';
  var SEL_LIST = SEL.split(',');
  var BLOCKER = {
    DIV: 1, P: 1, UL: 1, OL: 1, DL: 1, TABLE: 1, THEAD: 1, TBODY: 1, TR: 1, TD: 1, TH: 1,
    SECTION: 1, ARTICLE: 1, HEADER: 1, FOOTER: 1, NAV: 1, ASIDE: 1, FORM: 1, FIELDSET: 1,
    FIGURE: 1, DETAILS: 1, BLOCKQUOTE: 1, ADDRESS: 1, BUTTON: 1, SUMMARY: 1,
    H1: 1, H2: 1, H3: 1, H4: 1, H5: 1, H6: 1, MAIN: 1, PRE: 1, VIDEO: 1, PICTURE: 1, IFRAME: 1
  };
  var INLINE_OK = {
    BR: 1, B: 1, STRONG: 1, EM: 1, I: 1, U: 1, S: 1, SMALL: 1, SPAN: 1, A: 1,
    SUB: 1, SUP: 1, MARK: 1, TIME: 1, CODE: 1, ABBR: 1, Q: 1, CITE: 1
  };
  var ATTR_SKIP = { contenteditable: 1, spellcheck: 1, autocorrect: 1, autocapitalize: 1 };

  /* ---------- 상태 ---------- */
  var changes = {};          /* pathKey -> { path, tag, oldHTML, newHTML } */
  var changeCount = 0;
  var editingEl = null;
  var hoverEl = null;
  var busy = false;
  var lastLinkToast = 0;
  var leaving = false;
  var toolbar, countEl, saveBtn, modal, toastEl, toastTimer;

  /* ============================================================
     공통 유틸
     ============================================================ */
  function el(tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text != null) n.textContent = text;
    return n;
  }

  function matchesSEL(node) {
    if (!node || node.nodeType !== 1) return false;
    if (node.matches) {
      for (var i = 0; i < SEL_LIST.length; i++) if (node.matches(SEL_LIST[i])) return true;
      return false;
    }
    return false;
  }

  function hasBlockChild(node) {
    for (var c = node.firstElementChild; c; c = c.nextElementSibling) {
      if (c.tagName === 'BR') continue;
      if (BLOCKER[c.tagName]) return true;
      if (c.tagName === 'IMG' || c.tagName === 'SVG') return true;
    }
    return false;
  }

  function isEditable(node) {
    if (!matchesSEL(node)) return false;
    if (node.closest('.sw-ed, .sw-ed-modal, .sw-ed-toast')) return false;
    if (node.isContentEditable && node !== editingEl) return false;
    if (!node.textContent || !node.textContent.trim()) return false;
    if (hasBlockChild(node)) return false;
    return true;
  }

  function pickTarget(node) {
    var n = node;
    while (n && n !== document.body) {
      if (n.nodeType === 1 && isEditable(n)) return n;
      n = n.parentElement;
    }
    return null;
  }

  function pathOf(node) {
    var path = [], n = node;
    while (n && n.parentElement && n !== document.body) {
      var p = n.parentElement, i = 0, idx = -1, c = p.firstElementChild;
      while (c) { if (c === n) { idx = i; break; } i++; c = c.nextElementSibling; }
      if (idx < 0) return null;
      path.unshift(idx);
      n = p;
    }
    if (n !== document.body) return null;
    return path;
  }

  function resolvePath(root, path) {
    var n = root;
    for (var i = 0; i < path.length; i++) {
      if (!n.children || !n.children[path[i]]) return null;
      n = n.children[path[i]];
    }
    return n;
  }

  function isPrefix(a, b) {
    if (a.length >= b.length) return false;
    for (var i = 0; i < a.length; i++) if (a[i] !== b[i]) return false;
    return true;
  }

  function escText(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\u00A0/g, '&nbsp;');
  }

  function escAttr(s) {
    return String(s)
      .replace(/&/g, '&amp;')
      .replace(/"/g, '&quot;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/\u00A0/g, '&nbsp;');
  }

  function isJunkAttr(name, value) {
    if (ATTR_SKIP[name]) return true;
    if (name.indexOf('data-sw') === 0) return true;
    if (name === 'class') {
      var v = String(value).trim();
      if (!v) return true;
      if (/(^|\s)sw-ed/.test(v)) return true;
      return false;
    }
    if (name === 'style' && !String(value).trim()) return true;
    return false;
  }

  /* 편집된 내용을 사이트 마크업만 남기고 직렬화 (툴바·임시 속성 제거) */
  function cleanHTML(node) {
    var out = '';
    for (var c = node.firstChild; c; c = c.nextSibling) out += cleanNode(c);
    return out;
  }

  function cleanNode(c) {
    if (c.nodeType === 3) return escText(c.nodeValue);
    if (c.nodeType !== 1) return '';

    var tag = c.tagName;

    if (tag === 'BR') return '<br>';

    if (BLOCKER[tag] || tag === 'DIV') {
      var inner = cleanHTML(c);
      return inner ? '<br>' + inner : '';
    }

    if (!INLINE_OK[tag]) {
      var t = c.textContent || '';
      return escText(t);
    }

    var attrs = '';
    for (var i = 0; i < c.attributes.length; i++) {
      var a = c.attributes[i];
      var name = a.name.toLowerCase();
      if (isJunkAttr(name, a.value)) continue;
      attrs += ' ' + name + '="' + escAttr(a.value) + '"';
    }
    return '<' + tag.toLowerCase() + attrs + '>' + cleanHTML(c) + '</' + tag.toLowerCase() + '>';
  }

  function b64encode(str) {
    var bytes = new TextEncoder().encode(str);
    var bin = '', chunk = 0x8000;
    for (var i = 0; i < bytes.length; i += chunk) {
      bin += String.fromCharCode.apply(null, bytes.subarray(i, i + chunk));
    }
    return btoa(bin);
  }

  function b64decode(b64) {
    var bin = atob(String(b64).replace(/\s+/g, ''));
    var bytes = new Uint8Array(bin.length);
    for (var i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    return new TextDecoder('utf-8').decode(bytes);
  }

  /* ============================================================
     스타일 · 툴바 · 토스트 · 모달
     ============================================================ */
  var CSS = [
    'html.sw-ed-on{scroll-padding-bottom:120px;touch-action:manipulation}',
    'html.sw-ed-on body{padding-bottom:96px;touch-action:manipulation}',

    '.sw-ed-hover{outline:1px dashed rgba(91,139,216,.55)!important;outline-offset:2px;cursor:text}',
    '.sw-ed-active{outline:1px solid #5B8BD8!important;outline-offset:2px;background:rgba(91,139,216,.06);cursor:text;border-radius:2px}',

    '.sw-ed{position:fixed;left:50%;bottom:16px;transform:translateX(-50%);z-index:9000;',
    'width:min(1180px,calc(100vw - 24px));box-sizing:border-box;',
    'background:rgba(24,27,32,.96);border:1px solid rgba(255,255,255,.10);border-radius:14px;',
    'box-shadow:0 18px 44px rgba(0,0,0,.5);backdrop-filter:blur(14px);-webkit-backdrop-filter:blur(14px);',
    'font-family:"Pretendard Variable",Pretendard,-apple-system,"Apple SD Gothic Neo",sans-serif;',
    'color:#D2D7DE;font-size:13px;line-height:1;letter-spacing:-.01em;',
    'display:flex;align-items:center;gap:14px;padding:10px 12px}',

    '.sw-ed-tag{display:inline-flex;align-items:center;gap:6px;font-size:11px;font-weight:600;',
    'letter-spacing:.08em;color:#93B4E4;white-space:nowrap}',
    '.sw-ed-tag::before{content:"";width:6px;height:6px;border-radius:50%;background:#5B8BD8;',
    'box-shadow:0 0 0 3px rgba(91,139,216,.18)}',
    '.sw-ed-page{font-weight:600;color:#EDEFF2;white-space:nowrap;padding-right:12px;',
    'border-right:1px solid rgba(255,255,255,.09)}',

    '.sw-ed-nav{display:flex;align-items:center;gap:2px;overflow-x:auto;scrollbar-width:none;flex:1 1 auto}',
    '.sw-ed-nav::-webkit-scrollbar{display:none}',
    '.sw-ed-nav a{color:#A2AAB6;text-decoration:none;padding:6px 9px;border-radius:7px;',
    'white-space:nowrap;font-size:12.5px;transition:background .15s,color .15s}',
    '.sw-ed-nav a:hover{background:rgba(255,255,255,.06);color:#EDEFF2}',
    '.sw-ed-nav a.is-on{background:rgba(91,139,216,.16);color:#DCE7F8}',

    '.sw-ed-count{font-size:12px;color:#8B94A1;white-space:nowrap;padding:0 2px}',
    '.sw-ed-count b{color:#EDEFF2;font-weight:600;font-variant-numeric:tabular-nums}',
    '.sw-ed-count.has b{color:#93B4E4}',

    '.sw-ed-acts{display:flex;align-items:center;gap:6px;margin-left:auto}',
    '.sw-ed-btn{appearance:none;border:1px solid rgba(255,255,255,.12);background:transparent;color:#C6CDD7;',
    'font:inherit;font-size:12.5px;line-height:1;padding:8px 11px;border-radius:8px;cursor:pointer;',
    'white-space:nowrap;transition:background .15s,color .15s,border-color .15s}',
    '.sw-ed-btn:hover{background:rgba(255,255,255,.06);color:#EDEFF2}',
    '.sw-ed-btn:disabled{opacity:.5;cursor:default}',
    '.sw-ed-btn--save{background:#5B8BD8;border-color:#5B8BD8;color:#fff;font-weight:600}',
    '.sw-ed-btn--save:hover{background:#6B98DE;border-color:#6B98DE;color:#fff}',
    '.sw-ed-btn--save:disabled{background:#3F5F91;border-color:#3F5F91}',

    '.sw-ed-toast{position:fixed;left:50%;bottom:82px;transform:translate(-50%,8px);z-index:9100;',
    'background:#232830;border:1px solid rgba(255,255,255,.12);border-radius:11px;color:#EDEFF2;',
    'font-family:"Pretendard Variable",Pretendard,-apple-system,"Apple SD Gothic Neo",sans-serif;',
    'font-size:13px;line-height:1.45;letter-spacing:-.01em;padding:11px 16px;max-width:calc(100vw - 32px);',
    'box-shadow:0 12px 30px rgba(0,0,0,.45);opacity:0;pointer-events:none;transition:opacity .18s,transform .18s;text-align:center}',
    '.sw-ed-toast.on{opacity:1;transform:translate(-50%,0)}',
    '.sw-ed-toast b{color:#93B4E4;font-weight:600}',

    '.sw-ed-modal{position:fixed;inset:0;z-index:9200;display:none;align-items:center;justify-content:center;',
    'background:rgba(9,11,14,.6);backdrop-filter:blur(3px);-webkit-backdrop-filter:blur(3px);padding:20px}',
    '.sw-ed-modal.on{display:flex}',
    '.sw-ed-card{width:min(430px,100%);box-sizing:border-box;background:#20242A;border:1px solid rgba(255,255,255,.10);',
    'border-radius:16px;padding:22px;box-shadow:0 24px 60px rgba(0,0,0,.55);',
    'font-family:"Pretendard Variable",Pretendard,-apple-system,"Apple SD Gothic Neo",sans-serif;color:#D2D7DE}',
    '.sw-ed-card h3{margin:0 0 8px;font-size:15.5px;font-weight:650;color:#EDEFF2;letter-spacing:-.02em;line-height:1.4}',
    '.sw-ed-card p{margin:0 0 10px;font-size:12.8px;line-height:1.6;color:#A2AAB6;letter-spacing:-.01em}',
    '.sw-ed-card a{color:#93B4E4;text-decoration:underline;text-underline-offset:2px}',
    '.sw-ed-card input{width:100%;box-sizing:border-box;margin:4px 0 4px;background:#171A1E;color:#EDEFF2;',
    'border:1px solid #333A44;border-radius:9px;padding:11px 12px;font:inherit;font-size:12.5px;',
    'font-family:ui-monospace,SFMono-Regular,Menlo,monospace;letter-spacing:0;outline:none}',
    '.sw-ed-card input:focus{border-color:#5B8BD8}',
    '.sw-ed-note{font-size:11.5px;color:#8B94A1;line-height:1.65;margin:8px 0 0}',
    '.sw-ed-row{display:flex;align-items:center;gap:8px;margin-top:16px}',
    '.sw-ed-row .sp{flex:1}',
    '.sw-ed-card .sw-ed-btn{padding:9px 14px;font-size:12.5px}',

    '@media (max-width:760px){',
    '.sw-ed{gap:8px;padding:8px 10px;bottom:10px;width:calc(100vw - 16px);flex-wrap:wrap;row-gap:8px}',
    '.sw-ed-tag{font-size:10px}',
    '.sw-ed-page{display:none}',
    '.sw-ed-nav{order:3;flex:1 1 100%;gap:0;border-top:1px solid rgba(255,255,255,.07);padding-top:6px}',
    '.sw-ed-nav a{padding:5px 6px;font-size:12px;flex:0 0 auto}',
    '.sw-ed-count{margin-left:auto;font-size:11.5px;padding:0}',
    '.sw-ed-acts{gap:4px}',
    '.sw-ed-btn{padding:7px 8px;font-size:11.5px;letter-spacing:-.02em}',
    '.sw-ed-toast{bottom:118px;font-size:12.5px}',
    'html.sw-ed-on body{padding-bottom:132px}',
    '}'
  ].join('');

  function injectStyles() {
    var s = document.createElement('style');
    s.id = 'sw-ed-style';
    s.textContent = CSS;
    (document.head || document.documentElement).appendChild(s);
    document.documentElement.classList.add('sw-ed-on');
  }

  function buildToolbar() {
    toolbar = el('div', 'sw-ed');
    toolbar.setAttribute('role', 'region');
    toolbar.setAttribute('aria-label', '편집 툴바');

    toolbar.appendChild(el('span', 'sw-ed-tag', '편집 모드'));
    toolbar.appendChild(el('span', 'sw-ed-page', PAGE_LABEL));

    var nav = el('nav', 'sw-ed-nav');
    nav.setAttribute('aria-label', '페이지 이동');
    PAGES.forEach(function (p) {
      var a = el('a', null, p.label);
      a.href = p.file + '?edit=1';
      if (p.file === FILE) {
        a.className = 'is-on';
        a.setAttribute('aria-current', 'page');
      }
      a.addEventListener('click', onPageNav);
      nav.appendChild(a);
    });
    toolbar.appendChild(nav);

    countEl = el('span', 'sw-ed-count');
    countEl.innerHTML = '수정 <b>0</b>';
    toolbar.appendChild(countEl);

    var acts = el('div', 'sw-ed-acts');

    var resetBtn = el('button', 'sw-ed-btn', '초기화');
    resetBtn.type = 'button';
    resetBtn.title = '이 페이지에서 고친 내용을 모두 되돌립니다';
    resetBtn.addEventListener('click', resetChanges);
    acts.appendChild(resetBtn);

    var tokenBtn = el('button', 'sw-ed-btn', 'GitHub 토큰');
    tokenBtn.type = 'button';
    tokenBtn.addEventListener('click', function () { openTokenModal(false); });
    acts.appendChild(tokenBtn);

    saveBtn = el('button', 'sw-ed-btn sw-ed-btn--save', '저장 & 배포');
    saveBtn.type = 'button';
    saveBtn.addEventListener('click', saveAndDeploy);
    acts.appendChild(saveBtn);

    toolbar.appendChild(acts);
    document.body.appendChild(toolbar);
  }

  function onPageNav(e) {
    if (changeCount > 0 && !window.confirm('저장하지 않은 수정 ' + changeCount + '개가 있습니다. 이동하면 사라집니다. 이동할까요?')) {
      e.preventDefault();
      return;
    }
    leaving = true;
  }

  function toast(msg, ms) {
    if (!toastEl) {
      toastEl = el('div', 'sw-ed-toast');
      document.body.appendChild(toastEl);
    }
    toastEl.innerHTML = msg;
    toastEl.classList.add('on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { toastEl.classList.remove('on'); }, ms || 3200);
  }

  function updateCount() {
    if (!countEl) return;
    countEl.innerHTML = '수정 <b>' + changeCount + '</b>';
    countEl.classList.toggle('has', changeCount > 0);
    if (saveBtn) saveBtn.disabled = busy;
  }

  /* ============================================================
     토큰 모달
     ============================================================ */
  function getToken() {
    try { return localStorage.getItem(TOKEN_KEY) || ''; } catch (e) { return ''; }
  }

  function setToken(v) {
    try { localStorage.setItem(TOKEN_KEY, v); } catch (e) {}
  }

  function clearToken() {
    try { localStorage.removeItem(TOKEN_KEY); } catch (e) {}
  }

  function openTokenModal(replace) {
    if (!modal) buildModal();
    var input = modal.querySelector('#sw-ed-token');
    var saved = getToken();
    input.value = '';
    input.placeholder = saved ? '저장된 토큰이 있습니다 (변경하려면 새 토큰 입력)' : 'github_pat_...';
    modal.querySelector('#sw-ed-token-title').textContent = replace ? 'GitHub 토큰 변경' : 'GitHub 토큰이 필요합니다';
    modal.querySelector('#sw-ed-token-del').style.display = saved ? 'inline-block' : 'none';
    modal.classList.add('on');
    document.body.style.overflow = 'hidden';
    setTimeout(function () { input.focus(); }, 40);
  }

  function closeTokenModal() {
    if (!modal) return;
    modal.classList.remove('on');
    document.body.style.overflow = '';
  }

  function buildModal() {
    modal = el('div', 'sw-ed-modal');
    modal.setAttribute('role', 'dialog');
    modal.setAttribute('aria-modal', 'true');
    modal.setAttribute('aria-labelledby', 'sw-ed-token-title');

    var card = el('div', 'sw-ed-card');
    var h = el('h3', null, 'GitHub 토큰이 필요합니다');
    h.id = 'sw-ed-token-title';
    card.appendChild(h);

    var p1 = el('p');
    p1.innerHTML = '저장한 내용을 사이트에 올리려면 GitHub 토큰이 한 번 필요합니다. ' +
      '아래 링크에서 <b>Fine-grained token</b>을 만들고, 저장소를 <b>' + REPO_OWNER + '/' + REPO_NAME + '</b>로 지정한 뒤 ' +
      '<b>Contents: Read and write</b> 권한만 켜 주세요.';
    card.appendChild(p1);

    var p2 = el('p');
    p2.innerHTML = '<a href="' + TOKEN_URL + '" target="_blank" rel="noopener">github.com/settings/tokens → 새 토큰 만들기</a>';
    card.appendChild(p2);

    var input = document.createElement('input');
    input.type = 'password';
    input.id = 'sw-ed-token';
    input.autocomplete = 'off';
    input.spellcheck = false;
    input.setAttribute('aria-label', 'GitHub personal access token');
    card.appendChild(input);

    var note = el('p', 'sw-ed-note', '토큰은 이 브라우저에만 저장되며 사이트 방문자에게는 보이지 않습니다.');
    card.appendChild(note);

    var row = el('div', 'sw-ed-row');
    var del = el('button', 'sw-ed-btn', '토큰 삭제');
    del.type = 'button';
    del.id = 'sw-ed-token-del';
    del.addEventListener('click', function () {
      clearToken();
      closeTokenModal();
      toast('저장된 토큰을 삭제했습니다');
    });
    row.appendChild(del);
    row.appendChild(el('span', 'sp'));

    var cancel = el('button', 'sw-ed-btn', '취소');
    cancel.type = 'button';
    cancel.addEventListener('click', closeTokenModal);
    row.appendChild(cancel);

    var ok = el('button', 'sw-ed-btn sw-ed-btn--save', '저장');
    ok.type = 'button';
    ok.addEventListener('click', function () {
      var v = input.value.trim();
      if (!v) { toast('토큰을 입력해 주세요'); return; }
      setToken(v);
      closeTokenModal();
      toast('토큰을 저장했습니다. 다시 <b>저장 &amp; 배포</b>를 눌러 주세요.');
    });
    row.appendChild(ok);
    card.appendChild(row);

    modal.appendChild(card);
    modal.addEventListener('click', function (e) { if (e.target === modal) closeTokenModal(); });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && modal.classList.contains('on')) { e.stopPropagation(); closeTokenModal(); }
    }, true);

    document.body.appendChild(modal);
  }

  /* ============================================================
     편집 동작
     ============================================================ */
  function beginEdit(target) {
    if (busy) return;
    if (editingEl === target) return;
    if (editingEl) finishEdit();

    var path = pathOf(target);
    if (!path) return;

    target.classList.remove('sw-ed-hover');
    target.classList.add('sw-ed-active');
    target.setAttribute('contenteditable', 'true');
    target.setAttribute('spellcheck', 'false');
    editingEl = target;

    try {
      target.focus({ preventScroll: true });
    } catch (e) { target.focus(); }

    var range = document.createRange();
    range.selectNodeContents(target);
    range.collapse(false);
    var sel = window.getSelection();
    if (sel) { sel.removeAllRanges(); sel.addRange(range); }
    target.__swPath = path;
    target.__swOld = target.innerHTML;
  }

  function finishEdit() {
    if (!editingEl) return;
    var target = editingEl;
    editingEl = null;

    var path = target.__swPath || pathOf(target);
    var tag = target.tagName.toLowerCase();
    var newHTML = cleanHTML(target);
    var key = path ? path.join('.') : null;

    target.removeAttribute('contenteditable');
    target.removeAttribute('spellcheck');
    target.classList.remove('sw-ed-active');
    delete target.__swPath;

    if (!key) { updateCount(); return; }

    var rec = changes[key];

    if (!newHTML.replace(/<br>/g, '').replace(/&nbsp;/g, ' ').trim()) {
      if (rec) {
        target.innerHTML = rec.oldHTML;
        delete changes[key];
        changeCount = Object.keys(changes).length;
      } else {
        target.innerHTML = target.__swOld;
      }
      delete target.__swOld;
      toast('내용이 비어 있어 되돌렸습니다');
      updateCount();
      return;
    }

    if (!rec) {
      rec = { path: path, tag: tag, oldHTML: target.__swOld, newHTML: newHTML };
      delete target.__swOld;
      if (rec.newHTML === rec.oldHTML) { updateCount(); return; }
      changes[key] = rec;
    } else {
      rec.newHTML = newHTML;
      if (rec.newHTML === rec.oldHTML) delete changes[key];
    }

    changeCount = Object.keys(changes).length;
    updateCount();
  }

  function resetChanges() {
    if (!changeCount) { toast('되돌릴 수정이 없습니다'); return; }
    if (!window.confirm('이 페이지에서 고친 ' + changeCount + '곳을 모두 원래대로 되돌릴까요?')) return;

    var keys = Object.keys(changes);
    keys.sort(function (a, b) { return changes[b].path.length - changes[a].path.length; });
    keys.forEach(function (k) {
      var rec = changes[k];
      var node = resolvePath(document.body, rec.path);
      if (node && node.tagName.toLowerCase() === rec.tag) node.innerHTML = rec.oldHTML;
    });
    changes = {};
    changeCount = 0;
    updateCount();
    toast('수정을 모두 되돌렸습니다');
  }

  function bindEditing() {
    document.addEventListener('mouseover', function (e) {
      if (editingEl) return;
      var t = pickTarget(e.target);
      if (hoverEl === t) return;
      if (hoverEl) hoverEl.classList.remove('sw-ed-hover');
      hoverEl = t;
      if (t) t.classList.add('sw-ed-hover');
    }, true);

    window.addEventListener('blur', function () {
      if (hoverEl) hoverEl.classList.remove('sw-ed-hover');
      hoverEl = null;
    });

    document.addEventListener('dblclick', function (e) {
      var t = pickTarget(e.target);
      if (!t) return;
      e.preventDefault();
      e.stopPropagation();
      beginEdit(t);
    }, true);

    document.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a[href]') : null;
      if (!a || a.closest('.sw-ed, .sw-ed-modal')) return;
      e.preventDefault();
      e.stopPropagation();
      var now = Date.now();
      if (now - lastLinkToast > 3600) {
        lastLinkToast = now;
        toast('편집 중에는 링크 이동을 막았습니다 · 페이지 이동은 아래 툴바에서');
      }
    }, true);

    document.addEventListener('submit', function (e) {
      e.preventDefault();
      toast('편집 모드에서는 문의 양식을 보낼 수 없습니다');
    }, true);

    document.addEventListener('keydown', function (e) {
      if (!editingEl) return;
      if (e.key === 'Enter' && !e.shiftKey) {
        e.preventDefault();
        finishEdit();
        return;
      }
      if (e.key === 'Enter' && e.shiftKey) {
        e.preventDefault();
        document.execCommand('insertHTML', false, '<br>');
        return;
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        finishEdit();
        return;
      }
    }, true);

    document.addEventListener('focusout', function (e) {
      if (!editingEl) return;
      if (editingEl === e.target || editingEl.contains(e.target)) finishEdit();
    }, true);

    document.addEventListener('keydown', function (e) {
      if ((e.metaKey || e.ctrlKey) && (e.key === 's' || e.key === 'S')) {
        e.preventDefault();
        saveAndDeploy();
      }
    });

    window.addEventListener('beforeunload', function (e) {
      if (changeCount > 0 && !leaving) {
        e.preventDefault();
        e.returnValue = '';
        return '';
      }
    });
  }

  /* ============================================================
     원본 HTML에 반영 (편집기 잔재 없이)
     ============================================================ */
  function serializeDoc(doc, like) {
    var out = '<!DOCTYPE html>\n' + doc.documentElement.outerHTML;
    if (/\n$/.test(like)) out += '\n';
    return out;
  }

  /* 원본 문자열 안에서 같은 마크업이 여러 번(예: 헤더·모바일 메뉴 링크) 나와도
     문서 순서(occurrence index)로 정확한 위치를 찾아냅니다. */
  function indexByOuterHTML(doc) {
    var map = new Map();
    var all = doc.body.querySelectorAll('*');
    for (var i = 0; i < all.length; i++) {
      var h = all[i].outerHTML;
      var arr = map.get(h);
      if (!arr) { arr = []; map.set(h, arr); }
      arr.push(all[i]);
    }
    return map;
  }

  function locateNth(src, needle, nth, from) {
    var pos = from || 0, at = -1;
    for (var k = 0; k <= nth; k++) {
      at = src.indexOf(needle, pos);
      if (at < 0) return -1;
      pos = at + 1;
    }
    return at;
  }

  function mergeIntoSource(src) {
    var doc = new DOMParser().parseFromString(src, 'text/html');
    if (!doc || !doc.body) throw new Error('원본 HTML을 읽지 못했습니다.');

    var roundTrip = serializeDoc(doc, src) === src;
    var bodyStart = Math.max(0, src.search(/<body[^>]*>/i));
    var byHTML = roundTrip ? null : indexByOuterHTML(doc);

    var list = Object.keys(changes).map(function (k) { return changes[k]; })
      .filter(function (r) { return r.newHTML !== r.oldHTML; });

    list.sort(function (a, b) {
      if (a.path.length !== b.path.length) return a.path.length - b.path.length;
      return a.path.join('.') < b.path.join('.') ? -1 : 1;
    });

    var applied = [];
    var items = [];
    var skipped = [];
    var covered = 0;

    /* 1) 위치 확인과 같은 마크업 순번 계산 (문서를 바꾸기 전에) */
    list.forEach(function (rec) {
      for (var i = 0; i < applied.length; i++) {
        if (isPrefix(applied[i], rec.path)) { covered++; return; }
      }
      var node = resolvePath(doc.body, rec.path);
      if (!node || node.tagName.toLowerCase() !== rec.tag) {
        skipped.push({ path: rec.path, reason: 'path', text: rec.newHTML.slice(0, 40) });
        return;
      }
      /* 화면의 현재 내용을 기준으로 반영 (안쪽 항목을 나중에 고친 경우도 최신 상태 반영) */
      var live = resolvePath(document.body, rec.path);
      if (live && live.tagName.toLowerCase() === rec.tag) {
        var liveHTML = cleanHTML(live);
        if (liveHTML !== rec.oldHTML) rec.newHTML = liveHTML;
      }
      var before = node.outerHTML;
      var nth = 0;
      if (byHTML) {
        var arr = byHTML.get(before) || [];
        nth = arr.indexOf(node);
        if (nth < 0) {
          skipped.push({ path: rec.path, reason: 'locate', text: rec.newHTML.slice(0, 40) });
          return;
        }
      }
      applied.push(rec.path);
      items.push({ rec: rec, node: node, before: before, nth: nth });
    });

    /* 2) 원본 DOM에 내용 적용 */
    items.forEach(function (it) {
      it.node.innerHTML = it.rec.newHTML;
      it.after = it.node.outerHTML;
    });

    /* 3) 원본 문자열에 반영 */
    var edits = [];
    if (!roundTrip) {
      items.forEach(function (it) {
        var at = locateNth(src, it.before, it.nth, bodyStart);
        if (at < 0) {
          skipped.push({ path: it.rec.path, reason: 'locate', text: it.rec.newHTML.slice(0, 40) });
          return;
        }
        edits.push({ start: at, end: at + it.before.length, text: it.after });
      });
    }

    if (skipped.length) {
      var err = new Error('원본에서 수정 위치 ' + skipped.length + '곳을 찾지 못했습니다. 새로고침 후 다시 시도해 주세요.');
      err.skipped = skipped;
      throw err;
    }

    var text;
    if (roundTrip) {
      text = serializeDoc(doc, src);
    } else {
      edits.sort(function (a, b) { return b.start - a.start; });
      text = src;
      for (var e = 0; e < edits.length; e++) {
        var ed = edits[e];
        text = text.slice(0, ed.start) + ed.text + text.slice(ed.end);
      }

      /* 4) 결과 검증: 다시 파싱했을 때 의도한 문서와 같은지 확인 */
      var check = new DOMParser().parseFromString(text, 'text/html');
      if (serializeDoc(check, src) !== serializeDoc(doc, src)) {
        var verr = new Error('원본 반영 결과가 예상과 달라 저장을 중단했습니다.');
        verr.verify = true;
        throw verr;
      }
    }

    return {
      text: text,
      applied: items.length,
      covered: covered,
      skipped: skipped,
      roundTrip: roundTrip
    };
  }

  function hasResidue(text) {
    return /contenteditable|sw-ed-|sw-ed\b|data-sw/.test(text);
  }

  /* ============================================================
     저장 & 배포
     ============================================================ */
  function apiFetch(url, opts) {
    return fetch(url, opts).then(function (res) {
      return res.text().then(function (body) {
        var json = null;
        try { json = body ? JSON.parse(body) : null; } catch (e) {}
        if (!res.ok) {
          var msg = (json && json.message) || ('HTTP ' + res.status);
          var err = new Error(msg);
          err.status = res.status;
          throw err;
        }
        return json;
      });
    });
  }

  function getRemote(token) {
    return apiFetch(API_BASE + FILE + '?ref=' + REPO_BRANCH, {
      headers: {
        'Authorization': 'Bearer ' + token,
        'Accept': 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      cache: 'no-store'
    }).then(function (json) {
      if (!json || !json.content || !json.sha) throw new Error('원본 파일을 불러오지 못했습니다.');
      return { text: b64decode(json.content), sha: json.sha };
    });
  }

  function putRemote(token, text, sha, message) {
    return apiFetch(API_BASE + FILE, {
      method: 'PUT',
      headers: {
        'Authorization': 'Bearer ' + token,
        'Accept': 'application/vnd.github+json',
        'Content-Type': 'application/json',
        'X-GitHub-Api-Version': '2022-11-28'
      },
      body: JSON.stringify({
        message: message,
        content: b64encode(text),
        sha: sha,
        branch: REPO_BRANCH
      })
    });
  }

  function commitMessage(n) {
    return '화면 편집: ' + PAGE_LABEL + ' ' + n + '곳 문구 수정';
  }

  function setBusy(on, label) {
    busy = on;
    if (!saveBtn) return;
    saveBtn.disabled = on;
    saveBtn.textContent = on ? (label || '저장 중…') : '저장 & 배포';
  }

  function saveAndDeploy(retried) {
    if (busy) return;
    if (editingEl) finishEdit();
    if (!changeCount) { toast('수정한 항목이 없습니다'); return; }

    var token = getToken();
    if (!token) { openTokenModal(false); return; }

    setBusy(true, '저장 중…');

    getRemote(token).then(function (remote) {
      var built = mergeIntoSource(remote.text);
      if (!built.applied) {
        throw new Error('변경 내용을 원본에서 찾지 못했습니다. 새로고침 후 다시 시도해 주세요.');
      }
      if (hasResidue(built.text)) {
        throw new Error('안전 검사에서 편집기 흔적이 발견되어 저장을 중단했습니다.');
      }
      return putRemote(token, built.text, remote.sha, commitMessage(built.applied))
        .then(function (res) {
          setBusy(false);
          changes = {};
          changeCount = 0;
          updateCount();
          toast('저장 완료! 약 30초~1분 뒤 사이트에 반영됩니다', 6000);
          if (res && res.commit && res.commit.sha) {
            console.log('[sw-editor] commit', res.commit.sha);
          }
        });
    }).catch(function (err) {
      setBusy(false);
      if (err && err.status === 401) {
        toast('토큰이 올바르지 않거나 권한이 없습니다. 토큰을 다시 설정해 주세요.', 5200);
        openTokenModal(true);
        return;
      }
      if (err && err.status === 409 && !retried) {
        toast('원본이 방금 바뀌었습니다. 다시 시도합니다…');
        setTimeout(function () { saveAndDeploy(true); }, 900);
        return;
      }
      toast('저장하지 못했습니다: ' + (err && err.message ? err.message : '알 수 없는 오류'), 6000);
      console.error('[sw-editor]', err);
    });
  }

  /* ============================================================
     시작
     ============================================================ */
  injectStyles();
  buildToolbar();
  bindEditing();
  updateCount();

  toast('글자를 <b>더블클릭</b>하면 그 자리에서 수정할 수 있습니다');

  /* 검증용 훅 (편집 모드에서만 존재) */
  window.__swEditor = {
    file: FILE,
    pageLabel: PAGE_LABEL,
    changes: function () { return changes; },
    count: function () { return changeCount; },
    build: function (src) {
      return Promise.resolve(src != null ? src : fetch(FILE + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.text(); }))
        .then(function (text) { return mergeIntoSource(text); });
    },
    /* 현재 페이지에서 편집 가능한 모든 요소가 원본 HTML에서 정확히 찾아지는지 검사 */
    probe: function () {
      return fetch(FILE + '?t=' + Date.now(), { cache: 'no-store' })
        .then(function (r) { return r.text(); })
        .then(function (src) {
          var doc = new DOMParser().parseFromString(src, 'text/html');
          var ser = serializeDoc(doc, src);
          var targets = document.querySelectorAll(SEL);
          var total = 0, bad = [];
          for (var i = 0; i < targets.length; i++) {
            var t = targets[i];
            if (!isEditable(t)) continue;
            total++;
            var p = pathOf(t);
            if (!p) { bad.push({ reason: 'path', tag: t.tagName, text: t.textContent.slice(0, 24) }); continue; }
            var node = resolvePath(doc.body, p);
            if (!node || node.tagName !== t.tagName) {
              bad.push({ reason: 'resolve', tag: t.tagName, text: t.textContent.slice(0, 24) });
              continue;
            }
            if (node.innerHTML !== t.innerHTML) {
              bad.push({ reason: 'text', tag: t.tagName, text: t.textContent.slice(0, 24) });
            }
          }
          var firstDiff = null;
          if (ser !== src) {
            var n = Math.min(ser.length, src.length), k = 0;
            while (k < n && ser.charCodeAt(k) === src.charCodeAt(k)) k++;
            firstDiff = { at: k, src: src.slice(Math.max(0, k - 30), k + 60), ser: ser.slice(Math.max(0, k - 30), k + 60) };
          }
          return { total: total, bad: bad, roundTrip: ser === src, lenSrc: src.length, lenSer: ser.length, firstDiff: firstDiff };
        });
    },
    residue: hasResidue,
    /* 개발·검증용 (편집 모드에서만) */
    dev: {
      begin: function (sel) {
        var n = typeof sel === 'string' ? document.querySelector(sel) : sel;
        if (!n) return false;
        beginEdit(n);
        return editingEl === n;
      },
      finish: finishEdit,
      dbl: function (sel) {
        var n = typeof sel === 'string' ? document.querySelector(sel) : sel;
        if (!n) return false;
        n.dispatchEvent(new MouseEvent('dblclick', { bubbles: true, cancelable: true, view: window }));
        return editingEl === n;
      },
      type: function (sel, html) {
        var n = typeof sel === 'string' ? document.querySelector(sel) : sel;
        if (!n) return false;
        if (editingEl) finishEdit();
        beginEdit(n);
        if (!editingEl) return false;
        n.innerHTML = html;
        finishEdit();
        return true;
      },
      source: function () {
        return fetch(FILE + '?t=' + Date.now(), { cache: 'no-store' }).then(function (r) { return r.text(); });
      },
      page: function () { return FILE; }
    }
  };
})();
