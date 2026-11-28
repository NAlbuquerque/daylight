#!/bin/bash
set -euo pipefail

if [[ $(uname -s) != Darwin ]]; then
  printf 'Run this command on macOS.\n' >&2
  exit 1
fi

if [[ ${1:-} == --list ]]; then
  exec diskutil list external physical
fi

destination=${1:-}
if [[ $# != 1 || ! $destination =~ ^/dev/disk[1-9][0-9]*$ ]]; then
  printf 'Usage: bash deploy/flash-sd.sh --list | /dev/diskN\n' >&2
  exit 1
fi

imager='/Applications/Raspberry Pi Imager.app/Contents/MacOS/rpi-imager'
if [[ ! -x $imager ]]; then
  printf 'Install Raspberry Pi Imager in /Applications first.\n' >&2
  exit 1
fi

check_destination() {
  local info
  info=$(diskutil info -plist "$destination") || return 1
  [[ $(printf '%s\n' "$info" | plutil -extract Internal raw -o - -) == false
    && $(printf '%s\n' "$info" | plutil -extract WholeDisk raw -o - -) == true
    && $(printf '%s\n' "$info" | plutil -extract RemovableMedia raw -o - -) == true ]]
}

if ! check_destination; then
  printf 'Refusing to write. Select a whole external disk with removable media, such as an SD card in a USB reader.\n' >&2
  exit 1
fi

if [[ ! -t 0 ]]; then
  printf 'Run this command in a terminal so you can confirm the destination.\n' >&2
  exit 1
fi

image_url='https://downloads.raspberrypi.com/raspios_arm64/images/raspios_arm64-2026-10-06/2026-10-06-raspios-trixie-arm64.img.xz'
image_sha256='976766570bee2aaf3047dd78649cfe82abb8fe9687b7f15030cd533ba4e9f7a9'
temporary=$(mktemp -d)
image="$temporary/raspios-arm64.img.xz"
trap 'rm -f -- "$image"; rmdir -- "$temporary"' EXIT

printf 'Downloading Raspberry Pi OS (64-bit) with Desktop.\n'
curl --fail --location --retry 2 --proto '=https' --output "$image" "$image_url"
printf '%s  %s\n' "$image_sha256" "$image" | shasum -a 256 -c -

if ! check_destination; then
  printf 'The selected disk is no longer available as removable media.\n' >&2
  exit 1
fi
diskutil info "$destination"
printf '\nThis will erase every partition on %s. Type ERASE %s to continue: ' "$destination" "$destination"
read -r confirmation
if [[ $confirmation != "ERASE $destination" ]]; then
  printf 'Canceled. No data was written.\n'
  exit 1
fi
if ! check_destination; then
  printf 'The selected disk is no longer available as removable media.\n' >&2
  exit 1
fi

sudo "$imager" --cli "$image" "$destination"
