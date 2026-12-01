// Unit tests for app/js/url.js, gemtext.js and the gateway's UTF-8 decoder (run in Node).
var fs = require('fs'), path = require('path'), vm = require('vm'), assert = require('assert');
var ctx = { console: console, Uint8Array: Uint8Array };
ctx.window = ctx; vm.createContext(ctx);
['util.js', 'url.js', 'gemtext.js', 'gateway.js', 'settings.js'].forEach(function (f) {
  vm.runInContext(fs.readFileSync(path.join(__dirname, '../app/js', f), 'utf8').replace(/^var SETTINGS/m, 'this.SETTINGS'), ctx, { filename: f });
});
var Url = ctx.Url, G = ctx.Gemtext, n = 0;
function eq(a, b, m) { assert.strictEqual(a, b, (m || '') + ': ' + JSON.stringify(a) + ' != ' + JSON.stringify(b)); n++; }

var base = 'gemini://example.org/a/b/c.gmi?q#f';
var cases = [
  ['d.gmi', 'gemini://example.org/a/b/d.gmi'], ['./d/', 'gemini://example.org/a/b/d/'], ['../x', 'gemini://example.org/a/x'],
  ['../../../../x', 'gemini://example.org/x'], ['/top', 'gemini://example.org/top'], ['?new', 'gemini://example.org/a/b/c.gmi?new'],
  ['', 'gemini://example.org/a/b/c.gmi?q'], ['#frag', 'gemini://example.org/a/b/c.gmi?q#frag'], ['//Other.NET', 'gemini://other.net/'],
  ['gemini://HOST.org:1965', 'gemini://host.org/'], ['gemini://h.org:1966/x', 'gemini://h.org:1966/x'], ['https://web.site/p', 'https://web.site/p'],
  ['mailto:me@x.org', 'mailto:me@x.org'], ['café menu.gmi', 'gemini://example.org/a/b/caf%C3%A9%20menu.gmi'],
  ['100%.gmi', 'gemini://example.org/a/b/100%25.gmi'], ['ok%20already', 'gemini://example.org/a/b/ok%20already'], ['..', 'gemini://example.org/a/'],
  ['.', 'gemini://example.org/a/b/']
];
cases.forEach(function (c) { eq(Url.resolve(c[0], base), c[1], 'resolve ' + c[0]); });
eq(Url.resolve('foo', 'gemini://h.org'), 'gemini://h.org/foo', 'empty base path');
eq(Url.normalize('geminiprotocol.net'), 'gemini://geminiprotocol.net/');
eq(Url.normalize('  Kennedy.gemi.dev/search?x '), 'gemini://kennedy.gemi.dev/search?x');
eq(Url.normalize('localhost:1966/x'), 'gemini://localhost:1966/x');
eq(Url.normalize('gemini://'), null);
eq(Url.looksLikeUrl('gemini.hjalves.dev'), true); eq(Url.looksLikeUrl('tv shows'), false); eq(Url.looksLikeUrl('linux'), false);
eq(Url.looksLikeUrl('gemini://x'), true); eq(Url.looksLikeUrl('foo.bar/baz'), true);
eq(Url.withQuery('gemini://k.dev/search?old', "it's a b&c"), 'gemini://k.dev/search?it%27s%20a%20b%26c');
eq(Url.scopeOf('gemini://h.org/a/b'), 'h.org:1965/a/b'); eq(Url.showScope('h.org:1965/'), 'gemini://h.org/');
eq(Url.siteOf('gemini://h.org:1966/a/b'), 'gemini://h.org:1966/'); eq(Url.dirOf('gemini://h.org/a/b.gmi'), 'gemini://h.org/a/');
eq(Url.pretty('gemini://h.org/caf%C3%A9'), 'gemini://h.org/café'); eq(Url.fileName('gemini://h/x/caf%C3%A9.png'), 'café.png');

var d = G.parse('# Title\n\n=> /a  A link\n=>b\n=> \n* item\n> quote\n```alt text\n  pre\n# not heading\n```\n### three\ntext\r\n', 'gemini://h.org/x/');
eq(d.title, 'Title');
eq(d.blocks.map(function (b) { return b.t; }).join(','), 'h1,blank,link,link,text,li,quote,pre,h3,text');
eq(d.blocks[2].url, 'gemini://h.org/a'); eq(d.blocks[2].text, 'A link'); eq(d.blocks[3].url, 'gemini://h.org/x/b'); eq(d.blocks[3].bare, true);
eq(d.blocks[7].alt, 'alt text'); eq(d.blocks[7].lines.join('|'), '  pre|# not heading');
eq(G.parse('```\nunterminated', 'gemini://h/').blocks[0].lines[0], 'unterminated');

function bytes(s) { return new Uint8Array(Buffer.from(s, 'utf8')); }
eq(ctx.Gateway.decode(bytes('olá — 𝄞 ✓'), 'utf-8'), 'olá — 𝄞 ✓');
eq(ctx.Gateway.decode(new Uint8Array([0x61, 0xff, 0x62, 0xc3]), 'utf-8'), 'a�b�');
eq(ctx.Gateway.decode(new Uint8Array([0xe9]), 'iso-8859-1'), 'é');
eq(ctx.Gateway.decode(bytes('﻿hi'), 'utf-8'), 'hi');
var big = new Array(30000).join('ação '); eq(ctx.Gateway.decode(bytes(big)), big, 'big');
console.log('url/gemtext/decode: ' + n + ' OK');
