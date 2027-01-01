# Daylight on Raspberry Pi 5

## 1. Create the bootable SD card

Use [Raspberry Pi OS (64-bit) with Desktop](https://www.raspberrypi.com/software/raspberry-pi-desktop/). The Desktop edition provides the graphical session for Chromium. On your Mac, install [Raspberry Pi Imager](https://www.raspberrypi.com/software/) in Applications and insert the microSD card in a USB reader.

From the Daylight project folder:

```sh
bash deploy/flash-sd.sh --list
bash deploy/flash-sd.sh /dev/diskN
```

Replace `/dev/diskN` with your card’s whole-disk identifier. **This erases the selected card.** If you are unsure, list the disks before and after inserting the card. The helper checks that the target is a whole external disk, prompts for a local Raspberry Pi OS image, and asks you to type the disk identifier before writing. It lists the resulting partitions after flashing.

For headless setup, use the [Imager app’s customization screen](https://www.raspberrypi.com/documentation/computers/imager.html#customise-your-operating-system) to set networking, the username, and SSH before writing. The command-line helper leaves those settings to the first-boot wizard.

## 2. Boot the Pi and set portrait orientation

Insert the card into the Pi. Connect the touchscreen’s HDMI and USB touch connections, plus a keyboard for setup. Complete first boot with a local user and set the hostname to `daylight` if you want to use the examples below. Enable SSH if you plan to run the installer from your Mac.

In Raspberry Pi OS’s display settings, rotate the display into portrait and confirm that tapping all four corners lands in the right places. The installer can enable desktop auto login and launch Chromium when the desktop starts.

## 3. Install Daylight

On the Pi, sign in or SSH as the account that will run the desktop. Download and launch the interactive installer:

```sh
curl -fLO https://github.com/NAlbuquerque/daylight/releases/latest/download/daylight-pi.run
sh ./daylight-pi.run
```

The installer unpacks the release, installs Node.js 24 if needed, and enables and starts the Daylight service. It asks whether to configure desktop auto login and open Chromium in kiosk mode, whether to edit the integration settings, and whether to reboot after kiosk setup. The first run creates `/etc/daylight/daylight.env` from the release template. Future runs preserve that file and the layout database in `/var/lib/daylight`.

Once the desktop logs in, the kiosk launcher waits for Daylight and opens `http://127.0.0.1:4173/`. If you skipped kiosk setup, open that address manually on the Pi.

On the Pi touchscreen, open the App Tray and tap **Settings → Browser → Exit kiosk mode**. Daylight reopens in a regular Chromium window so you can use the desktop. In that window, use **Settings → Browser → Enter kiosk mode** to go full screen again. Enter the edit PIN if prompted. After updating an existing installation to a release with this control, reboot the Pi or log out and back in once to start the updated launcher.

**Settings → Sound & Bluetooth** on the wall and phone uses the desktop kiosk launcher. After upgrading, log out and back in once to load the new launcher. For existing installations, check that `wpctl` and `bluetoothctl` are installed (`sudo apt install wireplumber bluez`) and that the desktop uses PipeWire. Turn on Bluetooth and pair new devices in Raspberry Pi OS. Daylight can reconnect paired devices and control the default output. If sound stays on HDMI, select the speaker as the default output on the desktop.

If you already have a release archive containing `deploy/setup-pi.sh`, you can run it against that archive:

```sh
tar -xzf daylight.tar.gz deploy/setup-pi.sh
bash deploy/setup-pi.sh "$PWD/daylight.tar.gz"
```

### Lock the wall orientation

The kiosk installer includes `wlr-randr`. After updating an existing kiosk, log out and back in or reboot once to start the new launcher. If Daylight reports that the tool is missing, run `sudo apt install wlr-randr` on the Pi.

1. In Raspberry Pi OS display settings, associate the USB touchscreen with its HDMI display. Verify that all four corners respond in portrait. Daylight uses the desktop’s touch mapping and preserves custom calibration.
2. On the wall, open **Settings → Wall display → Display orientation**. On the phone console, open **Settings → Wall display**. If the picture is correct, tap **Lock current orientation**. This saves the current connector and rotation in the Pi’s SQLite database.
3. To change rotation, select a direction and tap **Preview rotation**. Test touch before tapping **Keep orientation**. If the controls are hard to reach, use the phone or wait 30 seconds for the previous rotation to return.

The launcher checks the locked connector at startup and during regular kiosk check-ins. It waits for one enabled physical display and leaves other connectors alone. If you move the cable, remove the old lock and lock the new connector. Choose **Automatic → Remove lock** to stop enforcing a rotation. Automatic leaves the current picture in place and allows the desktop to manage it.

### Optional MPU-6050 automatic rotation

The Pi release includes `deploy/daylight-auto-rotate`. It uses the MPU-6050 accelerometer to switch between two calibrated display positions. The helper waits for a steady reading before rotating the screen.

1. Shut down and unplug the Pi. Mount the sensor firmly to the display. For a breakout with `VCC`, `GND`, `SDA`, and `SCL` labels, use these **physical** Pi 5 pin numbers. [MPU-6050 breakout wiring](https://joy-it.net/files/files/Produkte/SEN-MPU6050/SEN-MPU6050_Manual_2024-04-15.pdf#page=2)

   | MPU-6050 label | Pi 5 physical pin |
   | --- | --- |
   | `VCC` | **17** (3.3 V) |
   | `GND` | **14** (ground) |
   | `SDA` | **3** (GPIO 2) |
   | `SCL` | **5** (GPIO 3) |

2. Boot the Pi. Run `sudo raspi-config`, enable **Interface Options → I2C**, and reboot. Run `sudo apt install python3-smbus wlr-randr`. If the helper reports a permissions error, run `sudo usermod -aG i2c "$USER"` as the desktop account and log out and back in. The SEN0610 can run alongside it on UART.
3. In Daylight, choose **Settings → Wall display → Display orientation → Automatic → Remove lock** if an orientation is locked. Then run `wlr-randr` from the Pi desktop to find the connector name and the current `Transform`. Use the transform that makes the picture upright in each position. A landscape-native display typically uses `normal` or `180` for landscape.
4. From the desktop terminal, run `/opt/daylight/app/deploy/daylight-auto-rotate --read-axes`. Hold the display still in portrait and then in landscape. In each position, record the axis with the largest absolute reading and its sign. Press **Ctrl+C** when done. The default mapping is `-y` for portrait and `-x` for landscape. For a different mount, pass options like `--portrait-axis=-x --landscape-axis=+y`. If the sensor is set to address `0x69`, pass `--address 0x69` for calibration and normal use.
5. Run the helper in the desktop terminal with your connector and transforms. This example uses `90` for portrait and `normal` for landscape.

   ```sh
   /opt/daylight/app/deploy/daylight-auto-rotate HDMI-A-1 90 normal
   ```

   Rotate the display both ways and check that all four corners respond to touch in each position. Press **Ctrl+C** to stop the test.
6. To start it at desktop login, add the same command with a trailing `&` to `~/.config/labwc/autostart`. Replace any entry pointing to an earlier copy in `~/.local/bin` so one rotation helper runs. If you also use `daylight-presence`, leave its separate command in the file. Log out and back in or reboot to start both helpers.

   ```sh
   /opt/daylight/app/deploy/daylight-auto-rotate HDMI-A-1 90 normal &
   ```

### Check drag response and multi-touch

Exit kiosk mode and open `http://127.0.0.1:4173/?view=touch` in Chromium on the Pi. Drag two fingers in the box. This page runs without the dashboard or its provider requests.

- Two rings and a peak of at least 2 confirm that Chromium delivers separate touch contacts. Individual Daylight controls decide how to use them.
- If a finger registers as a mouse or the peak stays at 1, check the USB touch connection and the display’s touch mode. Compare with another multi-touch application on the Pi before changing Daylight.
- Compare ring movement with the same gesture on the dashboard. If both lag, check the display refresh rate and Pi load. If only the dashboard lags, record which cards are visible and which control you dragged.

For a comparison outside Chromium, drag a desktop window by its title bar with a finger, then with a mouse. If only touch lags, inspect the input stream with [libinput debug-events](https://manpages.debian.org/trixie/libinput-tools/libinput-debug-events.1.en.html). Install `libinput-tools` if needed. Run `sudo libinput list-devices` and use the touchscreen’s Kernel path in place of `/dev/input/eventN` below.

```sh
sudo libinput debug-events --device /dev/input/eventN
```

Hold one finger down and move a second finger. Look for two separate touch contacts before either lifts. Press Ctrl+C to stop. If both reach libinput but the browser test only sees one, investigate the desktop and browser input path. Event counts alone cannot measure the delay from touching the glass to seeing a response.

Choose **Back to Dashboard** and re-enter kiosk mode from Settings → Browser.

### Optional SEN0610 display control

The Pi release includes `deploy/daylight-presence`, a manual helper that wakes the display when the SEN0610 detects someone and puts it to sleep after the sensor has reported the area clear for 10 minutes. Detecting someone resets the timer and wakes a sleeping display immediately.

1. Shut down and unplug the Pi. Set switch **2** on the sensor toward **UART**. Connect the sensor to the Pi 5 using the **physical** GPIO header pin numbers below.

   | SEN0610 label | Pi 5 physical pin |
   | --- | --- |
   | `+` | **1** (3.3 V) |
   | `−` | **6** (ground) |
   | `D/T` (sensor TX) | **10** (Pi RX, GPIO 15) |
   | `C/R` (sensor RX) | **8** (Pi TX, GPIO 14) |

2. Boot the Pi and run `sudo raspi-config`. Under **Interface Options → Serial Port**, choose **No** for the serial login shell and **Yes** to enable the serial port hardware. Select **Finish**. You can reboot after installing the dependencies in the next step.
3. Install the dependencies, grant the desktop account serial access, and reboot. Run these commands as the account that opens Daylight on the Pi desktop.

   ```sh
   sudo apt update
   sudo apt install python3-serial wlopm
   sudo usermod -aG dialout "$USER"
   sudo reboot
   ```

4. Stop any existing script reading `/dev/ttyAMA0`. From a terminal in the Pi's labwc desktop session, run the bundled helper as your desktop user.

   ```sh
   /opt/daylight/app/deploy/daylight-presence
   ```

   Step out of the sensor's range for 10 minutes, then walk back into view to wake the display. Press **Ctrl+C** to stop the helper. If the display is still asleep, run `wlopm --on '*'` from the same desktop session to wake it.

If the display never sleeps, check the sensor's UART reports with the helper stopped. Run `stty -F /dev/ttyAMA0 9600 raw -echo`, then `timeout 30 cat /dev/ttyAMA0`. `$DFHPD,1,...` means presence detected. `$DFHPD,0,...` means the area is clear. The helper starts the 10-minute countdown on the first clear report.

#### Turn off the sensor LEDs at startup

Add `--leds-off` to the command that already runs `daylight-presence`. For example, if you start it from the kiosk user's `~/.config/labwc/autostart`, edit the existing line to read:

```sh
/opt/daylight/app/deploy/daylight-presence --leds-off &
```

Restart the existing helper or log out and back in to apply the change. Keep one copy of the helper running so it has exclusive use of `/dev/ttyAMA0`. The helper reapplies the green Run LED setting at launch. It also sets the OUT pin's duty cycle to zero for both presence states and saves only when the configuration changes. Daylight continues reading presence reports over UART. The helper logs commands the firmware rejects. [C4001 OUT pin settings](https://github.com/DFRobot/DFRobot_C4001/blob/master/README.md#methods)

The white Output LED can stay lit even when the sensor reports zero duty cycle. This was observed on a SEN0610 running `JYSJ_01.00.04.040220`. To block the glow on an affected unit, cover just the LED with a small, opaque, nonmetallic sticker and leave the radar antenna clear.

### Update from Daylight

After running the Pi installer, open **Settings → Software update** on the wall or **Overview → Software update** in the phone console to check GitHub for a newer release. When an update is available, open **What’s new** to read the release notes before installing. A configured edit PIN is required to install updates. Daylight verifies the release archive against GitHub’s SHA-256 digest, restarts the service, and keeps the previous app version if the new one fails to start. Run the current Pi installer once to enable the update service or upgrade an existing helper to show installation stages. In-app updates leave the system helper in place. Open **Release history** to browse all published notes after installation. The wall reloads after a phone update once editing and dialogs are closed. For a wall still running an older browser bundle, tap **Settings → Browser → Reload browser** once.

Check **Activity → General log** for failed release checks, the failed installation stage, and the rollback result. For the full command output, including failures on older installations, run `sudo journalctl -u daylight-update -u daylight -n 100 --no-pager` on the Pi.

### Optional Apple Family Calendar

Follow [Connect Apple Family Calendar](../README.md#connect-apple-family-calendar). Add the three iCloud settings to `/etc/daylight/daylight.env`, then run `sudo chmod 600 /etc/daylight/daylight.env` and `sudo systemctl restart daylight`. Calendar events appear on the Pi's local dashboard.

For live weather during onboarding, [set the forecast location](../README.md#set-the-forecast-location) in the same environment file. Restart Daylight and confirm it under **Settings → Server Setup**.

### Optional Google Maps travel estimates

Follow [Add Google Maps travel estimates](../README.md#add-google-maps-travel-estimates), using the same root-only environment file as the Apple Calendar setup. Restart the service to pick up the changes.

### Optional phone administration

Daylight listens on the Pi alone by default. To enable the phone console, create a root-only configuration file:

```sh
sudo install -d -m 700 /etc/daylight
sudoedit /etc/daylight/daylight.env
```

Set `HOMECALENDAR_HOST=0.0.0.0` and `HOMECALENDAR_PIN=` followed by a dedicated PIN of at least six digits. Then run `sudo chmod 600 /etc/daylight/daylight.env` and `sudo systemctl restart daylight`. On the Pi wall, open **Settings → Phone console** and scan the **Phone console** QR code with your phone on the same trusted network. You can also open `http://daylight.local:4173/?view=manage` directly. QR codes for the console, video remote, photo uploads and live parties use the Pi’s local hostname, such as `daylight.local`, unless you configure an HTTPS console origin. If the hostname does not resolve, check local name discovery on the Wi-Fi network. You can still enter the Pi’s LAN IP address to reach the console. Keep port 4173 off the public internet. The console can restart the Daylight service on the Pi, install releases, show logs, and edit regional settings. Arrange the dashboard on the wall.

The phone console prompts for the edit PIN when the browser has no unlocked session. Use the lock button in the console header to lock it again.

### HTTPS for phones and guests

Use a reverse proxy on the Pi to serve the console, video remote, uploads, Party Mode, shared albums and their APIs over HTTPS. Keep the wall and backend on `http://127.0.0.1:4173`. The proxy does not change YouTube Cast discovery, the receiver on port 4174 or connections to other devices. Limit HTTPS access to trusted LANs. Never forward Daylight ports from the internet.

**For guests**, use a hostname under a domain you control, such as `daylight.example.com`. Point it at the Pi’s reserved LAN address in your local DNS and verify it resolves on the guest Wi-Fi. Use a publicly trusted certificate with automated [DNS-01 validation](https://letsencrypt.org/docs/challenge-types/#dns-01-challenge) so the Pi needs no inbound internet access. With Caddy, use the [DNS provider module](https://caddyserver.com/docs/automatic-https#dns-challenge) for your DNS host and a narrowly scoped credential. Public certificate issuance can disclose the hostname. A public CA cannot issue for `.local`.

**For devices you administer**, the [example Caddyfile](Caddyfile.example) uses [Caddy’s internal CA](https://caddyserver.com/docs/automatic-https#local-https) with a self-signed root. Each client must trust that root. Keep the private keys on the Pi. Transfer only the public `root.crt` over a trusted channel and verify its fingerprint before installation. For a manually installed iPhone profile, follow [Apple’s certificate trust instructions](https://support.apple.com/en-us/102390). Avoid asking party guests to install a root certificate.

1. Install [Caddy as a service](https://caddyserver.com/docs/install#debian-ubuntu-raspbian) on the Pi. Adapt the example in `/etc/caddy/Caddyfile` with the Pi’s reserved LAN address and chosen hostname. For public certificates replace `tls internal` with the provider’s DNS challenge configuration. Keep the original Host and Caddy’s default forwarding headers. Avoid logging guest URLs or headers.
2. Run `sudo caddy validate --config /etc/caddy/Caddyfile` and `sudo systemctl reload caddy`. For internal TLS, the standard Caddy system service stores the public root at `/var/lib/caddy/.local/share/caddy/pki/authorities/local/root.crt`.
3. Keep the edit PIN set. In `/etc/daylight/daylight.env`, set `HOMECALENDAR_HOST=127.0.0.1` and `HOMECALENDAR_CONSOLE_ORIGIN=https://daylight.local`, substituting the exact HTTPS origin you configured. The origin setting controls links only. Run `sudo systemctl restart daylight` before starting a party. Restarting invalidates existing upload codes.
4. Reload the wall. From the guest Wi-Fi, check that the HTTPS address opens without a warning and shows **Scan the QR code**. Scan a fresh party code and confirm it opens the correct party. HTTPS setups never offer an HTTP fallback code.

## Cast from the YouTube app (experimental)

Open **Settings → Video** on the Pi wall, enable **Allow YouTube casting**, choose a device name and apply with your edit PIN. Wait for the connection, then close Settings. On a phone on the same Wi-Fi, open YouTube, tap Cast and select **Daylight** (or your chosen name). Playback continues if your phone loses its connection. Tap Disconnect in YouTube to return to the dashboard. Turn the switch off and apply to stop advertising the receiver.

Casting is off by default. Enable it only on a trusted home network. The receiver listens on TCP 4174 on all interfaces and uses SSDP multicast on UDP 1900. Limit access to the trusted LAN and never forward those ports. Anyone with access can initiate playback without the edit PIN. The Pi keeps a connection to YouTube while the receiver is active. Its session credentials stay in memory.

If playback stops or loses sync, check **Activity → General log** for YouTube Cast warnings. Repeated warnings of the same kind appear at most once a minute. On the Pi, run `sudo journalctl -u daylight -b --since "15 minutes ago" -o short-iso-precise --no-pager | grep -F '[cast]'` for the full timeline. Match the warning number to the journal's `session` field, which restarts with the service. Look for sender or wall disconnects, queued commands, position changes and receiver retries. Receiver notification codes are 1 playing, 2 paused, 3 loading and 4 stopped.

A 10-second gap in wall reports while loading, buffering or playing triggers a warning. During continuous playback, `driftSeconds` compares position changes with elapsed time between reports at normal speed. A difference of 3 seconds or more flags a jump. Seeking on the wall or changing speed can also affect these readings. The Pi cannot measure the phone's displayed position directly. Logs omit video IDs, titles, sender names and credentials.

This uses unofficial YouTube DIAL support and the same embedded player as the remote. Other Chromecast apps are unsupported. If discovery fails, check the phone’s local network permission, Wi-Fi client isolation and multicast settings. If startup fails, check internet access and port 4174, then select **Retry casting**. Use the link remote below if YouTube changes its protocol or discovery is unavailable.

## Send and control YouTube videos on the wall

Leave Daylight open in Chromium on the Pi at `http://127.0.0.1:4173` (the kiosk launcher uses this address). Open **Settings → Video** on the wall and scan the QR code with a phone on the same network. Unlock the video remote with your edit PIN, paste a YouTube link, and tap **Send video**. Close Settings on the wall to let the video open. Use the remote to play or pause, skip 15 seconds in either direction, mute or unmute, or adjust the video volume. The Pi needs internet access to load YouTube. Some videos restrict embedded playback, and Chromium may require a tap on **Play**. Tap the floating **X** in the upper-right corner to return to Daylight.

## Optional Batocera gaming SSD

Use a Raspberry Pi 5 with Daylight on microSD, an edit PIN and a trusted USB SSD. Keep the permanent boot order **SD first** so restarting Batocera returns to Daylight. Check `vcgencmd bootloader_config` for a `BOOT_ORDER` ending in `1`. The Pi needs firmware supporting [one-time boot order](https://www.raspberrypi.com/documentation/computers/config_txt.html#set_reboot_order). Daylight never edits the EEPROM.

1. Flash the [Batocera Raspberry Pi 5 image](https://www.batocera.org/download?group=raspberry-pi) to the SSD. Flashing erases the selected disk. Keep the original FAT boot partition labeled `BATOCERA`. With the Pi powered off, remove the SD card and boot the SSD alone to finish setup. Test the controller, display orientation and audio in Batocera.
2. Shut down, reinstall the microSD and leave the SSD connected. Confirm that Daylight boots normally. Run the updated Pi installer once to install the Games service and tools. The in-app updater alone cannot install them.
3. Open the App Tray → **Games → Batocera** or the phone console → **Overview → Raspberry Pi → Games**. Confirm **Launch Games** and unlock if prompted. The service checks the Pi 5 boot files and requests USB first with SD fallback for one reboot. Keep only the gaming SSD attached as USB storage because firmware selects a boot medium, not a specific disk.
4. Daylight, the phone console and wall alerts are offline while playing. Quit the game and choose **Restart System** in Batocera. Verify Daylight returns with the SSD still connected. Shut down before unplugging the SSD.

Reopen Batocera after connecting a drive. Check the drive status under power controls or run `/usr/local/sbin/daylight-games --status` without sudo. If launch fails, check `journalctl -u daylight-games -b`. The firmware fallback only handles bootloader failures. If Batocera hangs, power down, disconnect the SSD and start from microSD.

### Optional game library counts

The Games confirmation screen shows the systems and visible game entries in saved EmulationStation game lists (`roms/*/gamelist.xml`) on the SSD's `SHARE` partition. It checks when opened and once per minute while visible. Unscraped or unindexed games may be absent; empty systems and hidden entries do not count. Update game lists and scrape games in Batocera to improve coverage. The launch works without these counts.

Browsing the library works with a read-only SSD. The SHARE partition must already be mounted at a location readable by the Daylight service. For the default ext4 partition, use a read-only mount with journal replay disabled:

1. Run `lsblk -o NAME,LABEL,FSTYPE,UUID,MOUNTPOINTS` and identify the **SHARE** partition on the same USB SSD as BATOCERA. If already mounted by the desktop, unmount it safely first.
2. Run `sudo mkdir -p /mnt/daylight-batocera`, then `sudo mount -t ext4 -o ro,noload,nosuid,nodev,noexec /dev/disk/by-uuid/<SHARE-UUID> /mnt/daylight-batocera` (replace the placeholder with the actual UUID).
3. To mount it again on subsequent Daylight boots, optionally add `UUID=<SHARE-UUID> /mnt/daylight-batocera ext4 ro,noload,nosuid,nodev,noexec,nofail,x-systemd.device-timeout=3s 0 0` to `/etc/fstab` after confirming the manual mount works. For other filesystems, use their appropriate read-only mount options.

The launcher also shows up to 120 saved favorites and system tiles, using scraped raster art from each system’s ROM folder when present. The service reads only game-list metadata and referenced artwork; it does not read ROM contents, saves or credentials. For direct play, complete the additional steps below. If the share is inaccessible or has no saved game lists, the confirmation shows “Library counts unavailable.”


### Direct play from Favorites

Use a trusted Batocera v38+ SSD with its local ext4 SHARE, Python 3 and EmulationStation’s local web service. Keep public web access off. If you already use Batocera’s “Launch this game at startup” option, turn it off first.

1. Back up SHARE. For an unmounted ext4 SHARE on a trusted SSD, the interactive Pi installer can add a writable automatic mount at `/mnt/batocera`. Accept that prompt and continue to step 2 in the same installer. Daylight activates the configured automatic mount when reading the library after reboot. Existing mount entries are left unchanged. If the desktop already mounted SHARE, safely unmount it before setup. For manual setup on Raspberry Pi OS, identify the SHARE UUID as above. Direct play needs a writable mount on every boot. For the ext4 example above replace `ro,noload` with `rw` in the existing fstab entry, keeping `nosuid,nodev,noexec,nofail,x-systemd.device-timeout=3s`. Do not add a second entry. Reboot and check `findmnt /mnt/daylight-batocera` shows the intended device and `rw`. Keep the BATOCERA boot partition unchanged.
2. Run the Pi installer containing this feature. Answer yes to **Install direct play**. This copies the helper to `/userdata/system/daylight-play.py` and installs `/userdata/system/services/DAYLIGHT`. If the updated Pi helper is already installed, retry with `sudo /usr/local/sbin/daylight-games --install-player`. The in-app updater alone cannot install the privileged Pi helper.
3. Choose **Launch Games**. In Batocera select **System Settings → Services → DAYLIGHT** and enable it. Start it with `batocera-services start DAYLIGHT` from a Batocera terminal or restart into Daylight and use **Launch Games** again. The first service start creates a readiness marker on SHARE. Restart System to return to Daylight.
4. Tap a favorite, confirm **Play** with the game title and enter the edit PIN if prompted. The wall and phone console disconnect during play. The Pi writes a one-time favorite ID to `.daylight-play` on SHARE. Batocera clears it before attempting the launch and looks up the visible favorite in its saved lists. Only regular local ROM files are supported. Exit the game normally to return to EmulationStation.

A missing ROM, expired request (10 minutes), or unavailable frontend leaves Batocera at its menu. Check both system clocks, `journalctl -u daylight-games -b` on the Pi and `/userdata/system/logs/daylight-play.log` in Batocera. If you disable the service, remove `.daylight-ready` and any `.daylight-play` from SHARE before reverting to read-only mounting. The readiness marker records a previous service start and cannot detect a subsequent manual disable.

### Live rotation in Batocera (optional)

Use a Pi 5 Batocera image with labwc, Python 3, i2c-dev and wlr-randr. This service runs independently of direct play. It changes the Wayland output while the menu or a game is running. It never restarts a game. Some fullscreen emulators may ignore changes or need reopening to resize.

1. With Raspberry Pi OS running and the trusted Batocera SHARE mounted read-write at `/mnt/daylight-batocera` as described above, install the single Batocera service. Back up any previous calibration in BATOCERA_AUTO_ROTATE before replacing it.

   ```sh
   cd /opt/daylight/app/deploy
   sudo install -D -m 755 BATOCERA_AUTO_ROTATE /mnt/daylight-batocera/system/services/BATOCERA_AUTO_ROTATE
   ```

2. Boot Batocera. In its terminal, run `ls /dev/i2c-1` and `XDG_RUNTIME_DIR=/var/run WAYLAND_DISPLAY=wayland-0 wlr-randr`. Confirm the connector name. If the bus is missing, enable `dtparam=i2c_arm=on` in the Batocera boot partition's Pi configuration and reboot. Try `modprobe i2c-dev` if needed. If either check still fails, leave the service disabled.
3. Run `/userdata/system/services/BATOCERA_AUTO_ROTATE read-axes` and turn the display both ways. Stop with Ctrl+C. Edit the settings at the top of `/userdata/system/services/BATOCERA_AUTO_ROTATE` to match the sensor readings and display connector, including any `address=0x69` override. Defaults are HDMI-A-1, portrait 90° on -y and landscape normal on -x.
4. Enable **System Settings → Services → BATOCERA_AUTO_ROTATE** and run `batocera-services start BATOCERA_AUTO_ROTATE`. Turn the screen and hold still for one second. Check both directions in the menu, during gameplay and after exiting. Check the aspect ratio and touch mapping separately. For errors see `/userdata/system/logs/batocera-auto-rotate.log`.
5. To revert, stop the service with `batocera-services stop BATOCERA_AUTO_ROTATE`, disable it in Services and reboot to restore Batocera's saved orientation.

## Reboot or shut down the Raspberry Pi

On the wall, open **Settings → Raspberry Pi**. On a phone, open **Overview → Raspberry Pi**. Choose **Reboot Pi** to restart the entire device and wait for it to reconnect. **Overview → Daylight service → Restart Daylight** in the phone console restarts only the app service. To power off, tap **Shut down Pi**, confirm, and enter the edit PIN if prompted. The Pi powers off. Use its power button to turn it back on.

For an existing installation, run the latest Pi installer once to install and enable the systemd reboot and shutdown units. The in-app updater alone cannot install these units. The installer preserves the Daylight database and settings. If a power request fails, check `journalctl -u daylight-reboot -u daylight-shutdown -b` on the Pi.

### Wall recovery

The local wall checks for missing content every 15 seconds and allows 30 seconds for startup. A failed render or missing wall opens the dashboard after three seconds. Automatic page retries are limited to once per five minutes in the same tab. Tap **Open dashboard** to retry manually.

The kiosk launcher restarts Chromium after 90 seconds without a wall response. After two attempts, it waits for five minutes of healthy reports before allowing more restarts. This check is off in window mode. After updating an existing installation, log out and back in or reboot once to load the new launcher. Page recovery works as soon as the wall loads the new release.

Check **Activity → General log** on the phone for wall errors, unexpected Chromium exits and recovery messages. Browser reports include the app, error type and available bundle locations. The wall cannot detect every display fault, such as an unpowered monitor.

Check startup with `systemctl status daylight` and `journalctl -u daylight -b`. To return to the regular desktop on the next login, remove the `daylight-kiosk` line from the kiosk user’s `labwc/autostart` file.

## PS5 Remote Play on Raspberry Pi OS

Use 64-bit Raspberry Pi OS with a desktop, the current Daylight kiosk launcher,
and an edit PIN. Restart the desktop session after updating the launcher.
As the desktop user, install [Chiaki-ng](https://chiaki-ng.github.io/chiaki-ng/)
or use an existing native `chiaki-ng` on PATH. For Flatpak, run these commands
in a Pi desktop terminal and reboot after installation.

```sh
sudo apt install flatpak
flatpak remote-add --user --if-not-exists flathub https://flathub.org/repo/flathub.flatpakrepo
flatpak install --user flathub io.github.streetpea.Chiaki4deck
```

1. Connect the controller to the Pi and put both devices on the same LAN.
   On the PS5 enable Settings → System → Remote Play → Enable Remote Play.
2. On the phone open Overview → Raspberry Pi → PS5 Remote Play, or use
   Games → PS5 Remote Play on the wall. Open Chiaki-ng on Pi. Pair there
   using the PS5 Remote Play → Pair Device code. Use a keyboard and mouse
   for initial setup. Configure streaming quality in Chiaki-ng.
3. Quit Chiaki-ng. Enter its exact registered console nickname and the PS5’s
   private IPv4 address in Daylight. Reserve that address on the router.
   Apply saves these two values. Clear both and Apply to forget the shortcut.
   Pairing credentials stay in the desktop user's Chiaki-ng profile.
4. With the PS5 awake, select Play PS5 for fullscreen streaming. For a sleeping
   console use Chiaki-ng’s wake control with network wake enabled on the PS5.
   Quit Chiaki-ng normally or close it from the phone. The phone controls
   the Pi session and does not display the stream. Batocera is optional.
