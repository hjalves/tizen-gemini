/* Gemini browser for Tizen 2.4 TVs (ES5). Pages are fetched through gemgate (js/gateway.js),
   parsed (js/gemtext.js) and drawn into #page; the remote moves a highlight between links
   and scrolls the page. */
(function (global) {
  'use strict';

  var U = global.U, Url = global.Url, S = global.SETTINGS, $ = U.$;
  var MAX_REDIRECTS = 5, MAX_HIST = 60, KEEP_DOCS = 20;

  var hist = [], pos = -1;          // back/forward list: { url, doc, scroll, sel }
  var req = null, loadingUrl = null;
  var links = [], sel = -1;         // focusable items on the page: { el, url | act }
  var view, page, scrollY = 0, anim = null;
  var lastBackAt = 0;

  /* ================= rendering ================= */

  function linkKind(url) {
    var sc = url ? Url.scheme(url) : '';
    if (sc === 'gemini' || sc === 'about') { return 'gemini'; }
    if (sc === 'http' || sc === 'https') { return 'web'; }
    return sc ? 'other' : 'invalid';
  }

  /* doc = { title, blocks, info, url } — blocks from Gemtext plus these extras:
       { t: 'act', text, act: fn }       an action, drawn like a button, focusable
       { t: 'img', src }                  an image
       { t: 'note' | 'err-title' | 'err-code' | 'fp', text } */
  function render(doc, base) {
    var frag = document.createDocumentFragment(), i, b, e, list = null, baseHost = Url.host(base);
    links = []; sel = -1;
    for (i = 0; i < doc.blocks.length; i++) {
      b = doc.blocks[i];
      if (b.t !== 'li') { list = null; }
      switch (b.t) {
        case 'text': frag.appendChild(U.el('p', null, b.text)); break;
        case 'blank': frag.appendChild(U.el('div', 'blank')); break;
        case 'h1': case 'h2': case 'h3':
          e = U.el(b.t, null, b.text); b.el = e; frag.appendChild(e); break;
        case 'li':
          if (!list) { list = U.el('ul'); frag.appendChild(list); }
          list.appendChild(U.el('li', null, b.text)); break;
        case 'quote': frag.appendChild(U.el('blockquote', null, b.text || ' ')); break;
        case 'pre':
          if (b.alt) { frag.appendChild(U.el('div', 'alt', b.alt)); }
          frag.appendChild(U.el('pre', b.wrap ? 'wrap' : null, b.lines.join('\n') || ' '));
          break;
        case 'link': frag.appendChild(linkEl(b, baseHost)); break;
        case 'act':
          e = U.el('div', 'link act');
          e.appendChild(U.el('span', 'mark', '▸'));
          e.appendChild(document.createTextNode(b.text));
          addFocusable(e, { act: b.act });
          frag.appendChild(e); break;
        case 'img':
          e = U.el('img', 'img'); e.src = b.src; frag.appendChild(e); break;
        default: frag.appendChild(U.el('div', b.t, b.text));
      }
    }
    U.clear(page);
    page.appendChild(frag);
    fitPre();
    // the bundled mono font may still be loading: measure again once it's there
    if (page.getElementsByTagName('pre').length) { clearTimeout(refit); refit = setTimeout(relayout, 800); }
  }
  var refit = null;

  function linkEl(b, baseHost) {
    var kind = linkKind(b.url), e = U.el('div', 'link' + (kind === 'gemini' ? '' : ' ' + kind)), h;
    e.appendChild(U.el('span', 'mark', kind === 'web' ? '↗' : '→'));
    e.appendChild(document.createTextNode(b.bare ? Url.pretty(b.text) : b.text));
    if (kind === 'gemini') {
      h = Url.host(b.url);
      if (h && h !== baseHost && !b.bare) { e.appendChild(U.el('span', 'where', h)); }
    } else {
      e.appendChild(U.el('span', 'badge', kind === 'invalid' ? 'invalid' : Url.scheme(b.url)));
    }
    addFocusable(e, { url: b.url, raw: b.raw });
    return e;
  }

  function addFocusable(e, item) {
    item.el = e;
    var idx = links.length;
    e.onclick = function () { select(idx); activate(); };   // mouse, on desktop
    links.push(item);
  }

  /* Wide preformatted blocks (ASCII art, tables): shrink the font until they fit. */
  function fitPre() {
    var pres = page.getElementsByTagName('pre'), i, p, w, cw, fs;
    for (i = 0; i < pres.length; i++) {
      p = pres[i];
      if (U.hasClass(p, 'wrap')) { continue; }
      w = p.scrollWidth; cw = p.clientWidth;
      if (w > cw + 2) {
        fs = parseFloat(global.getComputedStyle(p).fontSize);
        p.style.fontSize = Math.max(12, Math.floor(fs * (cw - 4) / w * 10) / 10) + 'px';
      }
    }
  }

  /* ================= scrolling and link focus ================= */

  function viewH() { return view.clientHeight; }
  function maxScroll() { return Math.max(0, page.offsetHeight - 300 - viewH()); }   // 400px bottom padding, keep 100px

  function scrollTo(y, animate) {
    y = Math.max(0, Math.min(maxScroll(), Math.round(y)));
    var from = view.scrollTop, t0 = U.now(), dur = 140;
    scrollY = y;
    if (anim) { clearTimeout(anim); anim = null; }
    if (!animate || Math.abs(y - from) < 4) { view.scrollTop = y; updateThumb(); return; }
    (function step() {
      var k = Math.min(1, (U.now() - t0) / dur);
      k = 1 - (1 - k) * (1 - k);
      view.scrollTop = from + (y - from) * k;
      if (k < 1) { anim = setTimeout(step, 16); } else { anim = null; }
    })();
    updateThumb();
  }

  function updateThumb() {
    var total = page.offsetHeight - 300, h = viewH(), sc = $('scroll'), th = $('thumb'), track = 856;
    if (total <= h + 4) { sc.style.display = 'none'; return; }
    sc.style.display = 'block';
    var tl = Math.max(40, Math.round(track * h / total));
    th.style.height = tl + 'px';
    th.style.top = Math.round((track - tl) * scrollY / Math.max(1, maxScroll())) + 'px';
  }

  function top(i) { return links[i].el.offsetTop; }
  function bottom(i) { return links[i].el.offsetTop + links[i].el.offsetHeight; }
  function visible(i) { return i >= 0 && i < links.length && top(i) >= scrollY - 2 && bottom(i) <= scrollY + viewH() + 2; }

  function select(i) {
    if (sel >= 0 && links[sel]) { U.removeClass(links[sel].el, 'sel'); }
    sel = i;
    if (sel >= 0 && links[sel]) { U.addClass(links[sel].el, 'sel'); }
    showStatus();
  }

  function ensureVisible(i, animate) {
    var m = 60, t = top(i), b = bottom(i), h = viewH();
    if (t < scrollY + m) { scrollTo(t - m, animate); }
    else if (b > scrollY + h - m) { scrollTo(Math.min(t - m, b - h + m), animate); }
  }

  function step() { return Math.round(viewH() * 0.45); }

  function moveDown() {
    var i, n = links.length, h = viewH();
    if (visible(sel)) { i = sel + 1; }
    else { for (i = 0; i < n && top(i) < scrollY; i++) {} }
    if (i < n && top(i) < scrollY + h + step()) { select(i); ensureVisible(i, true); return; }
    if (scrollY >= maxScroll()) { return; }
    scrollTo(scrollY + step(), true);
    if (!visible(sel)) { select(-1); }
  }

  function moveUp() {
    var i, h = viewH();
    if (visible(sel)) { i = sel - 1; }
    else { for (i = links.length - 1; i >= 0 && bottom(i) > scrollY + h; i--) {} }
    if (i >= 0 && bottom(i) > scrollY - step()) { select(i); ensureVisible(i, true); return; }
    if (scrollY <= 0) { return; }
    scrollTo(scrollY - step(), true);
    if (!visible(sel)) { select(-1); }
  }

  function pageBy(dir) {
    scrollTo(scrollY + dir * (viewH() - 90), true);
    if (!visible(sel)) { select(-1); }
  }

  /* ================= navigation ================= */

  function cur() { return pos >= 0 ? hist[pos] : null; }

  function saveState() {
    var c = cur();
    if (c) { c.scroll = scrollY; c.sel = sel; }
  }

  function setLoading(on, text) {
    U.toggleClass($('progress'), 'on', on);
    U.toggleClass(page, 'loading', on);
    if (on) { setStatusText(text || 'Loading…'); }
  }

  function stopLoading() {
    if (req) { req.abort(); req = null; }
    loadingUrl = null;
    setLoading(false);
  }

  /* Go to a URL. opts: trust, replace (reload in place), redirects, redirectedFrom, noHistory */
  function navigate(url, opts) {
    opts = opts || {};
    if (!url) { return; }
    if (Url.scheme(url) === 'about') { stopLoading(); commit(url, internalDoc(url), opts); return; }
    var kind = linkKind(url);
    if (kind === 'web') { openExternal(url); return; }
    if (kind !== 'gemini') { toast(kind === 'invalid' ? 'Invalid address: ' + url : Url.scheme(url) + ': links can’t be opened here.'); return; }
    url = Url.stripFragment(url);
    stopLoading();
    loadingUrl = url;
    setLoading(true, 'Loading ' + Url.host(url) + '…');
    req = global.Gateway.request(url, {
      trust: opts.trust,
      progress: function (n) { if (n > 20000) { setStatusText('Loading ' + Url.host(url) + '… ' + U.fmtBytes(n)); } }
    }, function (res) {
      req = null; loadingUrl = null;
      setLoading(false);
      handle(url, res, opts);
    });
  }

  function handle(url, res, opts) {
    var info = { url: url, res: res, redirectedFrom: opts.redirectedFrom };
    if (res.kind === 'network') {
      commit(url, errorDoc('Can’t reach the gateway', res.message +
        '\nCheck that the router (' + S.gateway.replace(/^\w+:\/\/([^\/]+).*$/, '$1') + ') is on.', [retryAct(url)], info), opts);
      return;
    }
    if (res.kind === 'gateway') { commit(url, gatewayErrorDoc(url, res, info), opts); return; }
    var st = res.status, cls = Math.floor(st / 10);
    if (cls === 1) { askInput(url, res.meta, st === 11); return; }
    if (cls === 3) {
      var target = Url.resolve(res.meta, url), n = (opts.redirects || 0) + 1;
      if (!target) { commit(url, errorDoc('Invalid redirect', 'The server redirected to “' + res.meta + '”.', [], info), opts); return; }
      if (linkKind(target) !== 'gemini') {
        commit(url, errorDoc('Redirect outside Gemini', 'The server redirected to ' + target,
          [{ t: 'link', url: target, text: target, bare: true }], info), opts);
        return;
      }
      if (n > MAX_REDIRECTS) { commit(url, errorDoc('Too many redirects', 'Stopped after ' + MAX_REDIRECTS + ' redirects; the last one pointed to ' + target, [], info), opts); return; }
      navigate(target, { redirects: n, redirectedFrom: opts.redirectedFrom || url, replace: opts.replace });
      return;
    }
    if (cls === 2) { commit(url, bodyDoc(url, res, info), opts); return; }
    if (cls === 6) { identityDoc(url, res, info, function (doc) { commit(url, doc, opts); }); return; }
    var kind = cls === 5 ? 'Permanent failure' : cls === 4 ? 'Temporary failure' : 'Unexpected answer';
    var names = { 40: '', 41: 'server unavailable', 42: 'CGI error', 43: 'proxy error', 44: 'slow down', 51: 'not found', 52: 'gone',
                  53: 'proxy request refused', 59: 'bad request' };
    commit(url, errorDoc(kind + (names[st] ? ': ' + names[st] : ''), res.meta || 'The server gave no explanation.',
      cls === 4 ? [retryAct(url)] : [], info, st), opts);
  }

  function commit(url, doc, opts) {
    doc.url = url;
    saveState();
    if (opts.replace && cur()) {
      hist[pos] = { url: url, doc: doc, scroll: opts.keepScroll ? cur().scroll : 0, sel: -1 };
    } else {
      var dropped = hist.splice(pos + 1);
      dropDocs(dropped);
      hist.push({ url: url, doc: doc, scroll: 0, sel: -1 });
      if (hist.length > MAX_HIST) { dropDocs(hist.splice(0, hist.length - MAX_HIST)); }
      pos = hist.length - 1;
      if (hist.length > KEEP_DOCS && hist[hist.length - KEEP_DOCS - 1].doc) { dropDocs([hist[hist.length - KEEP_DOCS - 1]]); }
    }
    show(hist[pos], true);
    if (doc.info && doc.info.res && doc.info.res.kind === 'gemini' && Math.floor(doc.info.res.status / 10) === 2) {
      remember(url, doc.title);
      // Saved for the next start only once the page has survived being drawn for a while: a page
      // that crashes the TV's renderer must not be reopened on every start.
      clearTimeout(saveLast);
      saveLast = setTimeout(function () { if (cur() && cur().url === url) { U.store.set('last', url); } }, 4000);
    }
  }

  var saveLast = null;

  function dropDocs(list) {
    for (var i = 0; i < list.length; i++) {
      var d = list[i].doc;
      if (d && d.blobUrl) { try { (global.URL || global.webkitURL).revokeObjectURL(d.blobUrl); } catch (e) {} }
      list[i].doc = null;
    }
  }

  /* Draw a history entry. fresh: newly loaded (pick the first link in view). */
  function show(entry, fresh) {
    var doc = entry.doc;
    if (!doc) { navigate(entry.url, { replace: true, keepScroll: true }); return; }
    if (doc.internal && !fresh) { doc = entry.doc = internalDoc(entry.url); doc.url = entry.url; }
    closeDialog();
    render(doc, entry.url);
    view.scrollTop = 0; scrollY = 0;
    scrollTo(entry.scroll || 0, false);
    if (!fresh && entry.sel >= 0 && entry.sel < links.length) { select(entry.sel); if (!visible(sel)) { ensureVisible(sel, false); } }
    else if (links.length && visible(0)) { select(0); }
    else { select(-1); }
    U.text($('title'), doc.title || Url.fileName(entry.url) || Url.host(entry.url) || entry.url);
    U.text($('addr'), Url.scheme(entry.url) === 'about' ? '' : Url.pretty(entry.url));
    updateYellow();
    showStatus();
  }

  function back() {
    if (loadingUrl) { stopLoading(); showStatus(); return; }
    if (pos <= 0) {
      if (U.now() - lastBackAt < 2500) { exitApp(); return; }
      lastBackAt = U.now();
      toast('Press Back again to leave');
      return;
    }
    saveState(); pos--; show(hist[pos], false);
  }

  function forward() {
    if (pos < hist.length - 1) { saveState(); pos++; show(hist[pos], false); }
  }

  function reload() {
    var c = cur();
    if (!c) { navigate(S.home); return; }
    saveState();
    navigate(c.url, { replace: true, keepScroll: true });
  }

  function activate() {
    if (sel < 0 || !links[sel]) { return; }
    var it = links[sel];
    if (it.act) { it.act(); return; }
    if (!it.url) { toast('This link’s address is invalid: ' + it.raw); return; }
    navigate(it.url);
  }

  /* http(s) links: hand them to the TV's own web browser. */
  function openExternal(url) {
    var t = global.tizen;
    if (!t || !t.application || !t.ApplicationControl) { toast('Web link: ' + url); return; }
    var ac = new t.ApplicationControl('http://tizen.org/appcontrol/operation/view', url, null, null, null);
    try {
      t.application.launchAppControl(ac, 'org.tizen.browser', function () {}, function (e) {
        try { t.application.launchAppControl(ac, null, function () {}, function (e2) { toast('Can’t open the web browser: ' + (e2.message || e2.name)); }); }
        catch (x) { toast('Can’t open the web browser: ' + (x.message || x)); }
      });
      toast('Opening in the web browser…');
    } catch (e) { toast('Can’t open the web browser: ' + (e.message || e)); }
  }

  /* ================= documents ================= */

  function retryAct(url) { return { t: 'act', text: 'Try again', act: function () { navigate(url, { replace: true }); } }; }

  function errorDoc(title, text, extra, info, code) {
    var blocks = [{ t: 'err-title', text: title }];
    String(text).split('\n').forEach(function (l) { blocks.push({ t: 'text', text: l }); });
    blocks.push({ t: 'blank' });
    blocks = blocks.concat(extra || []);
    if (code) { blocks.push({ t: 'err-code', text: 'Gemini status ' + code }); }
    return { title: title, blocks: blocks, info: info, error: true };
  }

  var GW_TITLES = { 'bad-url': 'Invalid address', 'bad-request': 'Invalid request', dns: 'Unknown host', connect: 'Can’t connect',
    timeout: 'Timed out', tls: 'Secure connection failed', 'blocked-address': 'Local address refused',
    'bad-response': 'Invalid response', 'too-big': 'File too large' };

  function gatewayErrorDoc(url, res, info) {
    if (res.error === 'cert-changed') {
      return errorDoc('The site’s certificate has changed',
        'This site presented a different certificate from the one stored on your first visit. Sites do renew their certificates, but it could also mean that someone is intercepting the connection.',
        [{ t: 'fp', text: 'Stored:     ' + (res.certKnown || '?') }, { t: 'fp', text: 'Presented: ' + (res.cert || '?') }, { t: 'blank' },
         { t: 'act', text: 'Trust the new certificate', act: function () { navigate(url, { trust: res.cert, replace: true }); } }], info);
    }
    var extra = [];
    if (res.error === 'dns' || res.error === 'connect' || res.error === 'timeout' || res.error === 'tls') { extra.push(retryAct(url)); }
    var d = errorDoc(GW_TITLES[res.error] || 'Gateway error', res.text || ('HTTP ' + res.httpStatus), extra, info);
    d.blocks.push({ t: 'err-code', text: 'Gateway: ' + res.error + (res.detail ? ' (' + res.detail + ')' : '') });
    return d;
  }

  function bodyDoc(url, res, info) {
    var d;
    if (res.skipped) {
      return { title: Url.fileName(url) || 'File', info: info, blocks: [
        { t: 'err-title', text: Url.fileName(url) || 'File' },
        { t: 'text', text: 'This is a ' + res.mime + ' file, which this browser can’t show.' }] };
    }
    if (/^image\//.test(res.mime)) {
      var URLc = global.URL || global.webkitURL, src;
      try { src = URLc.createObjectURL(new Blob([res.bytes], { type: res.mime })); } catch (e) { src = global.Gateway.url(url); }
      d = { title: Url.fileName(url) || 'Image', info: info, blobUrl: src, blocks: [{ t: 'img', src: src },
        { t: 'note', text: res.mime + ' · ' + U.fmtBytes(res.bytes.length) }] };
      return d;
    }
    var text = global.Gateway.decode(res.bytes, res.charset);
    d = res.mime === 'text/gemini' ? global.Gemtext.parse(text, url) : global.Gemtext.plain(text);
    d.info = info;
    if (!d.blocks.length) { d.blocks.push({ t: 'note', text: '(This page is empty.)' }); }
    return d;
  }

  /* 60–62: the site wants a client certificate. Offer to make one (kept on the router by
     gemgate) or use an existing one. */
  function identityDoc(url, res, info, cb) {
    var titles = { 60: 'This site asks for an identity', 61: 'This identity isn’t authorised here', 62: 'This identity wasn’t accepted' };
    global.Gateway.identities({ action: 'identities' }, false, function (err, j) {
      var ids = (j && j.identities) || [], blocks = [], i, site = Url.siteOf(url);
      blocks.push({ t: 'err-title', text: titles[res.status] || 'Identity required' });
      if (res.meta) { blocks.push({ t: 'quote', text: res.meta }); }
      blocks.push({ t: 'text', text: 'Gemini sites recognise visitors by a client certificate (an “identity”), which they use for logging in, posting or keeping settings. Identities are made and kept by the gateway on the router, and sent automatically to the addresses they’re used for.' });
      blocks.push({ t: 'blank' });
      if (res.identity) {
        blocks.push({ t: 'note', text: 'The identity “' + res.identity + '” was sent.' });
        blocks.push({ t: 'act', text: 'Stop using “' + res.identity + '” here', act: function () {
          idCall({ action: 'unbind', scope: 'gemini://' + longestScope(ids, url) }, url);
        } });
      }
      blocks.push({ t: 'act', text: 'Create a new identity for ' + Url.pretty(site), act: function () { newIdentity(url, site); } });
      if (Url.dirOf(url) !== site) {
        blocks.push({ t: 'act', text: 'Create a new identity for ' + Url.pretty(Url.dirOf(url)) + ' only', act: function () { newIdentity(url, Url.dirOf(url)); } });
      }
      for (i = 0; i < ids.length; i++) {
        if (ids[i].name === res.identity) { continue; }
        (function (id) {
          blocks.push({ t: 'act', text: 'Use “' + id.name + '” for ' + Url.pretty(site), act: function () {
            idCall({ action: 'bind', name: id.name, scope: site }, url);
          } });
        })(ids[i]);
      }
      if (err) { blocks.push({ t: 'note', text: 'Couldn’t list identities: ' + err.message }); }
      blocks.push({ t: 'err-code', text: 'Gemini status ' + res.status });
      cb({ title: titles[res.status] || 'Identity required', blocks: blocks, info: info, error: true });
    });
  }

  function longestScope(ids, url) {
    var sc = Url.scopeOf(url), best = '', i, j, s;
    for (i = 0; i < ids.length; i++) {
      for (j = 0; j < ids[i].scopes.length; j++) {
        s = ids[i].scopes[j];
        if (sc.indexOf(s) === 0 && s.length > best.length) { best = s; }
      }
    }
    return best || Url.scopeOf(Url.siteOf(url));
  }

  /* Run an identity change, then reload url (or the current page). */
  function idCall(params, url) {
    setLoading(true, 'Talking to the gateway…');
    global.Gateway.identities(params, true, function (err) {
      setLoading(false);
      if (err) { toast(err.message); showStatus(); return; }
      if (url) { navigate(url, { replace: true }); } else { reload(); }
    });
  }

  function newIdentity(url, scope) {
    var guess = (Url.host(url).split('.').filter(function (p) { return p !== 'www'; })[0] || 'me').replace(/[^A-Za-z0-9_.\-]/g, '').slice(0, 32);
    inputDialog({
      title: 'New identity', text: 'Sites see this name (the certificate’s name). Letters, digits, - _ and . only.\nIt will be used for ' + Url.pretty(scope),
      value: guess, button: 'Create and use',
      submit: function (name) {
        name = U.trim(name);
        if (!/^[A-Za-z0-9_.\-]{1,32}$/.test(name)) { toast('Use 1–32 letters, digits, - _ or .'); return false; }
        idCall({ action: 'new', name: name, scope: scope }, url);
        return true;
      }
    });
  }

  /* ---------- internal pages: about:bookmarks, about:history, about:identities, about:help ---------- */

  function internalDoc(url) {
    var what = url.replace(/^about:/, ''), d;
    if (what === 'bookmarks') { d = bookmarksDoc(); }
    else if (what === 'history') { d = historyDoc(); }
    else if (what === 'identities') { d = identitiesDoc(); }
    else { d = helpDoc(); }
    d.internal = true;
    return d;
  }

  function bookmarks() { return U.store.get('bookmarks', null) || S.bookmarks.slice(); }

  function bookmarksDoc() {
    var bm = bookmarks(), blocks = [{ t: 'h1', text: 'Bookmarks' }], i;
    blocks.push({ t: 'note', text: 'Yellow on any page adds it here or removes it. Here, Red removes the highlighted bookmark.' });
    blocks.push({ t: 'blank' });
    for (i = 0; i < bm.length; i++) { blocks.push({ t: 'link', url: bm[i].url, text: bm[i].title || Url.pretty(bm[i].url), bm: true }); }
    if (!bm.length) { blocks.push({ t: 'text', text: 'No bookmarks yet.' }); }
    return { title: 'Bookmarks', blocks: blocks };
  }

  function historyDoc() {
    var v = U.store.get('visits', []), blocks = [{ t: 'h1', text: 'History' }], i, day, lastDay = '';
    if (!v.length) { blocks.push({ t: 'text', text: 'Nothing visited yet.' }); }
    for (i = 0; i < v.length; i++) {
      day = U.fmtDate(v[i].t / 1000);
      if (day !== lastDay) { blocks.push({ t: 'h2', text: day === U.fmtDate(U.now() / 1000) ? 'Today' : day }); lastDay = day; }
      blocks.push({ t: 'link', url: v[i].url, text: v[i].title ? v[i].title + ' — ' + Url.pretty(v[i].url).replace(/^gemini:\/\//, '') : v[i].url, bare: !v[i].title });
    }
    if (v.length) {
      blocks.push({ t: 'blank' });
      blocks.push({ t: 'act', text: 'Clear history', act: function () {
        confirmDialog('Clear history?', 'The list of visited pages is deleted. Bookmarks stay.', 'Clear', function () {
          U.store.set('visits', []); reload();
        });
      } });
    }
    return { title: 'History', blocks: blocks };
  }

  function remember(url, title) {
    var v = U.store.get('visits', []), i;
    for (i = v.length - 1; i >= 0; i--) { if (v[i].url === url) { v.splice(i, 1); } }
    v.unshift({ url: url, title: title || '', t: U.now() });
    if (v.length > 200) { v.length = 200; }
    U.store.set('visits', v);
  }

  var idCache = null;
  function identitiesDoc() {
    var blocks = [{ t: 'h1', text: 'Identities' }], c = hist[pos] && Url.scheme(hist[pos].url) === 'gemini' ? hist[pos].url : null, i, j;
    // the page before this one is the "current site"
    for (i = pos; i >= 0 && !c; i--) { if (hist[i] && Url.scheme(hist[i].url) === 'gemini') { c = hist[i].url; } }
    blocks.push({ t: 'text', text: 'Client certificates that sites use to recognise you. They’re kept on the router and used by every device on the network that browses through it. A site knows an identity only by its fingerprint: a deleted one can’t be brought back.' });
    if (!idCache) {
      blocks.push({ t: 'note', text: 'Loading…' });
      global.Gateway.identities({ action: 'identities' }, false, function (err, j) {
        idCache = err ? { error: err.message } : j;
        if (hist[pos] && hist[pos].url === 'about:identities') { reload(); }
        idCache = null;
      });
      return { title: 'Identities', blocks: blocks };
    }
    if (idCache.error) { blocks.push({ t: 'err-title', text: 'Can’t list identities' }); blocks.push({ t: 'text', text: idCache.error }); return { title: 'Identities', blocks: blocks }; }
    var ids = idCache.identities || [];
    if (!ids.length) { blocks.push({ t: 'blank' }); blocks.push({ t: 'text', text: 'No identities yet. When a site asks for one, you can create it there.' }); }
    for (i = 0; i < ids.length; i++) {
      (function (id) {
        blocks.push({ t: 'h2', text: id.name });
        blocks.push({ t: 'fp', text: 'SHA-256 ' + id.fingerprint + ' · created ' + U.fmtDate(id.created) });
        if (!id.scopes.length) { blocks.push({ t: 'note', text: 'Not used for any address.' }); }
        for (j = 0; j < id.scopes.length; j++) {
          (function (s) {
            blocks.push({ t: 'act', text: 'Stop using it for ' + Url.showScope(s), act: function () { idCall({ action: 'unbind', scope: 'gemini://' + s }); } });
          })(id.scopes[j]);
        }
        if (c && id.scopes.indexOf(Url.scopeOf(Url.siteOf(c))) < 0) {
          blocks.push({ t: 'act', text: 'Use it for ' + Url.pretty(Url.siteOf(c)), act: function () { idCall({ action: 'bind', name: id.name, scope: Url.siteOf(c) }); } });
        }
        blocks.push({ t: 'act', text: 'Delete “' + id.name + '”', act: function () {
          confirmDialog('Delete “' + id.name + '”?', 'Sites that know this identity won’t recognise you any more. This can’t be undone.', 'Delete', function () {
            idCall({ action: 'delete', name: id.name });
          });
        } });
      })(ids[i]);
    }
    return { title: 'Identities', blocks: blocks };
  }

  function helpDoc() {
    var b = [{ t: 'h1', text: 'Using the remote' }], keys = [
      ['▲ ▼', 'Move between links; scroll where there are none'],
      ['◀ ▶ or CH − / CH +', 'Previous / next screenful'],
      ['OK', 'Follow the highlighted link'],
      ['Back', 'Previous page (twice on the first page: leave)'],
      ['◀◀ / ▶▶', 'Back / forward'],
      ['Red', 'Type an address, or words to search for'],
      ['Green', 'Bookmarks'],
      ['Yellow', 'Bookmark this page, or remove its bookmark'],
      ['Blue', 'Reload'],
      ['Info', 'Menu: home, history, identities, page info, theme, text size'],
      ['Guide', 'Contents: jump to a heading on this page']];
    keys.forEach(function (k) { b.push({ t: 'li', text: k[0] + ' — ' + k[1] }); });
    b.push({ t: 'h2', text: 'About' });
    b.push({ t: 'text', text: 'Gemini is a small, text-centred alternative to the web. This TV can’t make Gemini’s TLS connections itself, so pages are fetched through the gateway on the router (' + S.gateway + '), which also keeps the sites’ certificates (trust on first use) and your identities.' });
    b.push({ t: 'blank' });
    b.push({ t: 'link', url: 'gemini://geminiprotocol.net/docs/', text: 'Gemini documentation' });
    b.push({ t: 'link', url: 'gemini://geminiprotocol.net/docs/gemtext.gmi', text: 'A quick introduction to gemtext' });
    return { title: 'Help', blocks: b };
  }

  /* ================= bookmarks (Yellow) ================= */

  function bookmarkIndex(url) {
    var bm = bookmarks(), i;
    for (i = 0; i < bm.length; i++) { if (bm[i].url === url) { return i; } }
    return -1;
  }

  function toggleBookmark() {
    var c = cur();
    if (!c || Url.scheme(c.url) !== 'gemini') { toast('Only Gemini pages can be bookmarked.'); return; }
    var bm = bookmarks(), i = bookmarkIndex(c.url);
    if (i >= 0) { bm.splice(i, 1); toast('Bookmark removed'); }
    else { bm.push({ url: c.url, title: (c.doc && c.doc.title) || Url.pretty(c.url) }); toast('Bookmarked: ' + ((c.doc && c.doc.title) || Url.pretty(c.url))); }
    U.store.set('bookmarks', bm);
    updateYellow();
  }

  function removeSelectedBookmark() {
    if (sel < 0 || !links[sel] || !links[sel].url) { return; }
    var bm = bookmarks(), i = bookmarkIndex(links[sel].url), keepSel = sel, keepScroll = scrollY;
    if (i < 0) { return; }
    var gone = bm.splice(i, 1)[0];
    U.store.set('bookmarks', bm);
    reload();
    scrollTo(keepScroll, false);
    if (links.length) { select(Math.min(keepSel, links.length - 1)); ensureVisible(sel, false); }
    toast('Removed: ' + (gone.title || gone.url));
  }

  function updateYellow() {
    var c = cur(), on = c && bookmarkIndex(c.url) >= 0;
    U.text($('key-yellow').getElementsByTagName('b')[0], on ? 'Unbookmark' : 'Bookmark');
  }

  /* ================= dialogs ================= */

  var dlg = null;   // { items, sel, onCancel, onMove }

  /* opts: title, text, hint, items [{ label, sub, act, input:{value,type,placeholder}, submit, check, swatch, indent }], sel, onCancel, onMove */
  function openDialog(opts) {
    var d = $('dialog'), list = d.querySelector('.items'), i, it, e, s;
    closeDialog();
    U.text(d.querySelector('.d-title'), opts.title || '');
    U.text(d.querySelector('.d-text'), opts.text || '');
    U.text(d.querySelector('.d-hint'), opts.hint || '');
    U.clear(list);
    for (i = 0; i < opts.items.length; i++) {
      it = opts.items[i];
      e = U.el('div', 'item' + (it.indent ? ' indent' + it.indent : ''));
      if (it.swatch) { s = U.el('span', 'swatch'); s.style.background = it.swatch; e.appendChild(s); }
      e.appendChild(document.createTextNode(it.label || ''));
      if (it.sub) { e.appendChild(U.el('span', 'sub', it.sub)); }
      if (it.check) { e.appendChild(U.el('span', 'check', '✓')); }
      if (it.input) {
        it.inp = document.createElement('input');
        it.inp.type = it.input.type || 'text';
        it.inp.value = it.input.value || '';
        it.inp.setAttribute('autocomplete', 'off');
        it.inp.setAttribute('autocorrect', 'off');
        it.inp.setAttribute('autocapitalize', 'off');
        it.inp.setAttribute('spellcheck', 'false');
        if (it.input.placeholder) { it.inp.placeholder = it.input.placeholder; }
        e.appendChild(it.inp);
      }
      it.el = e;
      (function (idx) { e.onclick = function () { dlgSelect(idx); dlgActivate(); }; })(i);
      list.appendChild(e);
    }
    dlg = { items: opts.items, sel: -1, onCancel: opts.onCancel, onMove: opts.onMove, list: list };
    U.addClass($('shade'), 'on'); U.addClass(d, 'on');
    // centre vertically
    d.style.top = Math.max(40, Math.round((1080 - d.offsetHeight) / 2)) + 'px';
    dlgSelect(Math.max(0, Math.min(opts.sel || 0, opts.items.length - 1)), true);
    return dlg;
  }

  function closeDialog() {
    if (!dlg) { return; }
    var a = document.activeElement;
    if (a && a.tagName === 'INPUT') { a.blur(); }
    dlg = null;
    U.removeClass($('shade'), 'on'); U.removeClass($('dialog'), 'on');
  }

  function dlgSelect(i, quiet) {
    if (!dlg || i < 0 || i >= dlg.items.length) { return; }
    if (dlg.sel >= 0) { U.removeClass(dlg.items[dlg.sel].el, 'sel'); }
    dlg.sel = i;
    var e = dlg.items[i].el, l = dlg.list;
    U.addClass(e, 'sel');
    if (e.offsetTop < l.scrollTop) { l.scrollTop = e.offsetTop; }
    else if (e.offsetTop + e.offsetHeight > l.scrollTop + l.clientHeight) { l.scrollTop = e.offsetTop + e.offsetHeight - l.clientHeight; }
    if (!quiet && dlg.onMove) { dlg.onMove(dlg.items[i], i); }
  }

  function dlgActivate() {
    var it = dlg.items[dlg.sel];
    if (it.inp) { it.inp.focus(); return; }           // opens the TV's on-screen keyboard
    if (it.act) { it.act(it); }
  }

  function onKeyDialog(k) {
    switch (k) {
      case 'UP': dlgSelect(dlg.sel - 1); return;
      case 'DOWN': dlgSelect(dlg.sel + 1); return;
      case 'CH_UP': dlgSelect(Math.max(0, dlg.sel - 8)); return;
      case 'CH_DOWN': dlgSelect(Math.min(dlg.items.length - 1, dlg.sel + 8)); return;
      case 'ENTER': dlgActivate(); return;
      case 'RETURN': case 'INFO': case 'GUIDE': {
        var cb = dlg.onCancel; closeDialog(); if (cb) { cb(); } return;
      }
      default: return;
    }
  }

  /* Keys while a text box has focus (the on-screen keyboard is up). */
  function onKeyInput(ev, k) {
    var it = dlg && dlg.items[dlg.sel];
    if (k === 'IME_DONE' || (k === 'ENTER' && ev.keyCode === 13 && !global.tizen)) {
      ev.preventDefault();
      document.activeElement.blur();
      if (it && it.submit) { it.submit(it.inp.value); }
      return;
    }
    if (k === 'IME_CANCEL' || k === 'RETURN' && ev.keyCode !== 8) {
      ev.preventDefault();
      document.activeElement.blur();
    }
    // everything else goes to the text box
  }

  /* A dialog with one text box. opts: title, text, value, button, type, submit(value) → false keeps it open, extra items */
  function inputDialog(opts) {
    var items = [], box;
    function go(v) { if (opts.submit(v) !== false) { if (dlg && dlg.items === items) { closeDialog(); } } }
    box = { label: '', input: { value: opts.value || '', type: opts.type, placeholder: opts.placeholder }, submit: go };
    items.push(box);
    items.push({ label: opts.button || 'OK', act: function () { go(box.inp.value); } });
    if (opts.extra) { items = items.concat(opts.extra); }
    openDialog({ title: opts.title, text: opts.text, items: items, hint: opts.hint || 'OK on the box opens the keyboard. Back closes.', onCancel: opts.onCancel });
    if (opts.autoFocus !== false) { setTimeout(function () { if (dlg && dlg.items === items) { box.inp.focus(); } }, 50); }
  }

  function confirmDialog(title, text, yes, cb) {
    openDialog({ title: title, text: text, items: [{ label: 'Cancel', act: closeDialog }, { label: yes, act: function () { closeDialog(); cb(); } }] });
  }

  /* 10/11: the server asks for text; the answer goes in the URL's query. */
  function askInput(url, prompt, sensitive) {
    var c = cur();
    if (!c) { commit(url, { title: Url.host(url), blocks: [{ t: 'quote', text: prompt }, { t: 'act', text: 'Answer…', act: function () { askInput(url, prompt, sensitive); } }] }, {}); }
    setStatusText(Url.host(url) + ' asks for ' + (sensitive ? 'sensitive input' : 'input'));
    inputDialog({
      title: prompt || 'Input requested', text: Url.pretty(url), type: sensitive ? 'password' : 'text', button: 'Send',
      submit: function (v) { navigate(Url.withQuery(url, v)); return true; },
      onCancel: showStatus
    });
  }

  /* Red: address box. Words that don't look like an address are searched. */
  function addressDialog() {
    var c = cur(), v = U.store.get('visits', []), extra = [], i, val = c && Url.scheme(c.url) === 'gemini' ? Url.pretty(c.url) : '';
    extra.push({ label: 'Home', sub: Url.pretty(S.home), act: function () { closeDialog(); navigate(S.home); } });
    for (i = 0; i < v.length && extra.length < 9; i++) {
      if (c && v[i].url === c.url) { continue; }
      (function (u) { extra.push({ label: u.title || Url.pretty(u.url), sub: Url.pretty(u.url), act: function () { closeDialog(); navigate(u.url); } }); })(v[i]);
    }
    inputDialog({
      title: 'Go to', text: 'An address (gemini:// can be left out), or words to search for with Kennedy.',
      value: val, button: 'Go', extra: extra, autoFocus: false,
      submit: function (s) {
        s = U.trim(s);
        if (!s) { return false; }
        if (Url.looksLikeUrl(s)) {
          var u = Url.normalize(s);
          if (!u) { toast('That isn’t a valid address.'); return false; }
          navigate(u);
        } else {
          navigate(Url.withQuery(S.search, s));
        }
        return true;
      }
    });
  }

  /* Info: menu */
  function menuDialog(atLabel) {
    var items = [
      { label: 'Home', sub: Url.pretty(S.home), act: function () { closeDialog(); navigate(S.home); } },
      { label: 'Bookmarks', act: function () { closeDialog(); navigate('about:bookmarks'); } },
      { label: 'History', act: function () { closeDialog(); navigate('about:history'); } },
      { label: 'Identities', sub: 'Client certificates kept on the router', act: function () { closeDialog(); navigate('about:identities'); } },
      { label: 'Page information', act: function () { pageInfoDialog(); } },
      { label: 'Theme', sub: global.Themes.byId(global.Themes.current).name, act: function () { themeDialog(); } },
      { label: 'Text size', sub: SIZES[textSize()], act: function () { sizeDialog(); } },
      { label: 'Keys and help', act: function () { closeDialog(); navigate('about:help'); } }
    ];
    if (pos < hist.length - 1) { items.splice(1, 0, { label: 'Forward', sub: hist[pos + 1].doc && hist[pos + 1].doc.title || Url.pretty(hist[pos + 1].url), act: function () { closeDialog(); forward(); } }); }
    var at = 0;
    items.forEach(function (it, i) { if (it.label === atLabel) { at = i; } });
    openDialog({ title: 'Menu', items: items, sel: at });
  }

  function pageInfoDialog() {
    var c = cur(), lines = [], info = c && c.doc && c.doc.info, r = info && info.res;
    if (!c) { return; }
    lines.push(Url.pretty(c.url));
    if (r && r.kind === 'gemini') {
      lines.push('Status ' + r.status + (r.meta ? ' · ' + r.meta : ''));
      if (r.bytes) { lines.push('Size ' + U.fmtBytes(r.bytes.length) + ' · loaded in ' + (r.ms / 1000).toFixed(1) + ' s'); }
      if (r.cert) { lines.push('Certificate SHA-256 (' + ({ 'new': 'stored on this visit', known: 'as stored', replaced: 'replaced on this visit' }[r.certStatus] || r.certStatus) + '):\n' + r.cert.replace(/(.{32})/g, '$1 ')); }
      lines.push(r.identity ? 'Identity sent: ' + r.identity : 'No identity sent');
    } else if (r && r.kind === 'gateway') {
      lines.push('Gateway error: ' + r.error);
    }
    if (info && info.redirectedFrom) { lines.push('Redirected from ' + Url.pretty(info.redirectedFrom)); }
    openDialog({ title: 'Page information', text: lines.join('\n'), items: [{ label: 'Close', act: closeDialog }], onCancel: function () { menuDialog('Page information'); } });
  }

  function themeDialog() {
    var list = global.Themes.list, items = [], orig = global.Themes.current, i, at = 0;
    for (i = 0; i < list.length; i++) {
      if (list[i].id === orig) { at = i; }
      (function (t) {
        items.push({ label: t.name, swatch: t.sel, check: t.id === orig, id: t.id, act: function () {
          U.store.set('theme', t.id); closeDialog(); toast('Theme: ' + t.name);
        } });
      })(list[i]);
    }
    openDialog({ title: 'Theme', items: items, sel: at, hint: '▲▼ preview · OK keeps it · Back cancels',
      onMove: function (it) { global.Themes.apply(it.id); },
      onCancel: function () { global.Themes.apply(orig); menuDialog('Theme'); } });
  }

  var SIZES = { s: 'Small', m: 'Medium', l: 'Large', xl: 'Extra large' };
  function textSize() { return U.store.get('textSize', null) || S.textSize || 'm'; }
  function applySize(s) { document.body.className = 'size-' + s; }

  function sizeDialog() {
    var orig = textSize(), keys = ['s', 'm', 'l', 'xl'], items = [], at = 1;
    keys.forEach(function (k, i) {
      if (k === orig) { at = i; }
      items.push({ label: SIZES[k], check: k === orig, id: k, act: function () { U.store.set('textSize', k); closeDialog(); relayout(); } });
    });
    openDialog({ title: 'Text size', items: items, sel: at, hint: '▲▼ preview · OK keeps it · Back cancels',
      onMove: function (it) { applySize(it.id); fitPreReset(); },
      onCancel: function () { applySize(orig); relayout(); menuDialog('Text size'); } });
  }

  function fitPreReset() {
    var pres = page.getElementsByTagName('pre'), i;
    for (i = 0; i < pres.length; i++) { pres[i].style.fontSize = ''; }
    fitPre();
  }
  function relayout() {
    fitPreReset();
    scrollTo(scrollY, false);
    if (sel >= 0) { ensureVisible(sel, false); }
  }

  /* Guide: headings of this page */
  function contentsDialog() {
    var c = cur(), blocks = c && c.doc ? c.doc.blocks : [], items = [], i, b, at = 0;
    for (i = 0; i < blocks.length; i++) {
      b = blocks[i];
      if ((b.t === 'h1' || b.t === 'h2' || b.t === 'h3') && b.el && U.trim(b.text)) {
        if (b.el.offsetTop <= scrollY + 80) { at = items.length; }
        (function (el) {
          items.push({ label: b.text, indent: +b.t.charAt(1) - 1, act: function () {
            closeDialog();
            scrollTo(el.offsetTop - 30, false);
            var j; for (j = 0; j < links.length && top(j) < el.offsetTop; j++) {}
            select(visible(j) ? j : -1);
          } });
        })(b.el);
      }
    }
    if (!items.length) { toast('This page has no headings.'); return; }
    items.unshift({ label: 'Top of the page', act: function () { closeDialog(); scrollTo(0, false); select(links.length && visible(0) ? 0 : -1); } });
    openDialog({ title: 'Contents', items: items, sel: at + (scrollY > 0 ? 1 : 0) });
  }

  /* ================= status, toast, clock ================= */

  function setStatusText(s) { U.text($('status'), s); }

  function showStatus() {
    if (loadingUrl) { return; }
    var c = cur(), it = sel >= 0 && links[sel];
    if (it && it.url) { setStatusText(Url.pretty(it.url)); return; }
    if (it && it.act) { setStatusText(''); return; }
    var r = c && c.doc && c.doc.info && c.doc.info.res, parts = [];
    if (r && r.kind === 'gemini') {
      if (r.bytes) { parts.push(U.fmtBytes(r.bytes.length)); }
      parts.push((r.ms / 1000).toFixed(1) + ' s');
      if (r.certStatus === 'new') { parts.push('certificate stored'); }
      if (r.certStatus === 'replaced') { parts.push('certificate replaced'); }
      if (r.identity) { parts.push('as ' + r.identity); }
    }
    setStatusText(parts.join(' · '));
  }

  var toastTimer = null;
  function toast(msg) {
    var t = $('toast');
    U.text(t, msg); U.addClass(t, 'on');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(function () { U.removeClass(t, 'on'); }, 3000);
  }

  function tick() {
    var d = new Date();
    U.text($('clock'), U.pad2(d.getHours()) + ':' + U.pad2(d.getMinutes()));
  }

  function exitApp() {
    try { global.tizen.application.getCurrentApplication().exit(); } catch (e) { toast('Leaving only works on the TV'); }
  }

  /* ================= keys ================= */

  function onKey(ev) {
    var k = U.keyName(ev), a = document.activeElement;
    if (a && a.tagName === 'INPUT') { onKeyInput(ev, k); return; }
    if (k === null) { return; }
    ev.preventDefault();
    if (dlg) { onKeyDialog(k); return; }
    switch (k) {
      case 'DOWN': moveDown(); return;
      case 'UP': moveUp(); return;
      case 'RIGHT': case 'CH_DOWN': pageBy(1); return;
      case 'LEFT': case 'CH_UP': pageBy(-1); return;
      case 'ENTER': activate(); return;
      case 'RETURN': case 'REWIND': back(); return;
      case 'FF': forward(); return;
      case 'RED':
        if (cur() && cur().url === 'about:bookmarks') { removeSelectedBookmark(); return; }
        addressDialog(); return;
      case 'GREEN': navigate('about:bookmarks'); return;
      case 'YELLOW': toggleBookmark(); return;
      case 'BLUE': reload(); return;
      case 'INFO': menuDialog(); return;
      case 'GUIDE': contentsDialog(); return;
      default: return;
    }
  }

  /* ================= start ================= */

  function init() {
    view = $('view'); page = $('page');
    global.Themes.apply(U.store.get('theme', null) || S.theme);
    applySize(textSize());
    U.registerKeys();
    document.addEventListener('keydown', onKey, false);
    tick(); setInterval(tick, 5000);
    var last = U.store.get('last', null);
    U.store.remove('last');
    navigate(last || S.home);
  }

  // for tests and the inspector
  global.App = { navigate: navigate, back: back, state: function () {
    return { url: cur() && cur().url, pos: pos, hist: hist.length, sel: sel, links: links.length, scroll: scrollY, max: maxScroll(),
             dialog: dlg ? dlg.items.length : 0, loading: !!loadingUrl, title: $('title').textContent };
  } };

  init();
})(this);
