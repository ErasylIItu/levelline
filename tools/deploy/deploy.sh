#!/bin/bash
# Publishes Level Line to Cloudflare Pages (project "levelline", https://levelline.pages.dev).
# Usage, from Git Bash in the project folder:   bash tools/deploy/deploy.sh r54 r55
#   <old> <new> = version tag: every ?v=<old> in index.html becomes ?v=<new>, so browsers take the new files.
# Needs: Node.js, and wrangler signed in to the Cloudflare account that owns the project (npx wrangler login).
# Only the site's own files go out, from a clean temporary copy (no tools, reports, git or the Instagram source photo).
set -e
OLD="$1"; NEW="$2"
[ -n "$OLD" ] && [ -n "$NEW" ] || { echo "usage: deploy.sh <old version> <new version>, e.g. r54 r55"; exit 1; }
cd "$(dirname "$0")/../.."
[ ! -f "docs/НЕ-ВЫКЛАДЫВАТЬ.md" ] || { cat "docs/НЕ-ВЫКЛАДЫВАТЬ.md"; exit 1; }
for f in prototype-r21/*.js; do node --check "$f"; done
sed -i "s/v=$OLD/v=$NEW/g" index.html
echo "tags in index.html: $(grep -c "v=$NEW" index.html)"
D="$(mktemp -d)"
cp -r index.html _headers styles.css level-line.svg fonts media prototype-r21 "$D/"
rm -f "$D/media/ui/login/source-instagram.jpg"
npx wrangler pages deploy "$D" --project-name levelline --branch main --commit-dirty=true
sleep 15
echo "live tags: $(curl -s https://levelline.pages.dev/ | grep -c "v=$NEW")"
# Right after a deploy a single file can answer 500 for a short time: run the check again before worrying.
for f in styles.css prototype-r21/*.js prototype-r21/vocab/index.json; do curl -s "https://levelline.pages.dev/$f?v=$NEW" | cmp -s - "$f" || echo "differs: $f"; done
rm -rf "$D"
echo "done: $NEW"
