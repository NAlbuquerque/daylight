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
  --banner:js='import { createRequire } from "node:module"; const require = createRequire(import.meta.url);' \
  --outfile="$staging/server/start.ts"

mkdir "$staging/licenses"
for dependency in node-ical rrule-temporal sax temporal-polyfill temporal-spec temporal-utils tsdav xml-js heic-to \
  @fontsource/nunito @fontsource/kalam @fontsource/amatic-sc @fontsource/courier-prime; do
  for license in node_modules/"$dependency"/LICENSE* node_modules/"$dependency"/dist/LICENSE*; do
    if [ -f "$license" ]; then cp "$license" "$staging/licenses/${dependency##*/}-$(basename "$license")"; fi
  done
done

mkdir -p "$staging/deploy"
printf '%s\n' "${DAYLIGHT_RELEASE_TAG:-dev}" > "$staging/deploy/release-version"

tar -czf "$archive" -C "$staging" server licenses -C "$repo" \
  dist package.json deploy README.md .env.example -C "$staging" deploy/release-version
