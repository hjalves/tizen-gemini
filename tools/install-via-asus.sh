#!/bin/sh
# Build, sign on asus-arch (tizen-cli + this app's own author certificate), install on the TV
# and launch it. NOLAUNCH=1 skips the launch; REINSTALL=1 uninstalls first (this TV refuses
# in-place updates with error 118; uninstalling wipes bookmarks, history and settings).
# The TV's Developer Mode only accepts sdb from its developer IP (asus-arch, 192.168.0.2).
set -eu
cd "$(dirname "$0")/.."
HOST=${HOST:-asus-arch}
TV=${TV:-192.168.0.20:26101}
PKG=GemTvBrows
APP=GemTvBrows.GEMINI
tools/build.sh >/dev/null
v=$(sed -n 's/.*id="http[^"]*" version="\([0-9.]*\)".*/\1/p' app/config.xml)
scp -q build/Gemini.wgt "$HOST:/tmp/Gemini-$v.wgt"
ssh -o BatchMode=yes "$HOST" "set -e
K=~/.local/share/tizen-gemini-signing
test -f \$K/author.p12 || { echo \"no signing certificate in \$K (see README)\"; exit 1; }
tizen-cli build -t wgt -o /tmp/Gemini-$v-signed.wgt --author \$K/author.p12 --authorPwd \"\$(cat \$K/password.txt)\" -p public /tmp/Gemini-$v.wgt | tail -1
sdb connect $TV >/dev/null
if [ \"${REINSTALL:-0}\" = 1 ]; then sdb -s $TV shell 0 vd_appuninstall $PKG | grep -E 'uninstall (completed|failed)' || true; fi
F=/opt/usr/apps/tmp/Gemini-\$(date +%s).wgt
sdb -s $TV push /tmp/Gemini-$v-signed.wgt \$F | tail -1
sdb -s $TV shell 0 vd_appinstall $PKG \$F | grep -E 'install (completed|failed)'
rm -f /tmp/Gemini-$v.wgt /tmp/Gemini-$v-signed.wgt
[ \"${NOLAUNCH:-0}\" = 1 ] || sdb -s $TV shell 0 was_execute $APP | grep -E 'launch(ed| failed)' || true"
