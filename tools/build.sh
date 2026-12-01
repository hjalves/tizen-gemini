#!/bin/sh
# Build build/Gemini.wgt (unsigned; tools/install-via-asus.sh signs it on asus-arch).
set -eu
cd "$(dirname "$0")/.."
rm -rf build && mkdir -p build
node test/es5-check.js
node test/url.test.js
(cd app && zip -qr -X ../build/Gemini.wgt .)
ls -l build/Gemini.wgt
