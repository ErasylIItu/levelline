#!/usr/bin/env bash
# The files part of the night copy (called by backup.sh): lesson media, voice and photo answers.
# A file never changes after the upload, so: one full copy a month, every other night only the new files (GNU tar incremental).
# One month = one folder ("chain") $OUT/files/<date of the full copy>/: files_*_full.tar.age, then files_*_new.tar.gz.age
# (every night lists all the folders again, ~1.5 KB each before gzip; voice and pictures themselves do not compress).
# Restoring needs the whole folder, in order: restore-files.sh.
# --xattrs: Supabase keeps the type of a file (audio/webm...) in its extended attributes; a plain tar loses them.
# With a second place (rclone remote "copy2") the archives leave this disk after a checked upload; 2 chains are kept there.
# Prints one line for the Telegram message. "files-copy.sh --full" starts a new full copy now.
set -euo pipefail
SRC=${SRC:-/opt/levelline/supabase-project/volumes}
OUT=${OUT:-/var/backups/levelline}
RECIPIENT_FILE=${RECIPIENT_FILE:-/etc/levelline/backup-recipient.txt}
REMOTE=${REMOTE:-copy2:levelline-backups/$(hostname)}
AGE=${AGE:-/usr/local/bin/age}
STAMP=${STAMP:-$(date +%Y-%m-%d_%H%M%S)}
F=$OUT/files; mkdir -p "$F"
LOCK=$F/.lock; exec 9>"$LOCK"; flock -n 9 || { echo "копия файлов уже идёт" >&2; exit 8; }
rm -rf "$F"/.tmp.*; TMP=$(mktemp -d -p "$F" .tmp.XXXXXX); trap 'rm -rf "$TMP"' EXIT

free_mb() { df --output=avail -BM "$OUT" | tail -1 | tr -dc 0-9; }
remote_on() { rclone listremotes 2>/dev/null | grep -c "^${REMOTE%%:*}:" >/dev/null; }

CHAIN=$(find "$F" -mindepth 1 -maxdepth 1 -type d -name '20*' -printf '%f\n' | sort | tail -1)
[ -n "$CHAIN" ] && [ ! -s "$F/$CHAIN/state.snar" ] && CHAIN=""          # a full copy that never finished
KIND=new; NOTE=""
[ -z "$CHAIN" ] && KIND=full
[ "${1:-}" = --full ] && KIND=full
[ -n "$CHAIN" ] && [ "${CHAIN:0:7}" != "${STAMP:0:7}" ] && KIND=full
if [ $KIND = full ]; then
  NEED=$(( $(du -sm "$SRC/storage" | cut -f1) + 5120 ))
  if [ "$(free_mb)" -lt "$NEED" ]; then
    [ -n "$CHAIN" ] && [ "${1:-}" != --full ] || { echo "нет места для полной копии файлов" >&2; exit 4; }
    KIND=new; NOTE=", ⚠️ для новой полной копии мало места, продолжаю прежнюю"
  fi
fi
[ $KIND = full ] && NEW=$STAMP || { NEW=$CHAIN; cp "$F/$CHAIN/state.snar" "$TMP/state.snar"; }

# tar's exit code 1 only means "a file appeared or went away while reading" (a student is uploading): the next night takes it.
NAME=files_${STAMP}_$KIND; EXT=tar.age; PACK=cat
[ $KIND = new ] && { EXT=tar.gz.age; PACK="gzip -1"; }
set +e
nice -n 19 ionice -c3 tar -C "$SRC" --xattrs --xattrs-include='user.*' --no-check-device --listed-incremental="$TMP/state.snar" -cf - storage 2>"$TMP/err" \
  | tee >(tar -tf - 2>/dev/null | grep -v '/$' > "$TMP/list"; echo "${PIPESTATUS[0]}" > "$TMP/readable") \
  | nice -n 19 $PACK \
  | nice -n 19 "$AGE" -R "$RECIPIENT_FILE" > "$TMP/$NAME.$EXT"
RC=("${PIPESTATUS[@]}")
set -e
[ "${RC[0]}" -le 1 ] && [ "${RC[1]}" = 0 ] && [ "${RC[2]}" = 0 ] && [ "${RC[3]}" = 0 ] || { cat "$TMP/err" >&2; echo "tar/tee/gzip/age: ${RC[*]}" >&2; exit 6; }
for _ in $(seq 50); do [ -s "$TMP/readable" ] && break; sleep 0.2; done
[ "$(cat "$TMP/readable" 2>/dev/null)" = 0 ] || { echo "архив файлов не читается" >&2; exit 6; }
COUNT=$(wc -l < "$TMP/list")

mkdir -p "$F/$NEW"
gzip -c "$TMP/list" > "$F/$NEW/$NAME.list.gz"
mv "$TMP/$NAME.$EXT" "$F/$NEW/$NAME.$EXT"
mv "$TMP/state.snar" "$F/$NEW/state.snar"                                 # last: only now the next night may build on this copy
SIZE=$(du -h "$F/$NEW/$NAME.$EXT" | cut -f1)

WHERE="второе место не настроено"
if remote_on; then
  rclone copy "$F/$NEW" "$REMOTE/files/$NEW" --include '*.age' --retries 5 -q
  rclone check "$F/$NEW" "$REMOTE/files/$NEW" --one-way --include '*.age' -q    # the same size and checksum, or stop here
  find "$F/$NEW" -name '*.age' -delete
  WHERE="отправлено во второе место"
  # A key without the right to delete is safer; then the storage's own rule removes old copies
  rclone lsf --dirs-only "$REMOTE/files" | sort | head -n -2 | while read -r d; do rclone purge "$REMOTE/files/${d%/}" -q || true; done
fi
# The new full copy is complete and in its place: older months are not needed on this disk
find "$F" -mindepth 1 -maxdepth 1 -type d -name '20*' ! -name "$NEW" -exec rm -rf {} +
[ $KIND = full ] && WORD="полная копия" || WORD="только новые"
echo "$WORD, $COUNT шт., $SIZE, $WHERE$NOTE"
