#!/bin/bash
# Takes the official one-file build of supabase-js from npm into prototype-r21/ (needed only for a security fix or a new feature).
#   bash tools/vendor/supabase-js.sh 2.102.0
# npm checks the package against its published checksum; "audit signatures" checks who signed it.
set -e
V="$1"; [ -n "$V" ] || { echo "usage: supabase-js.sh <version>"; exit 1; }
ROOT="$(cd "$(dirname "$0")/../.." && pwd)"; D="$(mktemp -d)"; cd "$D"
npm init -y >/dev/null
npm install --ignore-scripts --no-fund --no-audit --silent "@supabase/supabase-js@$V"
npm audit signatures; npm audit --omit=dev
cp node_modules/@supabase/supabase-js/dist/umd/supabase.js "$ROOT/prototype-r21/supabase-js-$V.js"
rm -rf "$D"; shasum -a 256 "$ROOT/prototype-r21/supabase-js-$V.js"
echo "Now put supabase-js-$V.js into prototype-r21/cloud.js (SUPABASE_FILE) and index.html (preload), delete the old file, run the tests on the test copy."
