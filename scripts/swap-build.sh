#!/usr/bin/env bash
# Build beside the running site, then change places. Building into .next took files away from the live process, and a
# visitor or Googlebot got a 500 while it ran. The previous build's hashed files stay for 60 days, because Google still asks
# for the ones named in the pages it read last week. A new build that does not answer goes back to the old one.
set -euo pipefail
cd "$(dirname "$0")/.."
export PATH="$HOME/nodejs/bin:$PATH"
PORT=3010
answers() { for p in / /blog/ /contact/ /sitemap.xml; do [ "$(curl -sL -o /dev/null -m 20 -w '%{http_code}' "http://127.0.0.1:$PORT$p")" = 200 ] || return 1; done; }
wait_up() { for _ in $(seq 1 30); do answers && return 0; sleep 2; done; return 1; }

rm -rf .next.build
NEXT_DIST=.next.build npm run build
[ -s .next.build/BUILD_ID ]
find .next/static -type f -mtime -60 -printf '%P\0' | while IFS= read -r -d '' f; do
  [ -e ".next.build/static/$f" ] || { mkdir -p ".next.build/static/$(dirname "$f")"; cp -p ".next/static/$f" ".next.build/static/$f"; }
done
rm -rf .next.prev
mv .next .next.prev && mv .next.build .next
pm2 restart dr-hod >/dev/null
wait_up && { echo "new build is live"; exit 0; }
echo "the new build does not answer, the previous one is back"
mv .next .next.failed.$$ && mv .next.prev .next
pm2 restart dr-hod >/dev/null
exit 1
