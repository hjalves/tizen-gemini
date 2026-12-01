/* Talking to gemgate, the Gemini→HTTP gateway CGI on the router (ES5, XHR only).
   See openwrt-wr841n/gemgate/README.md for the API. */
(function (global) {
  'use strict';

  var Gateway = {};
  var BASE = function () { return global.SETTINGS.gateway; };
  var MAX_BODY = 16 * 1024 * 1024;

  /* UTF-8 bytes → string, with U+FFFD for invalid sequences. */
  function utf8(bytes) {
    var out = [], parts = [], i = 0, n = bytes.length, c, c2, c3, c4, cp;
    while (i < n) {
      c = bytes[i++];
      if (c < 0x80) { cp = c; }
      else if (c >= 0xc2 && c < 0xe0 && i < n && (bytes[i] & 0xc0) === 0x80) {
        cp = ((c & 0x1f) << 6) | (bytes[i++] & 0x3f);
      } else if (c >= 0xe0 && c < 0xf0 && i + 1 < n && ((c2 = bytes[i]) & 0xc0) === 0x80 && ((c3 = bytes[i + 1]) & 0xc0) === 0x80 &&
                 !(c === 0xe0 && c2 < 0xa0) && !(c === 0xed && c2 >= 0xa0)) {
        cp = ((c & 0x0f) << 12) | ((c2 & 0x3f) << 6) | (c3 & 0x3f); i += 2;
      } else if (c >= 0xf0 && c < 0xf5 && i + 2 < n && ((c2 = bytes[i]) & 0xc0) === 0x80 && ((c3 = bytes[i + 1]) & 0xc0) === 0x80 &&
                 ((c4 = bytes[i + 2]) & 0xc0) === 0x80 && !(c === 0xf0 && c2 < 0x90) && !(c === 0xf4 && c2 >= 0x90)) {
        cp = ((c & 0x07) << 18) | ((c2 & 0x3f) << 12) | ((c3 & 0x3f) << 6) | (c4 & 0x3f); i += 3;
      } else { cp = 0xfffd; }
      if (cp > 0xffff) { cp -= 0x10000; out.push(0xd800 + (cp >> 10), 0xdc00 + (cp & 0x3ff)); }
      else { out.push(cp); }
      if (out.length >= 8192) { parts.push(String.fromCharCode.apply(null, out)); out = []; }
    }
    parts.push(String.fromCharCode.apply(null, out));
    return parts.join('');
  }

  function latin1(bytes) {
    var parts = [], i;
    for (i = 0; i < bytes.length; i += 8192) { parts.push(String.fromCharCode.apply(null, bytes.subarray(i, i + 8192))); }
    return parts.join('');
  }

  Gateway.decode = function (bytes, charset) {
    var cs = String(charset || 'utf-8').toLowerCase();
    if (cs === 'iso-8859-1' || cs === 'latin1' || cs === 'us-ascii' || cs === 'ascii' || cs === 'windows-1252') { return latin1(bytes); }
    var s = utf8(bytes);
    return s.charCodeAt(0) === 0xfeff ? s.slice(1) : s;       // BOM
  };

  Gateway.url = function (gemUrl, trust) {
    return BASE() + '?url=' + encodeURIComponent(gemUrl) + (trust ? '&trust=' + encodeURIComponent(trust) : '');
  };

  /* Fetch a gemini URL. cb(res) with
       res.kind = 'gemini'  → status, meta, cert, certStatus, identity, mime, charset, bytes (2x only), ms
       res.kind = 'gateway' → error (X-Gateway-Error), detail, text, httpStatus, cert, certKnown
       res.kind = 'network' → message
     Bodies that aren't text or images are not downloaded (res.skipped = true).
     Returns an object with abort(). */
  Gateway.request = function (gemUrl, opts, cb) {
    var xhr = new XMLHttpRequest(), done = false, t0 = global.U.now(), timer, skipped = false;
    opts = opts || {};
    function finish(res) {
      if (done) { return; }
      done = true; clearTimeout(timer);
      res.ms = global.U.now() - t0;
      cb(res);
    }
    function h(n) { try { return xhr.getResponseHeader(n); } catch (e) { return null; } }
    function geminiHeaders() {
      var meta = h('X-Gemini-Meta') || '';
      try { meta = decodeURIComponent(meta); } catch (e) {}
      var r = { kind: 'gemini', status: parseInt(h('X-Gemini-Status'), 10), meta: meta, cert: h('X-Gemini-Cert'),
                certStatus: h('X-Gemini-Cert-Status'), identity: h('X-Gemini-Identity') };
      if (r.status >= 20 && r.status < 30) {
        var m = (meta || 'text/gemini').split(';');
        r.mime = global.U.trim(m[0]).toLowerCase() || 'text/gemini';
        r.charset = (/charset\s*=\s*"?([^;"\s]+)/i.exec(meta) || [null, 'utf-8'])[1];
      }
      return r;
    }
    function wanted(mime) { return /^text\//.test(mime) || /^image\//.test(mime); }
    try {
      xhr.open('GET', Gateway.url(gemUrl, opts.trust), true);
      xhr.responseType = 'arraybuffer';
      xhr.onreadystatechange = function () {
        if (done) { return; }
        if (xhr.readyState === 2 && xhr.status === 200) {
          var r0 = geminiHeaders();
          if (r0.mime && !wanted(r0.mime)) { skipped = true; try { xhr.abort(); } catch (e) {} r0.skipped = true; finish(r0); }
          return;
        }
        if (xhr.readyState !== 4 || skipped) { return; }
        if (xhr.status === 0) { finish({ kind: 'network', message: 'The gateway at ' + BASE() + " didn't answer." }); return; }
        var bytes = xhr.response ? new Uint8Array(xhr.response) : new Uint8Array(0);
        if (xhr.status !== 200) {
          finish({ kind: 'gateway', httpStatus: xhr.status, error: h('X-Gateway-Error') || 'http-' + xhr.status,
                   detail: h('X-Gateway-Detail'), cert: h('X-Gemini-Cert'), certKnown: h('X-Gemini-Cert-Known'),
                   text: global.U.trim(Gateway.decode(bytes, 'utf-8')) });
          return;
        }
        var r = geminiHeaders();
        if (isNaN(r.status)) { finish({ kind: 'gateway', httpStatus: 200, error: 'bad-response', text: 'The gateway gave no Gemini status.' }); return; }
        if (r.mime) { r.bytes = bytes; }
        finish(r);
      };
      xhr.onprogress = function (e) {
        if (opts.progress) { opts.progress(e.loaded); }
        if (e.loaded > MAX_BODY) { skipped = true; try { xhr.abort(); } catch (x) {} finish({ kind: 'gateway', httpStatus: 200, error: 'too-big', text: 'The file is larger than ' + global.U.fmtBytes(MAX_BODY) + '.' }); }
      };
      xhr.send(null);
    } catch (e) {
      finish({ kind: 'network', message: String(e && e.message || e) });
    }
    timer = setTimeout(function () { try { xhr.abort(); } catch (e) {} finish({ kind: 'gateway', httpStatus: 0, error: 'timeout', text: 'No answer within 60 seconds.' }); }, opts.timeout || 60000);
    return { abort: function () { done = true; clearTimeout(timer); try { xhr.abort(); } catch (e) {} } };
  };

  /* Identity management: cb(err, json). */
  Gateway.identities = function (params, post, cb) {
    var xhr = new XMLHttpRequest(), q = [], k;
    for (k in params) { if (params.hasOwnProperty(k)) { q.push(k + '=' + encodeURIComponent(params[k])); } }
    try {
      xhr.open(post ? 'POST' : 'GET', BASE() + '?' + q.join('&'), true);
      xhr.onreadystatechange = function () {
        if (xhr.readyState !== 4) { return; }
        if (xhr.status === 200) {
          var j = null;
          try { j = JSON.parse(xhr.responseText); } catch (e) { cb(new Error('Invalid answer from the gateway')); return; }
          cb(null, j);
        } else if (xhr.status === 0) {
          cb(new Error("The gateway didn't answer (or refused the request)."));
        } else {
          cb(new Error(global.U.trim(xhr.responseText) || 'HTTP ' + xhr.status));
        }
      };
      xhr.send(null);
    } catch (e) { cb(e); }
  };

  global.Gateway = Gateway;
})(this);
