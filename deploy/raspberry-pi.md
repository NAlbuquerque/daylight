# Daylight on Raspberry Pi 5

## 1. Create the bootable SD card

Use [Raspberry Pi OS (64-bit) with Desktop](https://www.raspberrypi.com/software/raspberry-pi-desktop/). The Desktop edition provides the graphical session for Chromium. On your Mac, install [Raspberry Pi Imager](https://www.raspberrypi.com/software/) in Applications and insert the microSD card in a USB reader.

From the Daylight project folder:

```sh
bash deploy/flash-sd.sh --list
bash deploy/flash-sd.sh /dev/diskN
```

Replace `/dev/diskN` with your card’s whole-disk identifier. **This erases the selected card.** If you are unsure, list the disks before and after inserting the card. The helper checks that the target is an external removable disk, verifies the downloaded image, and asks you to type the disk identifier before writing. Imager verifies the write.

For headless setup, use the [Imager app’s customization screen](https://www.raspberrypi.com/documentation/computers/imager.html#customise-your-operating-system) to set networking, the username, and SSH before writing. The command-line helper leaves those settings to the first-boot wizard.

## 2. Boot the Pi and set portrait orientation

Insert the card into the Pi. Connect the touchscreen’s HDMI and USB touch connections, plus a keyboard for setup. Complete first boot with a local user and set the hostname to `daylight` if you want to use the examples below. Enable SSH if you plan to transfer the build from your Mac.

In Raspberry Pi OS’s display settings, rotate the display into portrait and confirm that tapping all four corners lands in the right places. Configure boot to **Desktop** and enable **Desktop Auto Login** for the user who will run the display. See [Raspberry Pi OS configuration](https://www.raspberrypi.com/documentation/computers/configuration.html).

## 3. Install Daylight

Use a tagged `daylight.tar.gz` release when available, or build the same bundle on your Mac. Substitute your Pi username and host if different:

```sh
npm ci
npm run build
npm run package:pi -- /tmp/daylight.tar.gz
scp /tmp/daylight.tar.gz kiosk@daylight.local:/tmp/
```

On the Pi, install Chromium and a verified Node.js 24 LTS ARM64 runtime:

```sh
sudo apt update
sudo apt install chromium curl ca-certificates xz-utils

node_version=v24.22.3
node_archive="node-$node_version-linux-arm64.tar.xz"
staging=$(mktemp -d)
curl --fail --location "https://nodejs.org/dist/$node_version/$node_archive" -o "$staging/$node_archive"
printf '%s  %s\n' '6e51a2ada00f0011cc266f65d98922b403d7ad88f809ca2aa615a5fe1ce6e86c' "$staging/$node_archive" | sha256sum -c - &&
  sudo install -d /opt/daylight/node &&
  sudo tar -xJf "$staging/$node_archive" --strip-components=1 -C /opt/daylight/node
/opt/daylight/node/bin/node --version
```

[Official Node.js downloads](https://nodejs.org/en/download)

Install the app and enable its service:

```sh
sudo install -d /opt/daylight/app
sudo tar --no-same-owner -xzf /tmp/daylight.tar.gz -C /opt/daylight/app
sudo install -m 644 /opt/daylight/app/deploy/daylight.service /etc/systemd/system/daylight.service
sudo install -m 755 /opt/daylight/app/deploy/daylight-kiosk /usr/local/bin/daylight-kiosk
sudo systemctl daemon-reload
sudo systemctl enable --now daylight
curl --fail --silent http://127.0.0.1:4173/api/layout
```

## 4. Start the wall view automatically

Run this as the desktop kiosk user:

```sh
autostart="${XDG_CONFIG_HOME:-$HOME/.config}/labwc/autostart"
mkdir -p "$(dirname "$autostart")"
if [ ! -e "$autostart" ] && [ -f /etc/xdg/labwc/autostart ]; then
  cp /etc/xdg/labwc/autostart "$autostart"
fi
if ! grep -Fqx '/usr/local/bin/daylight-kiosk &' "$autostart" 2>/dev/null; then
  printf '\n%s\n' '/usr/local/bin/daylight-kiosk &' >> "$autostart"
fi
sudo reboot
```

After reboot, Chromium opens the wall view as soon as Daylight responds. The service keeps the SQLite layout under `/var/lib/daylight` across restarts and app updates. See the [official Raspberry Pi kiosk guide](https://www.raspberrypi.com/tutorials/how-to-use-a-raspberry-pi-in-kiosk-mode/).

### Optional Apple Family Calendar

Follow [Connect Apple Family Calendar](../README.md#connect-apple-family-calendar). Add the three iCloud settings to `/etc/daylight/daylight.env`, then run `sudo chmod 600 /etc/daylight/daylight.env` and `sudo systemctl restart daylight`. Calendar events appear on the Pi's local dashboard.

For live weather during onboarding, [set the forecast location](../README.md#set-the-forecast-location) in the same environment file. Restart Daylight and confirm it under **Settings → Server Setup**.

### Optional Google Maps travel estimates

Follow [Add Google Maps travel estimates](../README.md#add-google-maps-travel-estimates), using the same root-only environment file as the Apple Calendar setup. Restart the service to pick up the changes.

### Optional phone editing

Daylight listens on the Pi alone by default. To enable the phone editor, create a root-only configuration file:

```sh
sudo install -d -m 700 /etc/daylight
sudoedit /etc/daylight/daylight.env
```

Set `HOMECALENDAR_HOST=0.0.0.0` and `HOMECALENDAR_PIN=` followed by a dedicated PIN of at least six digits. Then run `sudo chmod 600 /etc/daylight/daylight.env` and `sudo systemctl restart daylight`. Open `http://daylight.local:4173/` on your phone on the same trusted network. Use the Pi’s LAN IP address if its hostname does not resolve. Keep port 4173 off the public internet.

Check startup with `systemctl status daylight` and `journalctl -u daylight -b`. To return to the regular desktop on the next login, remove the `daylight-kiosk` line from the kiosk user’s `labwc/autostart` file.
