/* Colour themes (ES5). Tizen 2.4's WebKit has no CSS custom properties, so each theme is a
   palette that css() turns into a <style> block of colour rules. Layout lives in style.css.
   Palettes follow the IPTV app's; dark only (the TV is an LCD: pure black looks best,
   but variety is welcome). */
(function (global) {
  'use strict';

  var THEMES = [
    { id: 'midnight', name: 'Midnight',
      bg: '#0b0f17', text: '#dfe5ee', strong: '#ffffff', h2: '#9fd0ff', h3: '#c9d3e6', dim: '#8c97ab', faint: '#5d6a82',
      panel: '#141b2a', line: '#24304a', link: '#6cb8ff', web: '#e0a458', quote: '#b8c4d8', quoteBar: '#2f9bff',
      preBg: '#111725', preText: '#cfe3c8', sel: '#2f9bff', selText: '#ffffff', ok: '#6fe39b', warn: '#ffb454', bad: '#ff6b6b' },

    { id: 'sunset', name: 'Sunset',
      bg: '#1a1020', text: '#f1e2dc', strong: '#fff6f0', h2: '#ffb199', h3: '#f2d6d0', dim: '#b9949a', faint: '#7f6070',
      panel: '#26172d', line: '#3f2740', link: '#ff9b7d', web: '#ffd166', quote: '#e2c4c4', quoteBar: '#ff7a59',
      preBg: '#211427', preText: '#ffe1b8', sel: '#ff7a59', selText: '#ffffff', ok: '#ffd166', warn: '#ffd166', bad: '#ff8080' },

    { id: 'oled', name: 'Black & White',
      bg: '#000000', text: '#e6e6e6', strong: '#ffffff', h2: '#ffffff', h3: '#cccccc', dim: '#9a9a9a', faint: '#666666',
      panel: '#0e0e0e', line: '#262626', link: '#ffffff', web: '#bbbbbb', quote: '#bdbdbd', quoteBar: '#777777',
      preBg: '#0b0b0b', preText: '#d9d9d9', sel: '#ffffff', selText: '#000000', ok: '#4ade80', warn: '#fbbf24', bad: '#f87171' },

    { id: 'forest', name: 'Forest',
      bg: '#0b1410', text: '#dcebe3', strong: '#f4fff9', h2: '#a6f0d2', h3: '#cfe8db', dim: '#8fae9e', faint: '#5d7a6b',
      panel: '#12211a', line: '#203a2e', link: '#5fdcaa', web: '#f2c94c', quote: '#bcd6c8', quoteBar: '#34c38f',
      preBg: '#0f1b15', preText: '#e8e2b0', sel: '#34c38f', selText: '#04140d', ok: '#f2c94c', warn: '#f2c94c', bad: '#ff7b7b' },

    { id: 'fjord', name: 'Fjord',
      bg: '#2e3440', text: '#e5e9f0', strong: '#eceff4', h2: '#88c0d0', h3: '#d8dee9', dim: '#a3acbd', faint: '#7b8496',
      panel: '#3b4252', line: '#4c566a', link: '#8fd3e6', web: '#ebcb8b', quote: '#d8dee9', quoteBar: '#88c0d0',
      preBg: '#292e39', preText: '#a3be8c', sel: '#88c0d0', selText: '#1f2530', ok: '#a3be8c', warn: '#ebcb8b', bad: '#bf616a' },

    { id: 'espresso', name: 'Espresso',
      bg: '#1c1411', text: '#efe2d5', strong: '#fff7ee', h2: '#f6c27a', h3: '#ecd9c6', dim: '#b09884', faint: '#7a6656',
      panel: '#2a1e19', line: '#43302a', link: '#f0b56a', web: '#9ccf8a', quote: '#d9c6b4', quoteBar: '#e0a458',
      preBg: '#171010', preText: '#d8e8b8', sel: '#e0a458', selText: '#2a1606', ok: '#9ccf8a', warn: '#f6c27a', bad: '#ff8a7a' },

    { id: 'lagoon', name: 'Lagoon',
      bg: '#04232b', text: '#d8f3f1', strong: '#f2fffd', h2: '#7ff5df', h3: '#d4f2ef', dim: '#86b3b5', faint: '#567f82',
      panel: '#07323d', line: '#0f4a57', link: '#4fefd2', web: '#ffd36b', quote: '#b8dcda', quoteBar: '#2ee6c5',
      preBg: '#031c23', preText: '#ffe9a8', sel: '#2ee6c5', selText: '#002b24', ok: '#ffd36b', warn: '#ffd36b', bad: '#ff8a8a' },

    { id: 'royal', name: 'Royal',
      bg: '#12103a', text: '#e8e5ff', strong: '#ffffff', h2: '#ffdd80', h3: '#e2deff', dim: '#9d97cf', faint: '#6a649c',
      panel: '#1d1a52', line: '#2f2a78', link: '#ffd45e', web: '#7ee8a0', quote: '#cfcaf5', quoteBar: '#ffcc4d',
      preBg: '#0e0c2e', preText: '#b9f0c8', sel: '#ffcc4d', selText: '#231a00', ok: '#7ee8a0', warn: '#ffdd80', bad: '#ff8f8f' },

    // pure black (hides LCD backlight glow) with gold highlights and warm ivory text
    { id: 'noir-gold', name: 'Noir Gold',
      bg: '#000000', text: '#efe6d2', strong: '#fff8e8', h2: '#e8c46a', h3: '#efe0bf', dim: '#a39882', faint: '#6b6252',
      panel: '#0d0b07', line: '#2a2418', link: '#e8c46a', web: '#c9b48a', quote: '#d4c8ad', quoteBar: '#b8913a',
      preBg: '#0a0805', preText: '#e9d9a8', sel: '#d4a83c', selText: '#000000', ok: '#9fd08a', warn: '#e8c46a', bad: '#ff8a7a' },

    // green-phosphor terminal, for the retro-minded
    { id: 'phosphor', name: 'Phosphor',
      bg: '#000000', text: '#7dff9e', strong: '#b8ffca', h2: '#b8ffca', h3: '#9dffb5', dim: '#3fa85e', faint: '#2a6e3e',
      panel: '#030d06', line: '#0f3a1d', link: '#d8ffe2', web: '#ffd36b', quote: '#5fd683', quoteBar: '#2fb85a',
      preBg: '#010802', preText: '#7dff9e', sel: '#7dff9e', selText: '#000000', ok: '#b8ffca', warn: '#ffd36b', bad: '#ff7070' }
  ];

  function css(p) {
    return [
      'html, body, #stage { background: ' + p.bg + '; color: ' + p.text + '; }',
      '#bar, #footer { background: ' + p.panel + '; border-color: ' + p.line + '; }',
      '#brand { color: ' + p.strong + '; } #brand span { color: ' + p.sel + '; }',
      '#title, #clock { color: ' + p.strong + '; } #addr, #status, #footer { color: ' + p.dim + '; }',
      '#progress { background: ' + p.sel + '; }',
      '.k-ok { color: ' + p.ok + '; } .k-warn { color: ' + p.warn + '; } .k-bad { color: ' + p.bad + '; }',
      '#page h1 { color: ' + p.strong + '; } #page h2 { color: ' + p.h2 + '; } #page h3 { color: ' + p.h3 + '; }',
      '#page .link { color: ' + p.link + '; } #page .link .mark { color: ' + p.faint + '; }',
      '#page .link .where, #page .note, #page .alt { color: ' + p.dim + '; }',
      '#page .link.web { color: ' + p.web + '; } #page .badge { color: ' + p.bg + '; background: ' + p.dim + '; }',
      '#page .link.act { color: ' + p.strong + '; border-color: ' + p.line + '; background: ' + p.panel + '; }',
      '#page .link.sel, #page .link.act.sel { background: ' + p.sel + '; color: ' + p.selText + '; border-color: ' + p.sel + '; }',
      '#page .link.sel .mark, #page .link.sel .where { color: ' + p.selText + '; }',
      '#page .link.sel .badge { color: ' + p.sel + '; background: ' + p.selText + '; }',
      '#page blockquote { color: ' + p.quote + '; border-color: ' + p.quoteBar + '; }',
      '#page pre { background: ' + p.preBg + '; color: ' + p.preText + '; border-color: ' + p.line + '; }',
      '#page .fp, #page .err-code { color: ' + p.dim + '; } #page .err-title { color: ' + p.bad + '; }',
      '#scroll { background: ' + p.line + '; } #thumb { background: ' + p.faint + '; }',
      '.dialog { background: ' + p.panel + '; border-color: ' + p.line + '; color: ' + p.text + '; }',
      '.dialog .d-title { color: ' + p.strong + '; } .dialog .d-text, .dialog .sub { color: ' + p.dim + '; }',
      '.dialog .item.sel { background: ' + p.sel + '; color: ' + p.selText + '; }',
      '.dialog .item.sel .sub { color: ' + p.selText + '; }',
      '.dialog input { background: ' + p.bg + '; color: ' + p.strong + '; border-color: ' + p.line + '; }',
      '.dialog .item.sel input { border-color: ' + p.selText + '; }',
      '.dialog .check { color: ' + p.ok + '; } .dialog .item.sel .check { color: ' + p.selText + '; }',
      '#shade { background: ' + p.bg + '; }',
      '#toast { background: ' + p.panel + '; color: ' + p.strong + '; border-color: ' + p.sel + '; }',
      '.swatch { border-color: ' + p.line + '; }'
    ].join('\n');
  }

  var Themes = { list: THEMES, current: null };

  Themes.byId = function (id) {
    for (var i = 0; i < THEMES.length; i++) { if (THEMES[i].id === id) { return THEMES[i]; } }
    return THEMES[0];
  };

  Themes.apply = function (id) {
    var t = Themes.byId(id), st = document.getElementById('theme-css');
    if (!st) { st = document.createElement('style'); st.id = 'theme-css'; document.getElementsByTagName('head')[0].appendChild(st); }
    st.textContent = css(t);
    Themes.current = t.id;
    return t;
  };

  global.Themes = Themes;
})(this);
