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
    && $(printf '%s\n' "$info" | plutil -extract WholeDisk raw -o - -) == true ]]
}

if ! check_destination; then
  printf 'Refusing to write. Select a whole external disk, such as an SD card in a USB reader.\n' >&2
  exit 1
fi

if [[ ! -t 0 ]]; then
  printf 'Run this command in a terminal so you can confirm the destination.\n' >&2
  exit 1
fi

default_image=$(find "$HOME/Downloads" -maxdepth 1 -name '*raspios*.img.xz' -print -quit 2>/dev/null || true)
if [[ -n $default_image ]]; then
  printf 'Enter path to Raspberry Pi OS image [default: %s]: ' "$default_image"
else
  printf 'Enter path to Raspberry Pi OS image (.img or .img.xz): '
fi
read -r image_input
image=${image_input:-$default_image}
image="${image/#\~/$HOME}"
image="${image%\'}"
image="${image#\'}"
image="${image%\"}"
image="${image#\"}"

if [[ -z $image || ! -f $image ]]; then
  printf 'Image file not found: %s\n' "${image:-<empty>}" >&2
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
  printf 'The selected disk is no longer available.\n' >&2
  exit 1
fi

diskutil unmountDisk "$destination"
sudo "$imager" --cli --debug --enable-writing-system-drives "$image" "$destination"

diskutil unmountDisk "$destination" || true
printf '\nFlashing complete. Verifying partition layout:\n'
diskutil list "$destination"
