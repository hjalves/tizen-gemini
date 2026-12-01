/* Small ES5 helpers. Target: Tizen 2.4 TV WebKit (2016) — no Promise, fetch,
   arrow functions, let/const, template strings, Array.find/includes, class lists etc. */
(function (global) {
  'use strict';

  var U = {};

  U.$ = function (id) { return document.getElementById(id); };

  U.hasClass = function (el, c) { return (' ' + el.className + ' ').indexOf(' ' + c + ' ') >= 0; };
  U.addClass = function (el, c) { if (!U.hasClass(el, c)) { el.className = (el.className ? el.className + ' ' : '') + c; } };
  U.removeClass = function (el, c) {
    el.className = (' ' + el.className + ' ').replace(' ' + c + ' ', ' ').replace(/^\s+|\s+$/g, '');
  };
  U.toggleClass = function (el, c, on) { if (on) { U.addClass(el, c); } else { U.removeClass(el, c); } };

  U.text = function (el, s) { el.textContent = s == null ? '' : String(s); };

  /* el('div', 'cls', 'text') — remote text always goes in as text, never as HTML. */
  U.el = function (tag, cls, text) {
    var e = document.createElement(tag);
    if (cls) { e.className = cls; }
    if (text != null) { e.textContent = String(text); }
    return e;
  };

  U.clear = function (el) { while (el.firstChild) { el.removeChild(el.firstChild); } };

  U.pad2 = function (n) { return n < 10 ? '0' + n : String(n); };

  U.trim = function (s) { return String(s).replace(/^\s+|\s+$/g, ''); };

  U.now = function () { return new Date().getTime(); };

  U.fmtBytes = function (n) {
    if (n < 1024) { return n + ' B'; }
    if (n < 1024 * 1024) { return (n / 1024).toFixed(n < 10240 ? 1 : 0) + ' KB'; }
    return (n / 1048576).toFixed(1) + ' MB';
  };

  U.fmtDate = function (sec) {
    var d = new Date(sec * 1000);
    return d.getFullYear() + '-' + U.pad2(d.getMonth() + 1) + '-' + U.pad2(d.getDate());
  };

  /* localStorage wrapper; tolerant of quota errors and private modes. */
  U.store = {
    get: function (k, def) {
      try {
        var v = global.localStorage.getItem(k);
        return v === null ? def : JSON.parse(v);
      } catch (e) { return def; }
    },
    set: function (k, v) {
      try { global.localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; }
    },
    remove: function (k) { try { global.localStorage.removeItem(k); } catch (e) {} }
  };

  /* ---- Remote control keys ----
     Codes are asked from the TV (tvinputdevice.getKey) when available; the
     numbers below are only the fallback for desktop testing. */
  var KEY_NAMES = ['ColorF0Red', 'ColorF1Green', 'ColorF2Yellow', 'ColorF3Blue',
    'ChannelUp', 'ChannelDown', 'Info', 'Guide', 'PreviousChannel',
    'MediaPlayPause', 'MediaRewind', 'MediaFastForward'];

  U.KEY = {
    LEFT: 37, UP: 38, RIGHT: 39, DOWN: 40, ENTER: 13, RETURN: 10009,
    RED: 403, GREEN: 404, YELLOW: 405, BLUE: 406,
    CH_UP: 427, CH_DOWN: 428, INFO: 457, GUIDE: 458, PREV_CH: 10190,
    PLAYPAUSE: 10252, REWIND: 412, FF: 417,
    IME_DONE: 65376, IME_CANCEL: 65385
  };
  var NAME_TO_KEY = {
    ColorF0Red: 'RED', ColorF1Green: 'GREEN', ColorF2Yellow: 'YELLOW', ColorF3Blue: 'BLUE',
    ChannelUp: 'CH_UP', ChannelDown: 'CH_DOWN', Info: 'INFO', Guide: 'GUIDE', PreviousChannel: 'PREV_CH',
    MediaPlayPause: 'PLAYPAUSE', MediaRewind: 'REWIND', MediaFastForward: 'FF'
  };

  U.registerKeys = function () {
    var tv = global.tizen && global.tizen.tvinputdevice, i, name, k;
    if (!tv) { return; }
    for (i = 0; i < KEY_NAMES.length; i++) {
      name = KEY_NAMES[i];
      try { tv.registerKey(name); } catch (e) { /* key not on this model */ }
      if (NAME_TO_KEY[name]) {
        try { k = tv.getKey(name); if (k && k.code) { U.KEY[NAME_TO_KEY[name]] = k.code; } } catch (e2) {}
      }
    }
    try { k = tv.getKey('Return'); if (k && k.code) { U.KEY.RETURN = k.code; } } catch (e3) {}
  };

  /* Normalise a keydown event to a key name, or null. */
  U.keyName = function (ev) {
    var c = ev.keyCode, K = U.KEY, n;
    for (n in K) { if (K.hasOwnProperty(n) && K[n] === c) { return n; } }
    // desktop conveniences
    if (c === 27 || c === 8) { return 'RETURN'; }               // Esc / Backspace
    if (c === 33) { return 'CH_UP'; }                           // PageUp
    if (c === 34) { return 'CH_DOWN'; }                         // PageDown
    if (c === 82) { return 'RED'; }                             // r
    if (c === 71) { return 'GREEN'; }                           // g
    if (c === 89) { return 'YELLOW'; }                          // y
    if (c === 66) { return 'BLUE'; }                            // b
    if (c === 73) { return 'INFO'; }                            // i
    if (c === 69) { return 'GUIDE'; }                           // e
    return null;
  };

  global.U = U;
})(this);
