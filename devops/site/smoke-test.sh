#!/bin/sh
# smoke-test.sh: does the download site answer the way it should?
#
#   sh smoke-test.sh [site address] [version] [repo]
#   sh smoke-test.sh http://127.0.0.1:8081 0.2.4
#
# Prints one line per check, then RESULT. It exits with 1 when any check
# fails, so a pipeline (GitHub Actions, Jenkins) stops there.
# A download address only answers with a redirect: nothing is fetched from
# GitHub, so these checks never count as downloads there.
set -u

here=$(cd "$(dirname "$0")" && pwd)
base=${1:-http://127.0.0.1:8081}
version=${2:-$(cat "$here/VERSION")}
repo=${3:-Kshitijkb28/GitSwitch}
passed=0
failed=0

pass() { echo "ok    $1"; passed=$((passed + 1)); }
fail() { echo "FAIL  $1"; failed=$((failed + 1)); }

# A server needs a moment to start: wait up to 30 seconds for /health.
tries=0
until curl -fsS -o /dev/null "$base/health" 2>/dev/null; do
  tries=$((tries + 1))
  if [ "$tries" -ge 30 ]; then
    echo "FAIL  nothing answers at $base"
    echo "RESULT: the site is not reachable"
    exit 1
  fi
  sleep 1
done

if [ "$(curl -fsS "$base/health")" = "ok" ]; then pass "/health says ok"; else fail "/health says ok"; fi

page=$(curl -fsS "$base/" || true)
if echo "$page" | grep -q "GitSwitch <span class=\"version\">$version</span>"; then
  pass "the page shows GitSwitch $version"
else
  fail "the page shows GitSwitch $version"
fi
if echo "$page" | grep -q "answered by <code>[^<]" && ! echo "$page" | grep -q "<!--#"; then
  pass "the page names the copy that answered"
else
  fail "the page names the copy that answered"
fi

# Each download address must redirect to exactly this file of this release.
expect_redirect() {
  got=$(curl -s -o /dev/null -w '%{http_code} %{redirect_url}' "$base/download/$1")
  want="302 https://github.com/$repo/releases/download/v$version/$2"
  if [ "$got" = "$want" ]; then pass "/download/$1 -> $2"; else fail "/download/$1 -> $2 (got: $got)"; fi
}
expect_redirect windows "GitSwitch_${version}_x64-setup.exe"
expect_redirect windows-msi "GitSwitch_${version}_x64_en-US.msi"
expect_redirect macos "GitSwitch_${version}_universal.dmg"
expect_redirect linux-deb "GitSwitch_${version}_amd64.deb"
expect_redirect linux-appimage "GitSwitch_${version}_amd64.AppImage"
expect_redirect linux-rpm "GitSwitch-${version}-1.x86_64.rpm"
expect_redirect vscode "gitswitch-${version}.vsix"
expect_redirect checksums "SHA256SUMS.txt"

code=$(curl -s -o /dev/null -w '%{http_code}' "$base/no-such-page")
if [ "$code" = "404" ]; then pass "an unknown address answers 404"; else fail "an unknown address answers 404 (got: $code)"; fi

headers=$(curl -sI "$base/")
if echo "$headers" | grep -qi '^x-content-type-options: nosniff'; then
  pass "security headers are sent"
else
  fail "security headers are sent"
fi
if echo "$headers" | grep -qi '^server: nginx.\{0,1\}$'; then
  pass "the Nginx version stays hidden"
else
  fail "the Nginx version stays hidden"
fi

if [ -n "$(curl -fsS "$base/whoami" || true)" ]; then pass "/whoami answers"; else fail "/whoami answers"; fi

if [ "$failed" -eq 0 ]; then
  echo "RESULT: all $passed checks passed"
else
  echo "RESULT: $failed of $((passed + failed)) checks FAILED"
  exit 1
fi
