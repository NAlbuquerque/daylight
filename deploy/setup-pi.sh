#!/usr/bin/env bash
set -euo pipefail

compatible_node() {
  local version
  [[ -x $1 ]] && version=$("$1" --version) &&
    [[ $version =~ ^v24\.([0-9]+)\.[0-9]+$ ]] &&
    (( 10#${BASH_REMATCH[1]} >= 12 ))
}

if [[ ${1:-} == --check-node ]]; then
  compatible_node "${2:-/opt/daylight/node/bin/node}"
  exit
fi

if [[ ${1:-} == --help ]]; then
  printf 'Usage: %s [daylight.tar.gz]\n' "${0##*/}"
  printf 'Install Daylight and optionally enable Chromium kiosk mode on Raspberry Pi OS.\n'
  exit 0
fi

if (( EUID == 0 )) || [[ ! -t 0 ]]; then
  printf 'Run this in a Pi terminal or SSH session as your desktop user, without sudo.\n' >&2
  exit 1
fi
if [[ $(dpkg --print-architecture 2>/dev/null) != arm64 ]] || ! command -v raspi-config >/dev/null; then
  printf 'This installer requires 64-bit Raspberry Pi OS.\n' >&2
  exit 1
fi

ask() {
  local answer
  read -r -p "$1 [y/N] " answer
  [[ $answer == [yY] || $answer == [yY][eE][sS] ]]
}

configure_games_mount() {
  local device uuid target=/mnt/batocera entries
  device=$(sudo /usr/local/sbin/daylight-games --unmounted-share) || return 1
  [[ $device =~ ^/dev/sd[a-z]+[0-9]+$ ]] || return 0
  uuid=$(sudo blkid -s UUID -o value "$device") || return 1
  [[ $uuid =~ ^[[:xdigit:]]{8}(-[[:xdigit:]]{4}){3}-[[:xdigit:]]{12}$ ]] || return 1
  entries=$(sudo findmnt --fstab --evaluate -rn -o SOURCE,TARGET) || return 1
  if awk -v dev="$device" -v dir="$target" '$1 == dev || $2 == dir {found=1} END {exit !found}' <<< "$entries"; then
    return 0
  fi
  if [[ -e $target || -L $target ]]; then
    printf 'Leaving existing %s unchanged. See the Pi guide for SHARE setup.\n' "$target"
    return 0
  fi
  if ask "Add a writable automatic mount for trusted Batocera SHARE ($uuid) at $target in /etc/fstab?"; then
    [[ $(sudo /usr/local/sbin/daylight-games --unmounted-share) == "$device" &&
       $(readlink -f "/dev/disk/by-uuid/$uuid") == "$device" ]] || return 1
    sudo mkdir "$target" || return 1
    printf '\nUUID=%s %s ext4 rw,nofail,nosuid,nodev,noexec,x-systemd.automount,x-systemd.device-timeout=5s 0 0\n' "$uuid" "$target" |
      sudo tee -a /etc/fstab >/dev/null || return 1
    sudo systemctl daemon-reload && sudo systemctl start mnt-batocera.automount
  fi
}

kiosk=false
if ask 'Open Daylight in Chromium automatically after desktop login?'; then
  if ! command -v labwc >/dev/null || [[ ! -f /etc/lightdm/lightdm.conf ]]; then
    printf 'Kiosk setup requires Raspberry Pi OS with Desktop (labwc and LightDM).\n' >&2
    exit 1
  fi
  kiosk=true
fi

staging=$(mktemp -d)
trap 'rm -rf -- "$staging"' EXIT
archive=${1:-${DAYLIGHT_RELEASE_ARCHIVE:-}}
packages=(curl ca-certificates xz-utils)
if grep -aq 'raspberrypi,5-model-b' /proc/device-tree/compatible; then
  packages+=(python3 mtools util-linux)
  if ! command -v vcmailbox >/dev/null || ! command -v vcgencmd >/dev/null; then
    packages+=(raspi-utils-core)
  fi
fi
if "$kiosk"; then packages+=(chromium wlr-randr wireplumber bluez); fi
if ! dpkg -s "${packages[@]}" > "$staging/packages" 2>/dev/null ||
    [[ $(grep -c '^Status: install ok installed$' "$staging/packages") != "${#packages[@]}" ]]; then
  sudo apt-get update
  sudo apt-get install -y "${packages[@]}"
fi

if [[ -z $archive ]]; then
  archive="$staging/daylight.tar.gz"
  curl -fLSs https://github.com/NAlbuquerque/daylight/releases/latest/download/daylight.tar.gz -o "$archive"
fi
mkdir "$staging/app"
tar -xzf "$archive" -C "$staging/app"
app="$staging/app"
for file in server/start.ts dist/index.html deploy/daylight.service deploy/daylight-kiosk .env.example; do
  if [[ ! -f $app/$file ]]; then
    printf 'The release is missing %s.\n' "$file" >&2
    exit 1
  fi
done

node=/opt/daylight/node/bin/node
if ! compatible_node "$node"; then
  node_archive=node-v24.22.3-linux-arm64.tar.xz
  curl -fLSs "https://nodejs.org/dist/v24.22.3/$node_archive" -o "$staging/$node_archive"
  printf '%s  %s\n' '6e51a2ada00f0011cc266f65d98922b403d7ad88f809ca2aa615a5fe1ce6e86c' "$staging/$node_archive" | sha256sum -c -
  sudo install -d /opt/daylight/node
  sudo tar --no-same-owner -xJf "$staging/$node_archive" --strip-components=1 -C /opt/daylight/node
fi

config=/etc/daylight/daylight.env
sudo install -d -m 755 /etc/daylight
if ! sudo test -e "$config"; then
  {
    printf '%s\n' '# Optional phone access on your home network.' \
      '# HOMECALENDAR_HOST=0.0.0.0' '# HOMECALENDAR_PIN=' ''
    sed '/^HOMECALENDAR_\(HOST\|PORT\|DATA_DIR\|PIN\)=/d' "$app/.env.example"
  } > "$staging/daylight.env"
  sudo install -m 600 "$staging/daylight.env" "$config"
fi
sudo chmod 600 "$config"
if ask "Edit $config now (calendar, Sonos, Home Assistant, and phone access)?"; then
  sudoedit "$config"
fi

sudo install -d /opt/daylight/app
sudo tar --no-same-owner -xzf "$archive" -C /opt/daylight/app
sudo install -m 644 "$app/deploy/daylight.service" /etc/systemd/system/daylight.service
sudo install -m 755 "$app/deploy/daylight-kiosk" /usr/local/bin/daylight-kiosk
if [[ -f $app/deploy/daylight-update.path ]]; then
  sudo install -m 755 "$app/deploy/daylight-update" /usr/local/sbin/daylight-update
  sudo install -m 644 "$app/deploy/daylight-update.path" "$app/deploy/daylight-update.service" /etc/systemd/system/
fi
if [[ -f $app/deploy/daylight-shutdown.path ]]; then
  sudo install -m 644 "$app/deploy/daylight-shutdown.path" "$app/deploy/daylight-shutdown.service" /etc/systemd/system/
fi
if [[ -f $app/deploy/daylight-reboot.path ]]; then
  sudo install -m 644 "$app/deploy/daylight-reboot.path" "$app/deploy/daylight-reboot.service" /etc/systemd/system/
fi
if [[ -f $app/deploy/daylight-games.path ]] && grep -aq 'raspberrypi,5-model-b' /proc/device-tree/compatible; then
  sudo install -m 755 "$app/deploy/daylight-games" /usr/local/sbin/daylight-games
  if [[ -f $app/deploy/DAYLIGHT ]]; then
    sudo install -m 755 "$app/deploy/DAYLIGHT" /usr/local/sbin/DAYLIGHT
    configure_games_mount || printf 'Check the SHARE mount in /etc/fstab before using direct play.\n' >&2
    if ask 'Install direct play on the connected trusted Batocera SSD? Requires writable SHARE'; then
      sudo /usr/local/sbin/daylight-games --install-player || printf 'Direct play setup failed. Check the SHARE mount and retry with sudo /usr/local/sbin/daylight-games --install-player.\n' >&2
    fi
  fi
  sudo install -m 644 "$app/deploy/daylight-games.path" "$app/deploy/daylight-games.service" /etc/systemd/system/
fi
sudo systemctl daemon-reload
if [[ -f /etc/systemd/system/daylight-games.path ]]; then sudo systemctl enable --now daylight-games.path; fi
if [[ -f $app/deploy/daylight-reboot.path ]]; then sudo systemctl enable --now daylight-reboot.path; fi
if [[ -f $app/deploy/daylight-update.path ]]; then sudo systemctl enable --now daylight-update.path; fi
if [[ -f $app/deploy/daylight-shutdown.path ]]; then sudo systemctl enable --now daylight-shutdown.path; fi
sudo systemctl enable daylight
sudo systemctl reset-failed daylight
if ! sudo systemctl restart daylight ||
   ! curl --retry 10 --retry-connrefused --retry-delay 1 --max-time 3 -fsS http://127.0.0.1:4173/api/layout >/dev/null; then
  printf 'Daylight failed to respond on port 4173. Check the service log below.\n' >&2
  sudo journalctl -u daylight -b -n 30 --no-pager
  exit 1
fi

printf 'Daylight is running at http://127.0.0.1:4173/\n'
if "$kiosk"; then
  autostart="${XDG_CONFIG_HOME:-$HOME/.config}/labwc/autostart"
  mkdir -p "$(dirname "$autostart")"
  if [[ ! -e $autostart && -f /etc/xdg/labwc/autostart ]]; then
    cp /etc/xdg/labwc/autostart "$autostart"
  fi
  if ! grep -Fqx '/usr/local/bin/daylight-kiosk &' "$autostart" 2>/dev/null; then
    printf '\n%s\n' '/usr/local/bin/daylight-kiosk &' >> "$autostart"
  fi
  sudo raspi-config nonint do_boot_behaviour B4
  printf 'Chromium kiosk will open after the next desktop login.\n'
  if ask 'Reboot now?'; then sudo reboot; fi
fi
