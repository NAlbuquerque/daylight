# Daylight

Local-first family hub for a portrait Raspberry Pi touchscreen.

- [Hardware and parts list](docs/hardware.md) covers the Pi, display, mount, cabling and sensor wiring.
- [System architecture and feature matrix](docs/system.md) maps each feature to its hardware, software and services.
- [Daylight design guide](DESIGN.md) covers typography, layout and interaction patterns.

On the wall, tap **Dashboard**, **Letter Board**, **Weather**, or **Calendar** in the App Tray. Tap the App Canvas or swipe the App Tray toward its edge to hide it. It also hides after 10 seconds of inactivity. Swipe up from the bottom edge or tap the pull tab to reopen it. Open **Settings** to choose **Light** or **Dark** and adjust **Text size** and **App transition** under **Appearance**. Find **Help** in the Settings header, credits and the installed version in **About**, and updates in **Settings → Software update**. Press and hold a Dashboard module to arrange the cards. Drag an icon from the **Module Tray** to place it. Tap **Done** to exit without edits. After making changes, use **Apply** or **Discard** in the Module Tray.

The Dashboard hold delay defaults to 650 ms. Set `HOMECALENDAR_ARRANGE_HOLD_MS` in `.env` or `/etc/daylight/daylight.env` on the kiosk and restart Daylight to change it.

## Run the demo

```sh
nvm use
npm ci
npm run dev
```

Open Vite’s local URL for the wall dashboard. Open `?view=manage` to try the phone console. On the wall, press and hold a module to arrange the dashboard, then select **Apply** or **Discard**.

### Dev tools

Open `?view=dev` on the local Vite server to switch between **Wall preview**, **Module lab**, and **Games**. Each preview has a collapsible controls panel on the right. The toolbar also links to the touch test, phone console, and dashboard. The dev tools are excluded from the Pi build.

Choose **Module lab** (`?view=modules`) to compare modules at all four sizes or edit a sample letter board in portrait. The lab reuses the dashboard grid and module components at standard and compact widths. Lab edits stay in the preview.

Choose **Wall preview** (`?view=wall-preview`) to test the full wall. Drag the divider or focus it and use the Left and Right arrow keys to resize the controls on the right. Use **Collapse controls** to give the preview more room. **Fit to window** shows the full interactive wall at the UPERFECT panel's 1440 × 2560 portrait layout, assuming native resolution and 100% kiosk scaling. **Actual size** lets you calibrate a one-inch bar with a physical ruler, then scroll around the preview to judge the on-wall size of text and touch targets. Recalibrate if you change displays or browser zoom. The preview opens with a mock dashboard using the Pi’s module arrangement and vinyl Sonos player. Under **Mock data**, choose **Home Assistant → Package delivered** to try the ten-second alert, amber Home button, and **Mark collected** with a simulated camera. **Replay delivery** resets the preview and starts the alert again.

In **Mock data**, select **Calendar → Reminders due now** and **Sonos → Playlist · every 12 seconds** to preview wall notifications. Choose **Calendar → Ten persistent reminders** to try View all and individual dismissals alongside incoming alerts. Reload to replay dismissed mock reminders. Mix weather, calendar, Home Assistant, and Sonos scenarios on the interactive wall. Use **Response speed** to see loading states, or choose options like **Severe weather alert**, **Busy and overlapping**, and **Offline** to exercise specific states. The preview URL keeps the selected scenarios. Mock light, playback, and layout changes apply within the current preview and reset when you change a scenario or select **Reset mock data**. **Live data** reconnects the preview to the development server. Mock data is available only in Vite development.

Choose **Games** (`?view=games-preview`) to preview the Batocera launch dialog with sample library counts and no connected SSD. Use **Game library** to switch between Complete, Partial, and Unavailable. Direct links with `&library=unavailable` or `&library=partial` also work. Power requests are blocked in this development-only preview. To bundle the official logo for offline use, save the [Batocera joystick triangle PNG](https://raw.githubusercontent.com/Hew-ux/batocera-assets/main/logos/joystick-triangle.png) as `public/assets/batocera-logo.png` before building.

## Run on the Pi and manage it from your phone

For a new SD card and a wall display that starts automatically, follow the [Raspberry Pi kiosk setup](deploy/raspberry-pi.md). For remote setup and maintenance, see [Manage the Raspberry Pi over SSH](#manage-the-raspberry-pi-over-ssh).

Requires Node.js 24 LTS (24.12 or newer). Use the unpacked release or run `npm run build` in a source checkout. The released server uses Node's built-in SQLite and bundles its server dependencies.

1. Copy `.env.example` to `.env`. Set `HOMECALENDAR_HOST=0.0.0.0` and choose a dedicated edit PIN of at least six digits in `HOMECALENDAR_PIN`.
2. For live weather, [set the forecast location](#set-the-forecast-location).
3. Run `npm start` on the Pi. Open `http://127.0.0.1:4173/` in Chromium kiosk mode.
4. On the wall, open **Settings → Phone console** and scan the **Phone console** QR code. You can also open the Pi’s LAN address on port 4173 with `?view=manage`. Existing `?view=edit` bookmarks open the console.

Only the local kiosk address opens the dashboard. On another device, opening the bare address or an unknown view shows a QR reminder. Use the full phone link. The console and video remote require an unlocked session, and guest uploads and album views require their own valid links.

Use **Overview** for the installed version, uptime, software updates, and service restart. Use **Settings** to change the time zone, time format, and temperature unit, manage connected calendars, or inspect integration setup. Change the wall theme and text size directly on the wall. Use **Activity** to review the general log and events. Unlock the console with the edit PIN to manage the Pi. Restart and updates are available with the packaged Pi installation.

The server stores the shared layout in `.homecalendar/layout.sqlite` by default. Set `HOMECALENDAR_DATA_DIR` to an absolute persistent directory if you run from versioned release folders. Keep this directory across releases and reboots. For this HTTP demo, use a dedicated PIN and keep the app within the trusted LAN. Use HTTPS before sending credentials on an untrusted network.

The service starts with the default shared layout. Saved layouts from the earlier browser-only demo serve as an offline fallback until the shared service first responds.

### Photo screen saver

On your iPhone, open the Pi’s **Phone console**, unlock it with the edit PIN, and choose **Settings → Screen saver → Photos**. Photos you select upload to the Pi immediately. The grid fills the screen and rearranges as photos rotate. It gives one landscape photo at a time a full-width row and crops photos to fill their tiles. Libraries with at least six photos and one landscape cycle through three six-photo layouts and the original grid. Turn on **Shuffle photos** to create a new rotation each time the screen saver starts. It works through the photo library in that order until you dismiss it. The optional clock and date switch between the top and bottom every five minutes. Use **Preview Screen Saver** to check the result and tap **Apply** to save settings or photo removals. The browser converts iPhone HEIC and HEIF photos to JPEG before uploading them to the Pi. Daylight bundles [heic-to](https://github.com/hoppergee/heic-to/tree/78345a3fcdb4a1d70d513fce2646aeff0127f7ba) and its license for browsers that need a HEIC decoder.

## Manage the Raspberry Pi over SSH

Enable SSH on the Pi first. From Terminal on your computer, connect as the Pi user who runs the kiosk desktop. Replace `your-pi-user` with that username and use the Pi's LAN IP address if `daylight.local` doesn't resolve. [Raspberry Pi SSH setup](https://www.raspberrypi.com/documentation/computers/remote-access.html#ssh)

```sh
ssh your-pi-user@daylight.local
```

Run the commands below inside that SSH session.

### Install Daylight from SSH

Use 64-bit Raspberry Pi OS with Desktop for the kiosk. Run the interactive installer as your Pi user. It prompts for `sudo` as needed. Choose **Yes** at the Chromium prompt to configure desktop auto-login and start the wall display automatically.

```sh
cd "$HOME"
curl -fL https://github.com/NAlbuquerque/daylight/releases/latest/download/daylight-pi.run -o daylight-pi.run &&
  sh ./daylight-pi.run
```

### Update Daylight from SSH

Download and rerun the installer on the Pi. It restarts Daylight and preserves `/etc/daylight/daylight.env` and the layout database in `/var/lib/daylight`. Keep the existing kiosk setup by skipping the Chromium and integration prompts if you have no changes to make.

```sh
cd "$HOME"
curl -fL https://github.com/NAlbuquerque/daylight/releases/latest/download/daylight-pi.run -o daylight-pi.run &&
  sh ./daylight-pi.run
```

After the installer completes, check the installed release and service health. Reconnect over SSH first if you chose to reboot.

```sh
cat /opt/daylight/app/deploy/release-version
systemctl status daylight --no-pager
```

### Configure the SEN0610 presence sensor from SSH

With the Pi shut down and unplugged, set the sensor to UART and connect it to the Pi 5 GPIO header. Power the Pi back on and reconnect over SSH. [SEN0610 switch and wiring](deploy/raspberry-pi.md#optional-sen0610-display-control)

```sh
sudo raspi-config
```

Under **Interface Options → Serial Port**, choose **No** for the serial login shell and **Yes** for the serial port hardware. Select **Finish** and install the helper's dependencies. If `raspi-config` offers to reboot first, you can wait until after these commands.

```sh
sudo apt update
sudo apt install python3-serial wlopm
sudo usermod -aG dialout "$USER"
sudo reboot
```

After reconnecting, you can check the sensor with the presence helper stopped. `$DFHPD,1,...` means presence detected and `$DFHPD,0,...` means the area is clear. The read stops after 15 seconds.

```sh
stty -F /dev/ttyAMA0 9600 raw -echo
timeout 15s cat /dev/ttyAMA0
```

### Edit kiosk startup from SSH

Open the kiosk desktop user's labwc autostart file. This is the file the kiosk installer edits.

```sh
autostart="${XDG_CONFIG_HOME:-$HOME/.config}/labwc/autostart"
nano "$autostart"
```

Keep `/usr/local/bin/daylight-kiosk &` in the file to launch Chromium at login. Add the line below to wake the display on presence, put it to sleep after 10 minutes of absence, and request that the sensor LEDs turn off. If you already start a presence script, edit its existing startup command so only one process uses `/dev/ttyAMA0`. Without `--leds-off`, the helper leaves the LED settings alone. The white Output LED can stay lit on some units. [SEN0610 LED behavior](deploy/raspberry-pi.md#turn-off-the-sensor-leds-at-startup)

```sh
/opt/daylight/app/deploy/daylight-presence --leds-off &
```

In Nano, press **Ctrl+O**, **Enter**, then **Ctrl+X**. Reboot with `sudo reboot` or log out of the Pi desktop and back in. The helper starts inside the graphical session so it can control the display.

To edit Daylight's service settings, such as the edit PIN or integrations, use its environment file and restart the service.

```sh
sudoedit /etc/daylight/daylight.env
sudo systemctl restart daylight
```

## Set the forecast location

During onboarding, add approximate coordinates for your ZIP code or city to the server environment. Use `.env` in a local checkout or `/etc/daylight/daylight.env` for the kiosk service. For example, ZIP 08857 in Old Bridge, NJ:

```dotenv
HOMECALENDAR_WEATHER_LATITUDE=40.39
HOMECALENDAR_WEATHER_LONGITUDE=-74.33
HOMECALENDAR_WEATHER_LOCATION="Old Bridge, NJ 08857"
```

Restart Daylight and confirm the location under **Settings → Server Setup**. Daylight fetches current conditions and a 10-day forecast from [Open-Meteo](https://open-meteo.com/). The free noncommercial service requires no API key. If the service is unavailable, the clock and dashboard continue to work.

The full Weather view shows the next 12 hours, station readings, daylight, and up to 10 forecast days. Tap a day for details, swipe to change dates, or drag across the chart to inspect an hour. In the contiguous United States, Radar shows **Past hour** for NOAA observations and **Next 12 hours** for simulated precipitation in 15-minute steps. Tap a precipitation arrival time to jump to that forecast frame. Play or scrub either timeline, switch between local and regional views, or expand the map.

The Pi draws the basemap locally using bundled Natural Earth data. Opening the forecast map requests [NOAA HRRR imagery from Iowa State’s IEM](https://mesonet.agron.iastate.edu/GIS/model.phtml) for the displayed area. No API key is needed. The local arrival estimate uses the separate Open-Meteo forecast for the configured point and can differ from the map. Active National Weather Service alerts for the configured location appear in the full view and on the Weather and Time & Weather tiles. Current or forecast snow adds flurries to the full Weather view. Reduced-motion mode shows stationary flakes.

### HTTPS for the phone console

In **Settings → Guest Wi-Fi**, unlock Daylight, enter the WPA personal network name and password, then choose **Apply**. **Show Wi-Fi QR** lets the host display or save the code. On supported HTTPS connections, use **Share Wi-Fi QR**. On iPhone you can also touch and hold the image. **Show Join Wi-Fi on the party wall** is off by default. When enabled, guests tap **Join Wi-Fi**, scan the network code, then scan the separate photo code. Use a network that allows access to the Pi and resolves its .local name.

The QR image contains the password. Protect the Pi database, backups and saved copies. Enter the password on the wall or use trusted HTTPS to prevent exposing it over plain HTTP. **Forget network** removes the saved code from Daylight. Change the router password to invalidate copies already shared.

For encrypted phone access, run an HTTPS reverse proxy on the Pi with a certificate trusted by the phone. Bind Daylight to `127.0.0.1` and forward the entire site to `http://127.0.0.1:4173`. Preserve the original Host header including any port, and set X-Forwarded-For to the client address. Keep the edit PIN configured. Set `HOMECALENDAR_CONSOLE_ORIGIN=https://daylight.example.test` to your proxy’s HTTPS origin and restart once to update the wall QR code. The origin setting advertises the URL. The proxy provides TLS. The default LAN URL uses HTTP. By default, phone QR codes use the Pi’s local hostname and configured port, such as `daylight.local:4173`. The [HTTPS setup](deploy/raspberry-pi.md#https-for-phones-and-guests) takes precedence. Check that phones on your Wi-Fi can resolve the local name.

### Install Daylight on a phone

Open the trusted HTTPS console URL ending in `/?view=manage` on your phone. In **Settings → This phone**, choose **Add to Home Screen**. If the browser offers instructions instead of an install prompt, use **Share → Add to Home Screen** in iPhone Safari or **Menu → Add to Home screen → Install** in Android Chrome. The default HTTP LAN address may only create a shortcut.

The icon opens the console directly. Keep the Pi reachable for sign-in and controls. If the Pi is offline after installation, reconnect and tap **Try again**. Choose **System**, **Light**, or **Dark** under **This phone** to change the appearance locally. An installed app may have separate preferences and require its own PIN sign-in.

### Photos

Open **Apps → Photos** on the Pi or visit `?view=photos` on the wall. The + tile uses the phone console’s LAN or HTTPS address. Scan the code to upload without entering an edit PIN. Anyone with the link can add photos until Daylight restarts. Only the wall and unlocked console can read or manage saved photos. You can also upload from **Phone console → Settings → Photos**.

The browser converts images up to 30 MB each to JPEG at up to 2560 pixels on the longer side. The Pi stores these display copies in `layout.sqlite`, separately from screen saver photos. Keep originals elsewhere. Photos has no count limit. Available disk space determines how many images the Pi can store. Removing a photo moves it to **Removed** and keeps the saved copy on disk. On the wall, open Removed and tap a photo’s trash icon or Delete all. Confirm with Delete forever to erase the photos and their party messages and votes. SQLite can reuse the space even if the database file stays the same size.

### Party Mode

On the Pi wall, open **Apps → Photos → Party Mode**, select **NYE 2027** under **Theme**, then tap **Start party**. Choose **Preview party** to try the countdown with sample photos on any wall. Starting a live party requires the phone console’s LAN or HTTPS address and an edit PIN. Check the Pi clock, Daylight time zone, display power schedule and free disk space before guests arrive. Try scanning the code from the party Wi-Fi. Guest networks with client isolation may block the Pi.

If a phone can’t find the server, tap **Try another code** on the live party wall and scan the new QR. If several addresses appear, try the one on the phone’s network. This code uses the Pi’s current private IPv4 address and the same party invitation. It closes after a minute. It helps with `.local` name lookup failures. It still requires LAN access and HTTP. HTTPS setups use only the configured hostname.

Guests on the same Wi-Fi scan the live party code. Check for **NYE 2027**. If the heading says **Photos**, the code is for the regular library. Anyone with the party link on the network can vote and post directly to the wall. The link grants no access to the regular photo library.

- **Vote for photos** opens the awards. Choose an award, then tap a thumbnail or the number shown on the wall. To change your vote, choose that award again and tap another photo. Each browser gets one pick per award.
- **Upload photos** opens the photo picker. Review the selection, add an optional message and tap **Share with NYE 2027**. The page shows the last six successful uploads from that tab until you reload.
- **Watch live** and **Album** appear when the host shares the album. Use **Add to Home Screen** to return while the party code is valid.

Tap **Live standings** on the wall for vote totals, percentages and rankings. Tied photos share a rank. Award groups rotate every 12 seconds unless reduced motion is enabled. Use **Pause** or the arrows to browse, and **Back to photos** to resume the photo rotation. The wall shows only party uploads, hides the usual apps and notifications, and pauses the screen saver. The last minute before January 1, 2027 takes over the screen, followed by a 30-second celebration. Daylight uses the configured time zone.

Choose **Run in background** and enter the edit PIN to return to normal wall apps. Anyone looking at the board can see those apps again. The Pi keeps accepting uploads and votes through the same party code. Open **Apps → Photos → Resume party** to bring the live display back. **End party** closes uploads and voting. Restarting Daylight changes the upload code but keeps the party.

On the wall or in **Phone console → Settings → Photos**, open **Party albums**. Pick a party by date to browse its photos or start a full-screen slideshow. The phone console also offers **Download ZIP** with the display copies, guestbook and awards. Starting a new party keeps earlier albums. Upgrading preserves the previous version’s last album, including an active party. Removed photos stay out of albums until restored.

For Apple Photos, choose **Contact sheets** in the phone console. Select one to four photos per page, then use the arrows to preview each page. **Save JPEG** downloads the current page. For all pages, tap **Prepare ZIP** and then **Download ZIP**. Unzip the archive and add the numbered JPEGs from **Contact sheets** to your shared album. Guest messages and awards appear on the prints and stay visible when someone saves a page. Clear **Include individual photos and guestbook in ZIP** for a smaller download. The browser creates the pages locally using the album as it was when you opened the preview. Reopen it to include new uploads or votes.

In the unlocked phone console, select an ended party under Settings → Photos → Party albums and tap Delete album. Choose Keep photos (the default) or Delete album and photos, enter your edit PIN again and confirm. Both options erase messages and votes and disable the guest link. Deleting photos permanently erases all photos from that party, including those in Removed.

Albums start private. In the unlocked phone console, choose an album and tap **Share with guests**. On the same network, guests can tap **Watch live** or **Album** on the party page, or open the guest link for a read-only view. The live view follows new uploads, challenges and the countdown while the party runs in the foreground or background. The guest link opens the gallery after the party ends. It grants access to that album’s photos and award labels only. Messages, ZIP downloads and other albums stay private. **Stop sharing** revokes guest viewing without stopping uploads. Anyone who already saved a photo keeps their copy.

## Connect Apple Family Calendar

1. Sign in to iCloud Calendar and check the exact name of the shared calendar. Start with the Apple Account that can already see **Family**.
2. Create a Daylight [app-specific password](https://support.apple.com/en-us/102654) from that Apple Account. Apple requires two-factor authentication for this.
3. In a local checkout, put the values below in the ignored `.env` file. On the Pi with the kiosk service, use `/etc/daylight/daylight.env` and keep it readable only by root. Restart Daylight after editing the file.

```dotenv
HOMECALENDAR_ICLOUD_ACCOUNT=your-apple-account@example.com
HOMECALENDAR_ICLOUD_APP_PASSWORD=your-app-specific-password
HOMECALENDAR_ICLOUD_CALENDARS=Family
```

Once iCloud is connected, unlock **Phone console → Settings → Integrations → iCloud Calendar** and tap **Find calendars**. Select the calendars Daylight can read. Each must have a unique name and be visible through CalDAV to the configured Apple Account. Tap **Find calendars** again after sharing a new calendar.

- **Use for school schedule** adds an A/B indicator to the Calendar tile. Choose one calendar with all-day events titled **A Day**, **B Day**, or **No School**. Include **Early Dismissal** in the title when needed. Clear **Show in Calendar** and set **Countdown** to **Off** to keep these entries out of other lists.
- **Show in Calendar** controls the dashboard tile, agenda and month view. On the wall, **Settings → Modules → Calendar** also lets you change visibility, colors and event limit.
- **Countdown** can use **All events**, **Marked & special dates**, or **Off** independently of Calendar visibility.
- **Use in Meals** includes timed entries in the seven-day meal plan independently of the other two choices.

Tap **Apply** to save to the Pi. The wall picks up new sources on its next calendar refresh, normally within 30 seconds. Daylight only reads events from iCloud. Disconnecting a calendar in Daylight leaves the iCloud calendar intact.

For a visible calendar, set **Keep alerts until dismissed** to **Marked #sticky** or **All alerts**, then tap **Apply**. Off keeps normal calendar alerts. For example, add an alert to a recurring Recycling Day event in Apple Calendar and put `#sticky` on its own line in Notes for the series. Others who share the event can see the marker. Daylight checks the notes on the Pi and never sends them to the wall.

The first display or sound alarm supplied by iCloud starts one reminder per occurrence. **View all** opens the full list. Tap **Dismiss** to clear just that occurrence on the Pi. Pending reminders survive midnight and restarts. Hiding or disconnecting a calendar or turning off persistence clears its saved reminders. Daylight reads today and the next seven days. Earlier alerts may appear late, events missed entirely while offline cannot be recovered, and changes to past events may go unseen.

Until the first phone save, Daylight uses the comma-separated names in `HOMECALENDAR_ICLOUD_CALENDARS` (default `Family`). After that, SQLite holds the connected list for that account, including an empty selection. Use the phone to change it. The app-specific password stays on the Pi. If discovery fails, check the credentials and the account’s access to the shared calendar.

## Plan meals with Mela

Share a dedicated iCloud calendar with editing enabled for both planners and select that calendar in Mela. In the phone console, open **Settings → Integrations → Find calendars**. Connect **Mela**, check **Use in Meals**, clear **Show in Calendar**, set **Countdown** to **Off**, and tap **Apply**. On the wall, press and hold a dashboard card, add **Meals** from the Module Tray, and tap **Apply**.

Plan recipes or notes in Mela. Daylight groups timed entries by their start time in the wall’s time zone. Breakfast starts before 11 AM, lunch runs from 11 AM to before 4 PM, and dinner starts at 4 PM. All-day events are skipped. The wall checks the plan every five minutes while Meals is visible. At local midnight, today moves to the top and the next date appears at the bottom.

## Browse the calendar

Open **Calendar** in the App Tray for a seven-day agenda starting today. Use the arrows to browse or tap **Today** to jump back. Switch to **Month** to see calendar-colored markers and select a date. Calendar filters are local to this view. The Calendar tile keeps its saved calendar settings.

## Choose countdown events

**Next up** shows up to three countdown events after today, ordered by date and up to 30 days ahead. To mark an individual event, put `[Countdown]` at the beginning or end of its title, for example `Family trip [countdown]`. Next up displays the title without the marker.

For a dedicated countdown calendar, select **All events** in the phone calendar settings. Turn off **Show in Calendar** to keep the dates visible only in Next up. Existing installations use `HOMECALENDAR_COUNTDOWN_CALENDAR` as the initial dedicated calendar. Other calendars start with **Marked & special dates** when previously visible, or **Off** when hidden. Titles containing Birthday, Christmas, New Year, Halloween, or Valentine also qualify and are labeled by type. Matching ignores capitalization.

## Prepare a Daylight briefing with Gemini

Tap the pet’s speech bubble for today’s details. **Hourly weather** shows temperature and precipitation chances for the remaining hours available today (up to 12 hours). The Weather and Calendar buttons open the full apps. These actions work without Gemini.

To enable automatic summaries, create a [Gemini API key](https://aistudio.google.com/apikey) and set it in the Pi’s `/etc/daylight/daylight.env` or the local server’s `.env`. Restart Daylight (`sudo systemctl restart daylight` on the Pi). Remove the key and restart to turn off sharing.

```dotenv
HOMECALENDAR_GEMINI_API_KEY=your-key
HOMECALENDAR_GEMINI_MODEL=gemini-3.1-flash-lite
```

**Setting the key enables background sharing with Google.** While the local wall dashboard is active, Daylight sends the local date and time and fresh details from visible modules. These can include up to 24 remaining or all-day events from enabled calendars (including events beyond the tile limit), their titles and times, today’s countdown titles, meal names, weather, and alert names and severity. Titles can contain personal information. Daylight excludes separate location, notes, family profile and credential fields. The API key stays on the server and authenticates requests to Google.

Daylight prepares a briefing at **6 AM, noon, 4 PM and 8 PM** in the wall’s time zone. If the dashboard is inactive, it catches up for the current time period when it returns. Before 6 AM, only local details appear. Tap the bubble to see up to four illustrated tips and when they were prepared. Choose **Details** for the live list. Without a summary, the list opens directly.

The Pi keeps the latest summary in memory. Returning to the dashboard reuses it until the next scheduled time unless the following details change.

- Today’s calendar plans (titles, start or end times, additions and cancellations) or meal plan
- Severe or extreme weather alerts
- Forecast thunderstorms, snow, a high of at least 95°F (35°C) or a low at or below 32°F (0°C)

Routine weather updates, countdowns expiring and appointments starting or ending do not trigger Gemini. Restarting Daylight clears the cache. The Pi starts at most one generation every five minutes, so a change close to a scheduled time can delay it briefly. Provider usage charges may apply. If Gemini fails, the local details remain available. Check the calendar and official alerts for important decisions.

## Add Google Maps travel estimates

Enable [Routes API](https://developers.google.com/maps/documentation/routes/get-api-key) for your Google Cloud project and restrict the API key to Routes API. Put these settings in the ignored `.env` file for local development or `/etc/daylight/daylight.env` on the Pi. Restart Daylight after editing.

```dotenv
HOMECALENDAR_GOOGLE_MAPS_KEY=your-routes-key
HOMECALENDAR_TRAVEL_ORIGIN="10 Example Lane, Example Town, NY 10001"
HOMECALENDAR_TRAVEL_CALENDARS=Family
HOMECALENDAR_TRAVEL_BUFFER_MINUTES=10
```

List the exact names of the calendars you want to use for travel estimates, separated by commas. On the wall, the Calendar tile checks the next visible timed event with an address in the two hours before it starts. Daylight shows a suggested departure time, drive time with traffic, and estimated arrival if you leave now. It checks about every 10 minutes while eligible. Use **Show travel estimates** in **Calendar settings** to turn the estimates on or off. When an address matches only partially or Google cannot provide a traffic estimate, the Calendar tile still shows the event.

Enabling travel sends the configured starting address and eligible event destination to Google Maps. Daylight keeps the API key on the server and displays the estimate on the local wall. Google's [Terms of Service](https://maps.google.com/help/terms_maps/) and [Privacy Policy](https://policies.google.com/privacy) apply. See the [Routes API policies](https://developers.google.com/maps/documentation/routes/policies) before making this integration available outside your household.

## Events and general log

Open **Settings → Events** on the wall or **Activity → Events** in the phone console. Momentary events expire after one minute. Permanent events stay active until dismissed or resolved, and dismissed events remain in the list until cleared. **Clear events** leaves the general log intact.

**Settings → General log** shows the latest 300 entries, each labeled by module. Daylight stores both lists in its local SQLite database. Dismissing or clearing events uses the same edit PIN as dashboard changes when one is configured.

## Checks

```sh
npm run check
npm run check:release
```

The first command runs linting, tests, and the production build. The second boots an extracted release and checks the wall, its browser bundle, and the layout and calendar APIs.

## Release flow

- Pull requests and pushes to `main` verify the app.
- From a clean `main` checkout, run `npm run release -- 0.1.13` with the version you want to publish. The command commits the version update in `package.json` and `package-lock.json`, creates an annotated `v0.1.13` tag, and pushes `main` and the tag together to `origin`. The tag sets the Pi release version.
- Add `--notes /path/to/release-notes.md` to publish a Markdown summary of user-facing changes. The annotated tag stores the notes. GitHub generates notes automatically when the tag has no notes.
- GitHub Actions packages and tests the app before publishing the release. If the push fails, run the same command again from the tagged commit after resolving the error.
- Install the Pi release once to enable updates with rollback from the wall or phone console.

Provider credentials belong in the local service. Home Assistant can supply device state and automations through an adapter. Dashboard settings and layouts belong in the local SQLite store.

## Connect indoor climate and lights

### Create a long-lived access token

1. Sign in to Home Assistant and open your **User profile → Security**.
2. Under **Long-Lived Access Tokens**, select **Create Token** and give it a name such as `Daylight Wall`.
3. Copy the token when it appears. Home Assistant shows it only once. Keep it private and put it in `HOMECALENDAR_HOME_ASSISTANT_TOKEN` on the Daylight server. [Home Assistant authentication](https://www.home-assistant.io/docs/authentication/)

### Find the entity IDs

1. In Home Assistant, open **Settings → Devices & services → Entities** and search for a device by name. Open its entity and copy the **Entity ID** from its settings. You can also search for it under **Developer Tools → States**, where you can see its current value and attributes. [Home Assistant Developer Tools](https://www.home-assistant.io/docs/tools/dev-tools/)
2. Copy the full ID, including the prefix before the dot. A device can expose several entities. For example, a thermostat might have both a `climate.hall` entity and a separate temperature sensor.
3. Choose the entities you want in Daylight. Use `climate.*` for thermostat status, `light.*` for individual lights or Home Assistant light groups, and `sensor.*` for sensors whose `device_class` is `temperature` or `humidity`. In Developer Tools, you can check that the sensor reports a reading before adding it.

### Configure Daylight

Add these values to `.env` for local development or `/etc/daylight/daylight.env` on the Raspberry Pi. Use the Home Assistant base URL reachable from the Daylight server, the token you copied, and your own entity IDs separated by commas.

```dotenv
HOMECALENDAR_HOME_ASSISTANT_URL=http://homeassistant.local:8123
HOMECALENDAR_HOME_ASSISTANT_TOKEN=your_long_lived_token
HOMECALENDAR_HOME_ASSISTANT_ENTITIES=sensor.indoor_temperature,sensor.indoor_humidity,climate.hall,light.kitchen
```

Restart Daylight and check **Settings → Server Setup → Home Assistant**. On the Pi, run `sudo systemctl restart daylight`. Confirm the readings and lights appear in **Home**. Open **Home** in the wall App Tray to browse the configured devices by **Room** or **Type**. Thermostats show the current temperature, target, and reported heating or cooling status. Lights can be switched on or off. Rooms come from Home Assistant areas. Devices appear under **Unassigned** if they have no area or the token cannot access the area lookup. Temperature and humidity sensors use their corresponding Home Assistant device classes. [Home Assistant REST API](https://developers.home-assistant.io/docs/api/rest/)

On the wall, open **Settings → Indoor climate & lights** to choose the dashboard reading and one or more lights. Daylight saves the selection automatically. The tile uses a single button for the selected lights, including a Home Assistant light group if you selected one. Until a dashboard selection is saved, Daylight shows the first thermostat (or climate sensor) and the first light in the configured list. Live controls and device selection are available on the kiosk’s loopback address, `http://127.0.0.1:4173/`.

When the dashboard reading is a thermostat, the tile shows a dial and an eight-hour graph. Use **Show eight-hour temperature graph** in the same settings to hide or restore the graph. The selected thermostat needs to be included in Home Assistant’s Recorder for its history to appear. [Home Assistant History integration](https://www.home-assistant.io/integrations/history/)

### Show the front-door camera

Add the camera entity ID as `HOMECALENDAR_FRONT_DOOR_CAMERA` in the same Daylight server environment file. For automatic display, set `HOMECALENDAR_DOORBELL_ENTITY` to the press entity you see change in **Developer Tools → States** when you ring the bell. Daylight accepts a `binary_sensor.*` entity that goes from off to on, or an `event.*` entity that reports a `ring` event. [Home Assistant doorbell events](https://www.home-assistant.io/integrations/event/)

Restart Daylight. On the wall, open **Home → Watch live**. A ring opens the camera for 30 seconds. Daylight requests a still while connecting to Home Assistant WebRTC on the local network, then falls back to HLS if necessary. Camera and package access stays on the kiosk’s loopback address.

For Starling, set the bell to its `binary_sensor.*_doorbell_pushed` entity. Daylight uses the matching prefix for `package_delivered`, `package_retrieved`, `is_online`, `person_detected`, `motion_detected`, `animal_detected` and `vehicle_detected`. Enable package notifications in Google Home and include both package sensors in Home Assistant Recorder so Daylight can catch up after disconnects (up to 24 hours). For stills, verify **Read** and **Camera** access on Home Assistant’s Starling Developer Connect key. Check the Starling integration logs if a still is missing.

Delivery triggers a ten-second notification and a persistent package indicator. Daylight requests one snapshot and, if unavailable, briefly tries to capture a WebRTC frame. The Pi keeps only the latest delivery and its optional photo in SQLite. Retrieval or **Mark collected** removes the photo and indicator. Clearing a notification only dismisses the banner.

## Control Sonos from the wall

1. Find the local IPv4 address of a Sonos speaker in your usual group. A DHCP reservation keeps the address stable.
2. Set `HOMECALENDAR_SONOS_IP` in `.env`, or in `/etc/daylight/daylight.env` on the kiosk, and restart Daylight.
3. Open the wall through `http://127.0.0.1:4173/` on the Pi and tap **Sonos** in the App Tray. In development, use Vite's loopback URL.

Tap the Sonos tile on the dashboard, then tap the arrow to open the full app. Tap a favorite’s thumbnail to reveal **Play** and **Add to end of queue**. Adding a favorite leaves current playback alone. Direct streams such as radio stations only offer **Play**. Use Playing on to switch groups, Group rooms to add or remove rooms, and the group and room volume sliders to adjust levels. The queue shows album artwork when Sonos provides it. The dashboard prefers the configured speaker’s group when it is playing and checks other groups when it is idle. Save and manage your favorites in the Sonos app. Daylight’s Sonos controls are available on the kiosk’s loopback address.

Use **Arrange** in the full Sonos view to save a custom order, pins, and collections in the shared layout. Sonos still owns the favorites. New items appear after the saved order.

Liner notes uses local playback details by default. To enable songwriting, performance, production and studio credits and first release years, set `HOMECALENDAR_MUSICBRAINZ_CONTACT` to a contact email or URL in the same environment file and restart. When Liner notes is displayed, the Pi sends the track title, artist, and album to MusicBrainz with that contact in the user agent. Daylight keeps full credits for a year. A date alone or no match is cached in memory for five minutes. Daylight accounts for edition labels and dotted initials. When multiple recordings match, it uses the track length locally and favors a recording only if it appears on at least five times as many matching editions as the runner-up. Credits and covers share a 1.5-second minimum interval between MusicBrainz requests per server process. A 503 or 429 pauses both and allows at most one short-delay retry. Missing, ambiguous, or offline results use optional stories or Sonos details. The page retries a failed lookup once after 15 seconds while the track remains visible. Remove the setting and restart to disable lookups.

In the wall Sonos app, tap the sleeve or Liner notes for the artwork, full credits and song details. Recording and production dates come from dated studio and producer relationships in MusicBrainz. The first release date is separate from the album year shown by Sonos. With `HOMECALENDAR_MUSICBRAINZ_CONTACT` set, the Pi also searches MusicBrainz by album and artist for official editions and sends release and image IDs to the Cover Art Archive. Daylight looks for a matching front and back from one release, checking up to six vinyl editions, then three CDs, then two cassettes. The viewer identifies the format. A scan explicitly marked as a record label can replace the artwork on the spinning record. A streaming album may match a different pressing. When a rear scan is missing, only the front is available.

The Pi stores scans in `sleeves.sqlite` under `HOMECALENDAR_DATA_DIR` for offline use. It grows on demand up to 8 GiB of image data or 50,000 entries, evicts the oldest entries first, and pauses new downloads near 4 GiB of free space. Unmatched albums and front-only results are checked again after a day. To clear the cache, stop Daylight, remove only `sleeves.sqlite` and restart. Removing the MusicBrainz contact disables both archive access and cached sleeve display.

Open **Settings → Integrations** on the phone or **Settings → Server Setup** on the wall. Under **Sonos music information**, choose **On**, **Off**, or **Default** for Gemini liner notes and MusicBrainz, then tap **Apply music settings**. The Pi saves these choices in SQLite across updates. The active Sonos view picks up changes on its next refresh without a restart. Turning off MusicBrainz also hides archive scans. The briefing setting is independent.

**Default** follows the Pi environment. MusicBrainz defaults on when a contact is configured. Gemini liner notes defaults off unless `HOMECALENDAR_GEMINI_LINER_NOTES=1`. The existing `HOMECALENDAR_GEMINI_API_KEY` works for stories. Add missing credentials on the Pi and restart Daylight once after changing the environment. All lookups require Sonos to be configured. If generation fails or no sourced facts pass validation, Daylight can display a short Wikipedia artist or album introduction with attribution. Daylight sends song, album or artist names to English Wikipedia and sends article excerpts and track metadata to the configured Gemini model. Usage charges may apply. With Gemini liner notes enabled, the Sonos app automatically requests stories alongside credits, including when MusicBrainz is slow, unavailable, or returns only partial information. Opening details reuses the same lookup. A title and artist are enough for Gemini even when Sonos omits the album. MusicBrainz and sleeve searches still require an album. If direct article titles miss the song, Daylight searches English Wikipedia for the artist and song together. Longer articles can supply recording anecdotes, chart peaks, certifications, and early career stories. The Pi starts at most one new story lookup every 15 seconds. Empty and excerpt-only results expire after five minutes or sooner if the provider failed. Open the full Liner notes to see lookup times and cached results. Check Activity → General log for provider failures. Daylight checks that supporting excerpts occur in the cited article. Generated summaries can still be wrong. Choose **Off** for Gemini liner notes to stop both Wikipedia and Gemini music lookups.

The Pi stores successful MusicBrainz credits and verified Gemini stories separately in `liner-notes.sqlite` under `HOMECALENDAR_DATA_DIR` for 365 days, across restarts and updates. It keeps up to 50,000 provider results, each up to 16 KiB, evicting the oldest first. The cache contains music information, including article titles and lookup times. It does not store API keys or raw provider responses. Disabling a provider also hides its cached results. To clear this cache, stop Daylight, remove only `liner-notes.sqlite`, and restart.
