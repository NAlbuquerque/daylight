#!/bin/sh
set -eu

staging=$(mktemp -d)
trap 'rm -rf "$staging"' EXIT
repo=$(pwd)
archive=${1:-daylight.tar.gz}
case "$archive" in
  /*) ;;
  *) archive="$repo/$archive" ;;
esac

# Bundle the server dependencies so the same archive runs on Pi without npm.
./node_modules/.bin/esbuild server/start.ts --bundle --platform=node --format=esm \
  --target=node24 --legal-comments=eof \
  --banner:js='import { createRequire as createBundleRequire } from "node:module"; const require = createBundleRequire(import.meta.url);' \
  --outfile="$staging/server/start.ts"

./node_modules/.bin/esbuild server/audioDesktop.ts --bundle --platform=node --format=esm \
  --target=node24 --outfile="$staging/server/audioDesktop.mjs"

# peer-dial loads its XML templates relative to its lib directory.
mkdir -p "$staging/server/lib"
cp -R node_modules/@patrickkfkan/peer-dial/xml "$staging/server/"
./node_modules/.bin/esbuild server/cast-worker.ts --minify-identifiers --bundle --platform=node --format=esm \
  --target=node24 --legal-comments=eof \
  --banner:js='import { createRequire as createBundleRequire } from "node:module"; const require = createBundleRequire(import.meta.url), __dirname = import.meta.dirname + "/lib";' \
  --outfile="$staging/server/cast-worker.ts"

mkdir "$staging/licenses"
for dependency in @patrickkfkan/peer-dial @patrickkfkan/peer-ssdp youtubei.js express ejs node-ical rrule-temporal sax temporal-polyfill temporal-spec temporal-utils tsdav xml-js fflate heic-to \
  @fontsource/nunito @fontsource/kalam @fontsource/amatic-sc @fontsource/courier-prime; do
  for license in node_modules/"$dependency"/LICENSE* node_modules/"$dependency"/dist/LICENSE*; do
    if [ -f "$license" ]; then cp "$license" "$staging/licenses/${dependency##*/}-$(basename "$license")"; fi
  done
done

mkdir -p "$staging/deploy"
printf '%s\n' "${DAYLIGHT_RELEASE_TAG:-dev}" > "$staging/deploy/release-version"

tar -czf "$archive" -C "$staging" server licenses -C "$repo" \
  dist package.json deploy README.md .env.example -C "$staging" deploy/release-version
