/* Defaults. Bookmarks, theme and text size changed on the TV are kept in localStorage
   (until the app is reinstalled). */
var SETTINGS = {
  // gemgate on the OpenWrt router (openwrt-wr841n/gemgate): Gemini → HTTP, TLS and TOFU done there
  gateway: 'http://192.168.0.254/cgi-bin/gemini',
  home: 'gemini://gemini.hjalves.dev/',
  // Words typed in the address box that don't look like an address are searched here
  search: 'gemini://kennedy.gemi.dev/search',
  theme: 'midnight',
  textSize: 'm',
  bookmarks: [
    { url: 'gemini://gemini.hjalves.dev/', title: 'hjalves' },
    { url: 'gemini://geminiprotocol.net/', title: 'Project Gemini' },
    { url: 'gemini://kennedy.gemi.dev/', title: 'Kennedy (search)' },
    { url: 'gemini://tlgs.one/', title: 'TLGS (search)' },
    { url: 'gemini://station.martinrue.com/', title: 'Station' },
    { url: 'gemini://bbs.geminispace.org/', title: 'BBS (Geminispace)' },
    { url: 'gemini://gemi.dev/cgi-bin/waffle.cgi/', title: 'NewsWaffle (web news, readable)' }
  ]
};
