# Gemini — a Gemini browser for Samsung Tizen 2.4 TVs

A Tizen web app ("Gemini"; package `GemTvBrows`, app `GemTvBrows.GEMINI`) for browsing
[Gemini](https://geminiprotocol.net/) capsules on a 2016 Samsung TV (made for the UE32K5500) with the remote.

The TV's web runtime can't open Gemini's TLS connections, so every request goes through **gemgate**, the
Gemini→HTTP gateway on the OpenWrt router (`openwrt-wr841n/gemgate`, `http://192.168.0.254/cgi-bin/gemini`).
The gateway does TLS and certificate pinning (trust on first use) and keeps the client certificates; the app
parses and draws the pages. The address is `gateway` in `app/js/settings.js`.

## Using it

| Key | |
|---|---|
| ▲ ▼ | Move between links; where there are none nearby, scroll |
| ◀ ▶, CH − / CH + | Previous / next screenful |
| OK | Follow the highlighted link |
| Back | Previous page; on the first page, press twice to leave |
| ◀◀ / ▶▶ | Back / forward |
| Red | Address box: a `gemini://` address (the scheme can be left out), or words to search for with Kennedy; also lists Home and recent pages |
| Green | Bookmarks (Red there removes the highlighted one) |
| Yellow | Bookmark this page, or remove its bookmark |
| Blue | Reload |
| Info | Menu: home, forward, bookmarks, history, identities, page information, theme, text size, help |
| Guide | Contents: the page's headings; jump to one |

Desktop keyboard (for testing): arrows, Enter, Esc/Backspace = Back, PageUp/PageDown, `r` `g` `y` `b`, `i` = Info, `e` = Guide.

- **Pages:** gemtext with headings, links, lists, quotes and preformatted blocks. Remote text is always inserted as text,
  never as HTML. Wide preformatted blocks (ASCII art, tables) are shrunk until they fit. `text/*` is shown as plain text,
  images are shown, other files are named but not downloaded.
- **Links:** Gemini links open in the app, with the host shown when it's another capsule. `http(s)` links are handed
  to the TV's web browser (application control "view"). Other schemes are shown with a badge but not followed.
- **Statuses:** `10`/`11` open a text box (the TV's on-screen keyboard), sent as the query; `3x` are followed (at most 5);
  `4x`/`5x` show an error page (`4x` with Try again); `6x` offer to create an identity for the site (or the current
  part of it), or to use an existing one.
- **Gateway errors** are explained. A changed certificate shows both fingerprints and **Trust the new certificate**,
  which repeats the request with `trust=`.
- **Identities** (Info → Identities) lists the gateway's client certificates with their fingerprints and addresses:
  use one for the current site, stop using it somewhere, or delete it (after a confirmation). They live on the router,
  so they're shared by every device that browses through it.
- **History:** Back/forward keeps the last 60 pages; the last 20 are kept in memory and come back instantly at the same
  scroll position and link. Visited pages (200) are listed in Info → History. The app reopens the last page on start.
- **Themes:** ten dark palettes (Info → Theme; ▲▼ preview live): Midnight, Sunset, Black & White, Forest, Fjord, Espresso,
  Lagoon, Royal, Noir Gold, Phosphor. **Text size:** small, medium, large, extra large.
- Bookmarks, history, theme and text size are kept in the app's storage, which **a reinstall wipes**. The default
  bookmarks are in `app/js/settings.js`.

## Tizen 2.4 notes

- Plain ES5 (no Promise, fetch, `URL`, `TextDecoder`, CSS variables or flexbox): `test/es5-check.js` enforces it.
  URLs are parsed and resolved by `app/js/url.js` (RFC 3986), UTF-8 is decoded by hand from an `ArrayBuffer`
  (`app/js/gateway.js`), colours are generated per theme by `app/js/themes.js`.
- Cross-origin XHR from the app works without CORS headers, so the gateway's identity API (which sends none) works too.
- **Fonts:** the TV has **no monospace font** (`monospace` falls back to proportional SamsungOne) and **no emoji**.
  The app bundles a 133 KB subset of Noto Sans Mono (Latin, Greek, Cyrillic, punctuation, arrows, maths, box drawing,
  blocks, shapes) for preformatted text, and a 760 KB subset of monochrome Noto Emoji (single code points; no flag or
  family ligatures) as the last fallback font. Licence: `app/fonts/OFL.txt`.
- **Renderer crash (found 2026-12-01):** the first emoji subset mapped U+FE0F (variation selector 16) and U+200D (ZWJ) to
  empty glyphs. Text with an emoji followed by U+FE0F, in an element with `word-wrap: break-word`, then crashed the TV's
  WebKit and killed the app (the "☄️" on Station's front page). The bundled font leaves both out (they fall back to the
  system as before), which fixes it. To rebuild it:
  ```sh
  curl -LO 'https://github.com/google/fonts/raw/main/ofl/notoemoji/NotoEmoji%5Bwght%5D.ttf'
  uvx --from fonttools fonttools varLib.instancer 'NotoEmoji[wght].ttf' wght=400 -o static.ttf
  uvx --from fonttools pyftsubset static.ttf --unicodes='U+1F000-1FAFF,U+2600-27BF,U+2B00-2BFF,U+2300-23FF,U+3030,U+303D,U+3297,U+3299,U+2122,U+2139' \
      --layout-features='' --no-hinting --drop-tables+=STAT,vhea,vmtx --output-file=app/fonts/emoji.ttf
  ```
- Because a page can crash the renderer, the last page is saved for the next start only after it has been on screen for
  4 s; at start the saved page is cleared before it's loaded. A bad page therefore can't make the app crash on every start.

## Build, test and install

```sh
ln -s ../tizen-iptv/node_modules node_modules   # or: npm install (acorn + playwright-core, for the tests)
npm test                 # ES5 check, URL/gemtext/UTF-8 unit tests, headless UI walk-through (screenshots in test/shots/)
tools/build.sh           # unsigned build/Gemini.wgt
tools/install-via-asus.sh            # build → sign on asus-arch → push → install → launch
REINSTALL=1 tools/install-via-asus.sh   # needed for updates: this TV refuses in-place updates (error 118)
```

The UI test uses the real gateway on the router for a few pages (the VM must be on the LAN) and mocks it for the rest
(certificate change, `51`, `60`, `10`, an image, the identity API, the gateway being unreachable).

The install script signs with this app's own author certificate in `~/.local/share/tizen-gemini-signing/` on asus-arch
(made 2026-12-01 with `tizen-cli create-tizen-cert`; keep it: updates must use the same key) and the public distributor
certificate. Unsigned packages are refused by this TV. The TV's Developer Mode accepts `sdb` only from asus-arch.

## Debugging on the TV

```sh
ssh asus-arch sdb -s 192.168.0.20:26101 shell 0 debug GemTvBrows.GEMINI 300   # prints the inspector port (7011 or 7012)
node tools/inspect.js 'JSON.stringify(App.state())' 7011
node tools/inspect.js 'App.navigate("gemini://geminiprotocol.net/"); 1' 7011
tools/tv-keys.py KEY_DOWN KEY_ENTER KEY_RETURN    # real remote keys via the TV's remote-control WebSocket
```

`tools/tv-keys.py` presses keys on whatever is on screen, so check first that the app is in the foreground
(`curl http://192.168.0.20:8001/api/v2/applications/GemTvBrows.GEMINI` → `"visible": true`).
