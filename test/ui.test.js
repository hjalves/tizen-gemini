// Headless UI walk-through in Chromium at 1920x1080, against the real gateway on the router,
// plus mocked gateway answers for edge cases. Screenshots → test/shots/
var pw = require('playwright-core'), http = require('http'), fs = require('fs'), path = require('path');
var root = path.join(__dirname, '../app'), shots = path.join(__dirname, 'shots');
fs.mkdirSync(shots, { recursive: true });
var srv = http.createServer(function (q, r) {
  var f = path.join(root, decodeURIComponent(q.url.split('?')[0]));
  if (!fs.existsSync(f) || fs.statSync(f).isDirectory()) { r.writeHead(404); return r.end(); }
  var types = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.png': 'image/png' };
  r.writeHead(200, { 'Content-Type': types[path.extname(f)] || 'application/octet-stream' });
  r.end(fs.readFileSync(f));
}).listen(8766);
var GW = 'http://192.168.0.254/cgi-bin/gemini';
function gem(status, meta, body, extra) {
  var h = { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'X-Gemini-Status, X-Gemini-Meta, X-Gemini-Cert, X-Gemini-Cert-Status, X-Gemini-Cert-Known, X-Gemini-Identity, X-Gateway-Error',
            'X-Gemini-Status': String(status), 'X-Gemini-Meta': encodeURIComponent(meta), 'X-Gemini-Cert': 'ab'.repeat(32), 'X-Gemini-Cert-Status': 'known' };
  for (var k in extra || {}) { h[k] = extra[k]; }
  return { status: 200, headers: h, body: body || '' };
}
(async function () {
  var b = await pw.chromium.launch({ executablePath: '/usr/bin/chromium' });
  var p = await b.newPage({ viewport: { width: 1920, height: 1080 } });
  var errors = [], step = 0, fails = 0;
  p.on('pageerror', function (e) { errors.push(e.message); });
  // mocked gateway answers for test hosts; everything else goes to the real router
  await p.route(GW + '?*', function (route) {
    var u = decodeURIComponent((/[?&]url=([^&]*)/.exec(route.request().url()) || [])[1] || '');
    var act = (/[?&]action=([^&]*)/.exec(route.request().url()) || [])[1];
    if (act === 'identities') { return route.fulfill({ status: 200, contentType: 'application/json', body: JSON.stringify({ identities: [{ name: 'tv', fingerprint: 'cd'.repeat(32), created: 1764000000, scopes: ['other.test:1965/'] }] }) }); }
    if (act) { return route.fulfill({ status: 200, contentType: 'application/json', body: '{"ok":true}' }); }
    if (u.indexOf('gemini://mock.test/') !== 0) { return route.continue(); }
    var pth = u.slice('gemini://mock.test'.length);
    if (pth === '/') {
      var lines = ['# Mock capsule', '', 'Intro text with a long line that should wrap nicely on the television screen because it is rather long indeed and goes on.', '',
        '=> /missing Missing page', '=> /cert Certificate changed', '=> /login Login (60)', '=> /img.png An image', '=> /ask Search (10)',
        '=> https://example.com/ A web link', '=> mailto:x@y.z Mail', '', '## Wide preformatted', '```ascii art',
        '+' + '-'.repeat(150) + '+', '|' + ' '.repeat(60) + 'very wide table row' + ' '.repeat(71) + '|', '+' + '-'.repeat(150) + '+', '```', '> A quote line', 'Emoji: 🚀 📚 😀 🌍 ✨ and box drawing ┌─┐'];
      for (var i = 1; i <= 40; i++) { lines.push(i % 10 === 0 ? '## Section ' + i : (i % 3 === 0 ? '=> /p' + i + ' Link number ' + i : 'Paragraph ' + i + ' lorem ipsum dolor sit amet.')); }
      return route.fulfill(gem(20, 'text/gemini', lines.join('\n')));
    }
    if (pth === '/missing') { return route.fulfill(gem(51, 'Not found here')); }
    if (pth === '/login') { return route.fulfill(gem(60, 'Please log in with a certificate')); }
    if (pth === '/ask') { return route.fulfill(gem(10, 'Search for what?')); }
    if (pth.indexOf('/ask?') === 0) { return route.fulfill(gem(20, 'text/gemini', '# Results for ' + decodeURIComponent(pth.slice(5)))); }
    if (pth === '/img.png') { return route.fulfill(gem(20, 'image/png', fs.readFileSync(path.join(root, 'icon.png')))); }
    if (pth === '/cert') {
      if (/trust=/.test(route.request().url())) { return route.fulfill(gem(20, 'text/gemini', '# Trusted now', { 'X-Gemini-Cert-Status': 'replaced' })); }
      return route.fulfill({ status: 502, headers: { 'Access-Control-Allow-Origin': '*', 'Access-Control-Expose-Headers': 'X-Gateway-Error, X-Gemini-Cert, X-Gemini-Cert-Known',
        'X-Gateway-Error': 'cert-changed', 'X-Gemini-Cert': '11'.repeat(32), 'X-Gemini-Cert-Known': '22'.repeat(32) }, body: 'certificate changed' });
    }
    return route.fulfill(gem(20, 'text/gemini', '# Page ' + pth));
  });
  async function st() { return p.evaluate(function () { return App.state(); }); }
  async function idle() { await p.waitForFunction(function () { return window.App && !App.state().loading; }, null, { timeout: 30000 }); await p.waitForTimeout(250); }
  async function shot(name) { await p.screenshot({ path: path.join(shots, (++step < 10 ? '0' : '') + step + '-' + name + '.png') }); }
  async function key(k, n) { for (var i = 0; i < (n || 1); i++) { await p.keyboard.press(k); await p.waitForTimeout(170); } }
  function check(cond, msg) { if (!cond) { fails++; console.log('FAIL ' + msg); } else { console.log('ok   ' + msg); } }

  await p.goto('http://localhost:8766/index.html');
  await idle();
  var s = await st();
  check(s.url === 'gemini://gemini.hjalves.dev/' && s.links > 0, 'home loads through the real gateway (' + s.title + ', ' + s.links + ' links)');
  await shot('home');
  await key('ArrowDown');
  s = await st(); check(s.sel === 1, 'Down moves to the next link');
  await key('ArrowUp'); await key('Enter'); await idle();
  s = await st(); check(s.url !== 'gemini://gemini.hjalves.dev/' && s.pos === 1, 'OK follows the first link: ' + s.url);
  await shot('followed');
  await key('Escape'); await idle(); s = await st(); check(s.pos === 0 && s.sel === 0, 'Back returns with the same link highlighted');
  await p.evaluate(function () { App.navigate('gemini://geminiprotocol.net/docs/protocol-specification.gmi'); }); await idle();
  await key('ArrowDown', 6); s = await st(); check(s.scroll > 0, 'Down scrolls a long page (scroll ' + s.scroll + ', sel ' + s.sel + ')');
  await key('ArrowRight'); var s2 = await st(); check(s2.scroll > s.scroll, 'Right pages down');
  await key('Escape'); await idle();

  // address box → real capsule
  await key('r'); await p.waitForTimeout(200);
  s = await st(); check(s.dialog > 2, 'Red opens the address dialog');
  await shot('address');
  await key('Enter');   // focuses the box (desktop: the keyboard)
  await p.keyboard.press('Control+A'); await p.keyboard.type('geminiprotocol.net'); await p.keyboard.press('Enter'); await idle();
  s = await st(); check(s.url === 'gemini://geminiprotocol.net/', 'typed address opens ' + s.url);
  await key('e'); await p.waitForTimeout(200); await shot('contents'); await key('Escape');

  // mocked pages
  await p.evaluate(function () { App.navigate('gemini://mock.test/'); }); await idle();
  await shot('mock');
  s = await st(); check(s.links >= 9, 'mock page has ' + s.links + ' links');
  var preFont = await p.evaluate(function () { var e = document.querySelector('#page pre'); return [parseFloat(getComputedStyle(e).fontSize), e.scrollWidth <= e.clientWidth + 2]; });
  check(preFont[1], 'wide preformatted block shrunk to fit (' + preFont[0] + 'px)');
  await key('Enter'); await idle(); s = await st(); check(/Permanent failure/.test(s.title), '51 shows an error page: ' + s.title);
  await shot('error-51'); await key('Escape'); await idle();
  await key('ArrowDown'); await key('Enter'); await idle();
  s = await st(); check(/certificate has changed/.test(s.title) && s.links === 1, 'cert-changed page with a Trust action');
  await shot('cert-changed');
  await key('Enter'); await idle(); s = await st(); check(s.title === 'Trusted now' && s.pos === 3, 'Trust repeats the request in place');
  await key('Escape'); await idle();
  async function follow(t) { await p.click('#page .link >> text=' + t); await idle(); }
  await follow('Login (60)');
  s = await st(); check(/asks for an identity/.test(s.title), '60 offers identities (' + s.links + ' actions)');
  await shot('identity'); await key('Escape'); await idle();
  await follow('An image');
  var img = await p.evaluate(function () { var i = document.querySelector('#page img'); return i && i.naturalWidth; });
  check(img === 512, 'image shown (' + img + ')'); await shot('image'); await key('Escape'); await idle();
  await p.click('#page .link >> text=Search (10)'); await p.waitForTimeout(800);
  s = await st(); check(s.dialog === 2, 'status 10 asks for input');
  await p.keyboard.type('tv test'); await p.keyboard.press('Enter'); await idle();
  s = await st(); check(s.url === 'gemini://mock.test/ask?tv%20test' && s.title === 'Results for tv test', 'input goes in the query: ' + s.url);
  await key('Escape'); await idle();

  // bookmarks, menu, theme
  await key('y'); await key('g'); await idle();
  s = await st(); check(s.url === 'about:bookmarks' && s.links === 8, 'bookmark added (' + s.links + ' bookmarks)');
  await shot('bookmarks');
  await key('i'); await p.waitForTimeout(200); await shot('menu');
  await key('ArrowDown', 5); await key('Enter'); await key('ArrowDown', 9); await shot('theme-preview'); await key('Enter');
  await key('i'); await key('ArrowDown', 6); await key('Enter'); await key('ArrowDown'); await key('Enter');
  s = await p.evaluate(function () { return [localStorage.theme, localStorage.textSize]; }); check(s[0] === '"phosphor"' && s[1] === '"l"', 'theme and text size kept: ' + s);
  await p.evaluate(function () { App.navigate('gemini://mock.test/'); }); await idle(); await shot('mock-phosphor-large');
  await p.evaluate(function () { App.navigate('about:help'); }); await idle(); await shot('help');
  await p.evaluate(function () { App.navigate('about:identities'); }); await p.waitForTimeout(1000); await shot('identities');

  // gateway down
  await p.route(GW + '?*', function (route) { route.abort(); });
  await p.evaluate(function () { App.navigate('gemini://geminiprotocol.net/'); }); await idle();
  s = await st(); check(/reach the gateway/.test(s.title), 'unreachable gateway explained');
  check(!errors.length, 'no script errors' + (errors.length ? ': ' + errors.join(' | ') : ''));
  await b.close(); srv.close();
  console.log(fails ? fails + ' FAILED' : 'UI OK'); process.exit(fails ? 1 : 0);
})().catch(function (e) { console.error(e); process.exit(1); });
