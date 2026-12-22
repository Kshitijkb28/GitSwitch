#!/bin/sh
# build-site.sh: turn the page templates into the finished download site.
#
#   sh build-site.sh <out-dir> [version] [repo]
#
# version defaults to the VERSION file next to this script, repo to
# Kshitijkb28/GitSwitch. It writes
#   <out-dir>/html/           the pages, with the version and links filled in
#   <out-dir>/downloads.conf  one Nginx redirect per installer
#
# Plain sh, not bash: it runs in the small Alpine image (lesson 3), in Ubuntu
# (lesson 9) and on CI machines.
set -eu

here=$(cd "$(dirname "$0")" && pwd)
out=${1:?usage: build-site.sh <out-dir> [version] [repo]}
version=${2:-$(cat "$here/VERSION")}
repo=${3:-Kshitijkb28/GitSwitch}

# Both values end up inside a web page and an Nginx config: anything but a
# plain version number and owner/name is refused.
echo "$version" | grep -Eq '^[0-9]+\.[0-9]+\.[0-9]+$' || { echo "not a version: $version" >&2; exit 1; }
echo "$repo" | grep -Eq '^[A-Za-z0-9_.-]+/[A-Za-z0-9_.-]+$' || { echo "not owner/name: $repo" >&2; exit 1; }

mkdir -p "$out/html"
cp -R "$here/src/." "$out/html/"
for page in "$out/html/"*.html; do
  sed -i "s|{{VERSION}}|$version|g; s|{{REPO}}|$repo|g" "$page"
done

# Each short address (/download/windows, ...) answers with a redirect to the
# file on GitHub, so every download shows up in this site's own logs.
base="https://github.com/$repo/releases/download/v$version"
{
  echo "# Written by build-site.sh for GitSwitch $version. Edit the script, not this file."
  while read -r name file; do
    echo "location = /download/$name { return 302 $base/$file; }"
  done <<EOF
windows         GitSwitch_${version}_x64-setup.exe
windows-msi     GitSwitch_${version}_x64_en-US.msi
macos           GitSwitch_${version}_universal.dmg
linux-deb       GitSwitch_${version}_amd64.deb
linux-appimage  GitSwitch_${version}_amd64.AppImage
linux-rpm       GitSwitch-${version}-1.x86_64.rpm
vscode          gitswitch-${version}.vsix
checksums       SHA256SUMS.txt
EOF
} > "$out/downloads.conf"

echo "built the GitSwitch $version site in $out"
