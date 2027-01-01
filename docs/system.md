# Daylight system architecture

One Raspberry Pi runs both halves of Daylight. Chromium displays the React wall app. A separate Node.js service serves the app, saves shared state and talks to providers. The installed dashboard works locally without a phone, sensors, internet access or a cloud account.

![Raspberry Pi OS starts a Wayland desktop with a Chromium wall and a separate systemd service with Node.js and SQLite. The wall connects over loopback. Optional sensor helpers control the desktop, and phones and providers connect to the server.](system.svg)

## From boot to the dashboard

**LightDM** signs in the kiosk user. The labwc Wayland compositor runs [daylight-kiosk](../deploy/daylight-kiosk) from its autostart file. The launcher waits for `/api/layout`, opens Chromium at `http://127.0.0.1:4173/` and monitors wall health. Optional Python sensor helpers run alongside it in the same desktop session.

**systemd** starts [daylight.service](../deploy/daylight.service) independently. [Node.js 24 LTS](../package.json) (24.12 or later in the 24.x line) runs [server/start.ts](../server/start.ts) and serves the built React 19 app from `dist/` and the `/api/` routes. TypeScript and Vite build the client before deployment. The packaged kiosk needs no Vite server.

**Apply** sends the edited layout and revision to the Pi. A conflicting save prompts review. Node’s built-in SQLite stores layouts, settings, photos, reminders and activity in `/var/lib/daylight/layout.sqlite`. Browser preferences such as App Tray order stay local. Provider credentials stay in the root-only `/etc/daylight/daylight.env` file.

## Feature matrix

**Required** covers the local touchscreen kiosk. **Included** features run on that baseline. All other rows are **optional for the main dashboard**. Each row lists what to add for that feature. A named dependency such as Phone console or Calendar includes that row’s requirements.

| Feature | Hardware and network | Required software or setup |
| --- | --- | --- |
| **Required** local wall | [Pi 5, microSD, touchscreen](hardware.md), both supplies, HDMI video and USB touch | [64-bit Raspberry Pi OS with Desktop](../deploy/raspberry-pi.md), labwc, Chromium, Daylight launcher and service, Node 24 and SQLite. Set the clock and map touch to HDMI. |
| **Included** wall tools | Local wall | Dashboard editing, Clock, Letter Board, Whiteboard, Word of the Day, help, event log and local pet details use bundled code and content. |
| **Included** screen saver | Local wall | Choose Clock, Trivia or Letter Board and an idle delay. Upcoming events require Calendar. Photos use a separate library below. |

### Display and sound options

| Feature | Hardware and network | Required software or setup |
| --- | --- | --- |
| Physical rotation | VideoSecu mount and offset rails | No software. The AGVEE adapters and straps keep the leads flat and clear of the pivot. |
| [Orientation lock](../deploy/raspberry-pi.md#lock-the-wall-orientation) | One mapped display | The launcher uses `wlr-randr` and the saved connector and transform. No sensor needed. |
| [Automatic rotation](../deploy/raspberry-pi.md#optional-mpu-6050-automatic-rotation) | MPU-6050 on the moving panel, I²C enabled | Remove the lock. Install `python3-smbus` and `wlr-randr`. Calibrate both axes and start `daylight-auto-rotate` in labwc. |
| [Wake and sleep](../deploy/raspberry-pi.md#optional-sen0610-display-control) | SEN0610, UART enabled, serial login disabled | Give the user serial access. Run `daylight-presence` with `python3-serial` and `wlopm` in labwc. Only the display sleeps. |
| Wall audio and Bluetooth | HDMI speakers or a paired Bluetooth device | PipeWire and WirePlumber (`wpctl`) control volume. BlueZ (`bluetoothctl`) reconnects devices paired on the desktop. |

### Screen saver and panel power

Leave the panel in portrait and lock its orientation for a fixed installation. The screen saver still reacts to inactivity. The radar controls display power independently, so a sleeping panel can hide an active screen saver or an alert. The Pi keeps running.

## Phone, photos and maintenance

These features are optional. The wall uses its own loopback address even when other devices can reach the Pi. A phone opens only the console, remote or guest page allowed by its link and session.

### Phone and guest access

| Feature | Hardware and network | Required software or setup |
| --- | --- | --- |
| [Phone console](../deploy/raspberry-pi.md#optional-phone-administration) | Phone browser on the trusted LAN | Set `HOMECALENDAR_PIN` to at least six digits. Use `HOMECALENDAR_HOST=0.0.0.0` on a trusted LAN or use the HTTPS proxy below. Open `/?view=manage` and unlock. |
| [HTTPS and phone installation](../README.md#https-for-the-phone-console) | Phone console and resolvable hostname | Use a trusted certificate and proxy to loopback. Preserve Host and set X-Forwarded-For. Advertise the HTTPS URL with `HOMECALENDAR_CONSOLE_ORIGIN` for QR links. Add to Home Screen still needs the Pi. |
| [Photos](../README.md#photos) and backgrounds | Reachable console URL, guest phone or unlocked console, free Pi storage | A guest upload link or unlocked console adds photos. The tile and frosted background read local copies. [Photo screen saver](../README.md#photo-screen-saver) uses its own console uploads. |
| [Party Mode and albums](../README.md#party-mode) | LAN, guest phones, correct clock | Live parties need an edit PIN and a reachable console URL. The party code permits uploads and votes. Hosts enable album viewing separately. |
| Guest Wi-Fi QR | Existing WPA personal network | Unlock Guest Wi-Fi with the edit PIN and save the credentials. The QR contains the password. Joining Wi-Fi and opening a party link are separate steps. |

### Administration and recovery

| Feature | Hardware and network | Required software or setup |
| --- | --- | --- |
| Service restart | Phone console | Unlock the console and select Restart Daylight. systemd starts the Node service again. The Pi stays on. |
| [Reboot or shut down](../deploy/raspberry-pi.md#reboot-or-shut-down-the-raspberry-pi) | Wall or phone console | The [Pi installer](../deploy/setup-pi.sh) installs separate systemd path and service units for each action. Unlock with the edit PIN and confirm. |
| [Updates and release history](../deploy/raspberry-pi.md#update-from-daylight) | Internet access to GitHub Releases | Installation needs the update units and PIN. The updater checks the archive, preserves local data and can roll back a failed launch. Use the installer to upgrade system helpers. |
| [Wall recovery](../deploy/raspberry-pi.md#wall-recovery) | Local wall | Included in the packaged kiosk. The page retries a missing dashboard. The launcher can restart Chromium after 90 seconds without a wall response. |

The [server checks](../server/browser-access.ts) distinguish local display, unlocked sessions and limited guest links. Keep port 4173 private. Use a [trusted HTTPS proxy](../SECURITY.md) for encrypted phone access. A console origin alone only changes the advertised URL.

**Back up the Pi data directory** and protect it like the configuration file. Photos are display copies. Removing one keeps it on disk until permanent deletion. Guest upload links change after a service restart. Revoke shared album links separately.

## Calendar, weather and home

These optional features use server adapters. In the tables, environment names omit the common `HOMECALENDAR_` prefix. Use the [configuration template](../.env.example) for spelling, restart Daylight after changes and check **Settings → Server Setup** on the wall.

### Family planning

| Feature | Hardware and network | Required service or setting |
| --- | --- | --- |
| [Calendar, agenda and Look ahead](../README.md#connect-apple-family-calendar) | Internet, Apple Account with two-factor authentication | iCloud CalDAV reads selected calendars. Set `ICLOUD_ACCOUNT`, `ICLOUD_APP_PASSWORD` and initial `ICLOUD_CALENDARS`. Manage selections in the phone console. |
| Family profiles and school days | Calendar and phone console | Match profile emails to invitees. Select a school calendar with all-day A Day, B Day or No School entries for the school indicator. |
| [Countdown](../README.md#choose-countdown-events) and reminders | Calendar | Choose all or marked countdowns. Event alerts need a display or sound alarm. For persistent reminders select all alerts or mark event notes with `#sticky` in the corresponding mode. |
| [Meals](../README.md#plan-meals-with-mela) | Calendar and phone console | Enable Use in Meals on a calendar with timed entries. Mela can write that calendar. Daylight reads it through iCloud. |
| [Travel and departure alerts](../README.md#add-google-maps-travel-estimates) | Calendar, timed event with an address | Enable Google Routes API and travel estimates. Set `GOOGLE_MAPS_KEY`, `TRAVEL_ORIGIN` and `TRAVEL_CALENDARS`. Google receives both addresses. |
| [Generated pet briefing](../README.md#prepare-a-daylight-briefing-with-gemini) | Internet, visible dashboard data | Setting `GEMINI_API_KEY` enables background sharing of selected family and weather details with Google. Local details work independently. |

### Weather and home controls

| Feature | Hardware and network | Required service or setting |
| --- | --- | --- |
| [Weather and Time & Weather](../README.md#set-the-forecast-location) | Internet and location | Set `WEATHER_LATITUDE` and `WEATHER_LONGITUDE`. Open-Meteo supplies conditions, forecast and arrival estimates. The location label is optional. |
| Alerts and radar | Weather, supported US location | NWS supplies alerts. For the contiguous US, NOAA provides observations and Iowa State IEM serves HRRR forecasts. Natural Earth basemap data ships locally. |
| [Indoor climate and lights](../README.md#connect-indoor-climate-and-lights) | Reachable Home Assistant and relevant devices | Set `HOME_ASSISTANT_URL`, `HOME_ASSISTANT_TOKEN` and `HOME_ASSISTANT_ENTITIES`. Use temperature, humidity, climate or light entities. The eight-hour graph needs Recorder history. |
| [Camera and doorbell](../README.md#show-the-front-door-camera) | Home Assistant, camera, optional bell | Set `FRONT_DOOR_CAMERA` for stills and WebRTC with HLS fallback. Set `DOORBELL_ENTITY` to a supported press sensor or ring event for automatic opening. |
| Package alerts | Compatible Starling doorbell in Home Assistant | Use the matching pushed, delivered and retrieved entities. Enable Google Home package alerts. Recorder on both package sensors enables catch-up. |

Daylight reads events from iCloud. The [calendar route](../server/calendar/route.ts) does not support Google Calendar or file imports. Google Routes and Gemini are separate services. If a provider goes offline, its card may show stale data while the rest of the wall stays usable.

## Music, video and games

All features here are optional for the main wall. Environment names omit the common `HOMECALENDAR_` prefix. Local playback controls and internet metadata have separate requirements.

### Media

| Feature | Hardware and network | Required service or setting |
| --- | --- | --- |
| [Sonos controls and track alerts](../README.md#control-sonos-from-the-wall) | Sonos on the LAN, reachable at TCP 1400 | Set `SONOS_IP` to one speaker’s private IPv4 address. Sonos owns playback, groups, queue and favorites. Streaming services may need internet. |
| Credits and sleeve scans | Sonos, internet, album metadata | Set `MUSICBRAINZ_CONTACT` for MusicBrainz and Cover Art Archive. The Pi caches results in `liner-notes.sqlite` and `sleeves.sqlite`. |
| Liner note stories | Sonos, internet, title and artist | Enable Gemini liner notes with a Gemini key and the music setting or `GEMINI_LINER_NOTES=1`. Track data and Wikipedia excerpts go to Google. |
| [YouTube link remote](../deploy/raspberry-pi.md#send-and-control-youtube-videos-on-the-wall) | Phone console access and internet | Unlock the remote and send an embeddable link. Chromium plays it on the wall. Casting can stay off. |
| [YouTube Cast](../deploy/raspberry-pi.md#cast-from-the-youtube-app-experimental) | YouTube app, same LAN, internet, multicast | Enable the experimental DIAL receiver with a PIN. TCP 4174 and SSDP UDP 1900 must stay on the trusted LAN. Reachable senders can cast without a PIN. |

### Games

| Feature | Hardware and network | Required service or setting |
| --- | --- | --- |
| **Included** games | Local touchscreen | Tic Tac Toe, Four in a Row, One Second, Boxing, Trivia, Plinko and Shuffleboard ship with Daylight. Multi-touch enables two-finger moves. |
| [PS5 Remote Play](../deploy/raspberry-pi.md#ps5-remote-play-on-raspberry-pi-os) | PS5 on the LAN and controller on the Pi | Enable Remote Play and pair Chiaki-ng in the Pi desktop. Save the PS5 nickname and private IPv4 address. Use the kiosk launcher and PIN. |
| [Boot Batocera](../deploy/raspberry-pi.md#optional-batocera-gaming-ssd) | Pi 5, SD-first firmware with one-time boot, USB SSD and controller | Use the Pi 5 Batocera image, installed Games helper and PIN. Restart from Batocera to return. Daylight, the console and alerts stop during play. |
| [Library and direct play](../deploy/raspberry-pi.md#direct-play-from-favorites) | Batocera SSD with mounted SHARE | Readable game lists enable browsing. Direct play needs writable ext4 SHARE, Batocera v38+, Python 3, EmulationStation’s local web service and the DAYLIGHT helper. |
| [Batocera rotation](../deploy/raspberry-pi.md#live-rotation-in-batocera-optional) | MPU-6050 and Batocera I²C | Enable the separate BATOCERA_AUTO_ROTATE service with labwc, Python 3, i2c-dev and wlr-randr. Calibrate in Batocera. |
