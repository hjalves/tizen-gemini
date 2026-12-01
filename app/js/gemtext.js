/* gemtext → a flat list of blocks (ES5). Rendering is in app.js.
   Block types: text, blank, link, h1, h2, h3, li, quote, pre. */
(function (global) {
  'use strict';

  function parse(text, base) {
    var lines = String(text).replace(/\r\n?/g, '\n').split('\n'), out = [], pre = null, i, raw, m, title = null;
    if (lines.length && lines[lines.length - 1] === '') { lines.pop(); }
    for (i = 0; i < lines.length; i++) {
      raw = lines[i];
      if (pre) {
        if (raw.slice(0, 3) === '```') { out.push(pre); pre = null; continue; }
        pre.lines.push(raw);
        continue;
      }
      if (raw.slice(0, 3) === '```') { pre = { t: 'pre', alt: trim(raw.slice(3)), lines: [] }; continue; }
      if (raw.slice(0, 2) === '=>') {
        m = /^=>[ \t]*(\S+)(?:[ \t]+(.*))?$/.exec(raw);
        if (m) {
          var url = global.Url.resolve(m[1], base), label = trim(m[2] || '');
          out.push({ t: 'link', url: url, raw: m[1], text: label || m[1], bare: !label });
          continue;
        }
        out.push({ t: 'text', text: raw });       // "=>" with no target: plain text
        continue;
      }
      if ((m = /^(#{1,3})[ \t]*(.*)$/.exec(raw))) {
        out.push({ t: 'h' + m[1].length, text: m[2] });
        if (title === null && trim(m[2])) { title = trim(m[2]); }
        continue;
      }
      if (raw.slice(0, 2) === '* ') { out.push({ t: 'li', text: raw.slice(2) }); continue; }
      if (raw.charAt(0) === '>') { out.push({ t: 'quote', text: raw.slice(1).replace(/^[ \t]/, '') }); continue; }
      if (!trim(raw)) { out.push({ t: 'blank' }); continue; }
      out.push({ t: 'text', text: raw });
    }
    if (pre) { out.push(pre); }                 // unterminated block: keep it
    return { blocks: out, title: title };
  }

  function trim(s) { return String(s).replace(/^\s+|\s+$/g, ''); }

  /* Plain text (text/plain and other text/*) as one preformatted block. */
  function plain(text) {
    var t = String(text).replace(/\r\n?/g, '\n').replace(/\n$/, '');
    return { blocks: [{ t: 'pre', alt: '', lines: t.split('\n'), wrap: true }], title: null };
  }

  global.Gemtext = { parse: parse, plain: plain };
})(this);
