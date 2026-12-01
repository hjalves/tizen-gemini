/* URL handling for gemini:// (ES5; the 2016 WebKit has no URL constructor).
   RFC 3986 parsing and reference resolution, plus the small Gemini-specific bits. */
(function (global) {
  'use strict';

  var RE = /^(?:([a-zA-Z][a-zA-Z0-9+.\-]*):)?(?:\/\/([^\/?#]*))?([^?#]*)(?:\?([^#]*))?(?:#(.*))?$/;

  /* Percent-encode what may not appear raw in a URL (spaces, non-ASCII as UTF-8,
     quotes, angle brackets…); existing %XX escapes are kept. */
  function encodeIri(s) {
    return String(s).replace(/[\ud800-\udbff][\udc00-\udfff]|[^\x21-\x7e]|["<>\\^`{|}]/g, function (c) {
      try { return encodeURIComponent(c); } catch (e) { return ''; }   // lone surrogate
    }).replace(/%(?![0-9a-fA-F]{2})/g, '%25');
  }

  function parse(s) {
    var m = RE.exec(String(s));
    if (!m) { return null; }
    var u = { scheme: m[1] ? m[1].toLowerCase() : null, authority: m[2] === undefined ? null : m[2],
              path: m[3] || '', query: m[4] === undefined ? null : m[4], fragment: m[5] === undefined ? null : m[5],
              host: null, port: null };
    if (u.authority !== null) {
      var a = u.authority.replace(/^.*@/, ''), hp = /^(.*?)(?::(\d*))?$/.exec(a);
      u.host = hp[1].toLowerCase();
      u.port = hp[2] ? parseInt(hp[2], 10) : null;
    }
    return u;
  }

  function removeDots(path) {
    var input = path.split('/'), out = [], i, seg;
    for (i = 0; i < input.length; i++) {
      seg = input[i];
      if (seg === '.') { if (i === input.length - 1) { out.push(''); } continue; }
      if (seg === '..') {
        if (out.length > 1 || (out.length === 1 && out[0] !== '')) { out.pop(); }
        if (i === input.length - 1) { out.push(''); }
        continue;
      }
      out.push(seg);
    }
    var r = out.join('/');
    if (path.charAt(0) === '/' && r.charAt(0) !== '/') { r = '/' + r; }
    return r;
  }

  function build(u) {
    var s = '';
    if (u.scheme) { s += u.scheme + ':'; }
    if (u.authority !== null) { s += '//' + u.authority; }
    s += u.path;
    if (u.query !== null) { s += '?' + u.query; }
    if (u.fragment !== null) { s += '#' + u.fragment; }
    return s;
  }

  /* Canonical form for gemini:// URLs: lower-case host, no default port, path at least "/". */
  function canon(u) {
    if (u.scheme === 'gemini' && u.authority !== null) {
      u.authority = u.host + (u.port && u.port !== 1965 ? ':' + u.port : '');
      if (!u.path) { u.path = '/'; }
    }
    return u;
  }

  /* Resolve a reference (a link target) against a base URL. Returns a string or null. */
  function resolve(ref, base) {
    var r = parse(encodeIri(U_trim(ref))), b, t = {};
    if (!r) { return null; }
    if (r.scheme) {
      t = r; t.path = removeDots(t.path);
    } else {
      b = parse(base);
      if (!b || !b.scheme) { return null; }
      t.scheme = b.scheme;
      if (r.authority !== null) {
        t.authority = r.authority; t.host = r.host; t.port = r.port;
        t.path = removeDots(r.path); t.query = r.query;
      } else {
        t.authority = b.authority; t.host = b.host; t.port = b.port;
        if (r.path === '') {
          t.path = b.path; t.query = r.query !== null ? r.query : b.query;
        } else {
          if (r.path.charAt(0) === '/') { t.path = removeDots(r.path); }
          else if (b.authority !== null && b.path === '') { t.path = removeDots('/' + r.path); }
          else { t.path = removeDots(b.path.replace(/[^\/]*$/, '') + r.path); }
          t.query = r.query;
        }
      }
      t.fragment = r.fragment;
    }
    return build(canon(t));
  }

  function U_trim(s) { return String(s).replace(/^\s+|\s+$/g, ''); }

  /* What the user typed into the address box → a gemini URL, or null.
     "example.org/page" becomes gemini://example.org/page. */
  function normalize(input) {
    var s = U_trim(input), u;
    if (!s) { return null; }
    if (!/^[a-zA-Z][a-zA-Z0-9+.\-]*:/.test(s) || /^[^\/:]+:\d+(\/|$)/.test(s)) { s = 'gemini://' + s.replace(/^\/+/, ''); }
    u = parse(encodeIri(s));
    if (!u || !u.scheme) { return null; }
    if (u.scheme === 'gemini' && !u.host) { return null; }
    return build(canon(u));
  }

  /* Does the input look like an address rather than search words? */
  function looksLikeUrl(input) {
    var s = U_trim(input);
    if (!s || /\s/.test(s)) { return false; }
    if (/^[a-zA-Z][a-zA-Z0-9+.\-]*:\/\//.test(s)) { return true; }
    return /^[^\/\s]+\.[a-zA-Z]{2,}(:\d+)?(\/|$)/.test(s) || /^localhost(:\d+)?(\/|$)/.test(s);
  }

  /* Query component for a Gemini input answer: everything percent-encoded (spaces as %20). */
  function encodeQuery(s) {
    return encodeURIComponent(s).replace(/[!'()*]/g, function (c) { return '%' + c.charCodeAt(0).toString(16).toUpperCase(); });
  }

  function withQuery(url, q) {
    var u = parse(url);
    u.query = encodeQuery(q); u.fragment = null;
    return build(u);
  }

  function stripFragment(url) { return String(url).replace(/#.*$/, ''); }

  function scheme(url) { var u = parse(url); return u && u.scheme ? u.scheme : ''; }
  function host(url) { var u = parse(url); return u && u.host ? u.host : ''; }

  /* gemini://host/ of a URL, and its directory gemini://host/a/b/ */
  function siteOf(url) { var u = parse(url); return 'gemini://' + u.authority + '/'; }
  function dirOf(url) { var u = parse(url); return 'gemini://' + u.authority + (u.path || '/').replace(/[^\/]*$/, ''); }
  /* host:port/path as the gateway writes identity scopes */
  function scopeOf(url) { var u = parse(url); return u.host + ':' + (u.port || 1965) + (u.path || '/'); }
  function showScope(s) { return 'gemini://' + String(s).replace(/^([^\/]*):1965\//, '$1/'); }

  /* For display: percent-decoded where that gives valid UTF-8. */
  function pretty(url) {
    try { return decodeURI(url); } catch (e) { return url; }
  }

  /* Last path segment, decoded (e.g. a file name). */
  function fileName(url) {
    var u = parse(url), seg = (u && u.path || '').replace(/\/+$/, '').split('/').pop() || '';
    try { return decodeURIComponent(seg); } catch (e) { return seg; }
  }

  global.Url = { parse: parse, build: build, resolve: resolve, normalize: normalize, looksLikeUrl: looksLikeUrl,
    encodeIri: encodeIri, encodeQuery: encodeQuery, withQuery: withQuery, stripFragment: stripFragment,
    scheme: scheme, host: host, siteOf: siteOf, dirOf: dirOf, scopeOf: scopeOf, showScope: showScope,
    pretty: pretty, fileName: fileName };
})(this);
