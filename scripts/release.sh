#!/bin/sh
# Builds every installer on an Apple silicon Mac and puts them into the version's draft release. The merge into main publishes it.
# Linux is built in Docker, because its terminal part has to be compiled there.   scripts/release.sh --keep <folder> only builds.
set -e
cd "$(dirname "$0")/.."
[ "$(uname -sm)" = "Darwin arm64" ] || { echo "This needs an Apple silicon Mac."; exit 1; }
[ -z "$(git status --porcelain)" ] || { echo "Commit your changes first."; exit 1; }
docker info >/dev/null 2>&1 || { echo "Start Docker first."; exit 1; }
V=$(node -p 'require("./package.json").version')
if [ "$1" = --keep ]; then OUT=$2; mkdir -p "$OUT"; else
  OUT=$(mktemp -d); trap 'rm -rf "$OUT"' EXIT
  D=$(gh release view "v$V" --json isDraft --jq .isDraft 2>/dev/null || echo none); [ "$D" != false ] || { echo "$V is already published."; exit 1; }
fi
npm test   # compiles too
npx electron-builder --mac dmg zip --arm64 --x64 --publish never -c.directories.output="$OUT/mac"
npx electron-builder --win --publish never -c.directories.output="$OUT/win"
mkdir -p "$OUT/linux"; git archive HEAD | docker run --rm -i --platform linux/amd64 -v "$OUT/linux:/out" node:24-bookworm sh -ec '
  mkdir /w && cd /w && tar x && npm ci --no-audit --no-fund && npm run compile && npx electron-builder --linux --x64 --publish never && cp dist/*.AppImage dist/*.deb dist/*.tar.gz /out'
node app/tests/app.js "$OUT/mac/mac-arm64/Ground Control.app/Contents/MacOS/Ground Control" "$OUT/shots"   # Intel, Windows and Linux are walked through on GitHub, on real ones
mkdir -p "$OUT/files"; mv "$OUT"/mac/*.dmg "$OUT"/mac/*.zip "$OUT"/win/*.exe "$OUT"/win/*.zip "$OUT"/linux/* "$OUT/files"
(cd "$OUT/files" && shasum -a 256 -- * | tee SHA256SUMS.txt)
[ "$1" != --keep ] || exit 0
[ "$D" = none ] || gh release delete "v$V" --yes
gh release create "v$V" "$OUT"/files/* --draft --target "$(git rev-parse HEAD)" --title "Ground Control $V" --notes-file "docs/releases/$V.md"
echo "Ready: the draft of $V has every file."
