#!/usr/bin/env bash
# Puts the files back from one month's folder: restore-files.sh <folder with files_*.age> <volumes folder> <private key file>
# Run as root on the new server (the files belong to root there). Order matters: the full copy, then every night after it.
# Files deleted on the site between the copies are deleted here too, so give it an EMPTY volumes folder, never the live one.
set -euo pipefail
FROM=$1; TO=$2; KEY=$3; AGE=${AGE:-/usr/local/bin/age}
[ -z "$(find "$TO/storage" -type f ! -name .gitkeep 2>/dev/null | head -1)" ] || { echo "$TO/storage уже содержит файлы, остановка"; exit 2; }
mapfile -t ALL < <(find "$FROM" -maxdepth 1 -name 'files_*.age' | sort)
[ "${#ALL[@]}" -gt 0 ] && [[ ${ALL[0]} == *_full.tar.age ]] || { echo "первой должна быть полная копия"; exit 3; }
mkdir -p "$TO"
for a in "${ALL[@]}"; do "$AGE" -d -i "$KEY" "$a" | { [[ $a == *.gz.age ]] && gzip -d || cat; } | tar -C "$TO" --xattrs --xattrs-include='user.*' --listed-incremental=/dev/null -xpf -; echo "ok ${a##*/}"; done
echo "файлов: $(find "$TO/storage" -type f | wc -l)"
