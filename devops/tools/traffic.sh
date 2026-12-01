#!/usr/bin/env bash
# traffic.sh: pretend to be visitors, so the graphs (lesson 7) and the logs
# (lesson 8) have something to show.
#
#   bash traffic.sh <site address> [seconds]
#   bash traffic.sh http://127.0.0.1:8083 60
#
# Visitors open the page, download installers and sometimes mistype an
# address. A download only follows the site's redirect, never GitHub's file:
# nothing is downloaded and GitHub's download counts don't change.
set -euo pipefail

base=${1:?usage: traffic.sh <site address> [seconds]}
seconds=${2:-60}

pages=(/ / / / /style.css /icon.png
       /download/windows /download/windows /download/windows /download/windows-msi
       /download/macos /download/macos /download/linux-deb /download/linux-appimage
       /download/linux-rpm /download/vscode /download/checksums
       /downloads /old-page /whoami)
browsers=("Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/142.0"
          "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_1) Safari/605.1"
          "Mozilla/5.0 (X11; Ubuntu; Linux x86_64; rv:145.0) Firefox/145.0"
          "curl/8.5.0")

end=$((SECONDS + seconds))
sent=0
while [ "$SECONDS" -lt "$end" ]; do
  page=${pages[RANDOM % ${#pages[@]}]}
  browser=${browsers[RANDOM % ${#browsers[@]}]}
  curl -s -o /dev/null -A "$browser" "$base$page" || true
  sent=$((sent + 1))
  sleep "0.$((RANDOM % 4))"
done
echo "sent $sent requests to $base in $seconds seconds"
