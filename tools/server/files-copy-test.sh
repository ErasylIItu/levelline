#!/usr/bin/env bash
# Proves files-copy.sh + restore-files.sh on made-up files in a temporary folder (nothing real is touched).
# Weekly from restore-test.sh, and by hand after any change. Uses a throwaway key and a folder as the "second place".
set -euo pipefail
HERE=$(cd "$(dirname "$0")" && pwd); W=$(mktemp -d -p "${TESTDIR:-/var/tmp}"); trap 'rm -rf "$W"' EXIT
mkdir -p "$W/src/storage/stub/stub/answers"; A=$W/src/storage/stub/stub/answers
"${KEYGEN:-age-keygen}" -o "$W/key" 2>/dev/null; "${KEYGEN:-age-keygen}" -y "$W/key" > "$W/pub"
export SRC=$W/src RECIPIENT_FILE=$W/pub RCLONE_CONFIG=$W/rclone.conf
add() { mkdir -p "$A/$1"; head -c "$2" /dev/urandom > "$A/$1/v1"; python3 -c "import os,sys;os.setxattr(sys.argv[1],'user.supabase.content-type',sys.argv[2].encode())" "$A/$1/v1" "$3"; }
sum() { (cd "$1" && python3 - <<'PY'
import os,hashlib
for d,_,fs in sorted(os.walk('storage')):
    for f in sorted(fs):
        p=os.path.join(d,f); print(p,hashlib.sha256(open(p,'rb').read()).hexdigest(),{k:os.getxattr(p,k) for k in os.listxattr(p)})
PY
) ; }
ok() { [ "$2" = "$3" ] && echo "OK  $1" || { echo "BAD $1: $2 / $3"; exit 1; }; }
run() { STAMP=$1 "$HERE/files-copy.sh" "${@:2}"; }
back() { rm -rf "$W/back"; mkdir "$W/back"; "$HERE/restore-files.sh" "$1" "$W/back" "$W/key" >/dev/null; diff <(sum "$W/src") <(sum "$W/back") >/dev/null && echo same || echo different; }

for place in none second; do
  export OUT=$W/out-$place REMOTE=copy2:$W/remote; mkdir -p "$OUT"; : > "$RCLONE_CONFIG"
  [ $place = second ] && printf '[copy2]\ntype = local\n' > "$RCLONE_CONFIG"
  rm -rf "$A"; mkdir -p "$A"; for i in 1 2 3 4 5 "с пробелом"; do add "a$i.webm" 200000 audio/webm; done
  run 2026-01-05_030000 >/dev/null
  add new.jpg 5000 image/jpeg; rm -rf "$A/a2.webm"
  run 2026-01-06_030000 >/dev/null
  run 2026-01-07_030000 >/dev/null                                        # a night without news
  [ $place = second ] && C=$W/remote/files || C=$OUT/files
  ok "$place: files, types and a deletion come back" "$(back "$C/2026-01-05_030000")" same
  S=$(stat -c %s "$C/2026-01-05_030000/files_2026-01-06_030000_new.tar.gz.age")
  ok "$place: the second night is small" "$([ "$S" -lt 60000 ] && echo yes || echo "$S")" yes
  [ $place = second ] && ok "second: archives left this disk" "$(find "$OUT" -name '*.age' | wc -l)" 0
  add feb.webm 9000 audio/webm; run 2026-02-01_030000 >/dev/null
  ok "$place: a new month is a full copy" "$(back "$C/2026-02-01_030000")" same
  has() { local f; for f in $(find "$1" -name '*.age'); do case $f in *.gz.age) "${AGE_BIN:-age}" -d -i "$W/key" "$f" | gunzip;; *) "${AGE_BIN:-age}" -d -i "$W/key" "$f";; esac | tar -tf -; done | grep -c a2.webm || true; }
  [ $place = none ] && ok "none: a recording deleted in January is in no copy after 1 February" "$(has "$OUT/files")" 0
  ok "$place: the old month left this disk" "$(find "$OUT/files" -mindepth 1 -maxdepth 1 -type d -name '20*' | wc -l)" 1
done
ok "second: it is still in the January copy in February" "$([ "$(has "$W/remote/files")" -gt 0 ] && echo yes)" yes
run 2026-03-01_030000 >/dev/null; ok "second place keeps 2 months" "$(ls "$W/remote/files" | tr '\n' ' ')" "2026-02-01_030000 2026-03-01_030000 "
ok "second: and in no copy after 1 March" "$(has "$W/remote/files")" 0
# A break in the middle must not lose files: the second place refuses, the next night sends everything
add x.webm 7000 audio/webm; mv "$W/remote" "$W/remote.off"; touch "$W/remote"
run 2026-03-02_030000 >/dev/null 2>&1 && ok "a refused upload is an error" no yes || ok "a refused upload is an error" yes yes
rm "$W/remote"; mv "$W/remote.off" "$W/remote"; add y.webm 7000 audio/webm; run 2026-03-03_030000 >/dev/null
ok "after a refused night nothing is lost" "$(back "$W/remote/files/2026-03-01_030000")" same
AGE=/bin/false run 2026-03-04_030000 >/dev/null 2>&1 && ok "broken encryption is an error" no yes || ok "broken encryption is an error" yes yes
add z.webm 7000 audio/webm; run 2026-03-05_030000 >/dev/null
ok "after a broken night nothing is lost" "$(back "$W/remote/files/2026-03-01_030000")" same
echo "ALL OK"
