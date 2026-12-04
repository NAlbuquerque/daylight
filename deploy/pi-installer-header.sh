#!/bin/sh
set -eu

staging=$(mktemp -d)
trap 'rm -rf -- "$staging"' EXIT
payload=$(awk '/^__DAYLIGHT_ARCHIVE__$/ { print NR + 1; exit }' "$0")
if [ -z "$payload" ]; then
  printf 'The installer archive is missing.\n' >&2
  exit 1
fi
tail -n +"$payload" "$0" > "$staging/daylight.tar.gz"
tar -xzf "$staging/daylight.tar.gz" -C "$staging" deploy/setup-pi.sh
DAYLIGHT_RELEASE_ARCHIVE="$staging/daylight.tar.gz" bash "$staging/deploy/setup-pi.sh" "$@"
exit 0
__DAYLIGHT_ARCHIVE__
