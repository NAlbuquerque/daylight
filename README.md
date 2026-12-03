# Daylight

Local-first family hub for a portrait Raspberry Pi touchscreen.

See the [Daylight design guide](DESIGN.md) for typography, layout, and interaction patterns.

On the wall, tap **Dashboard**, **Letter Board**, **Weather**, or **Calendar** in the App Tray, or swipe sideways between them. Tap or swipe the App Canvas, or swipe down on the App Tray, to hide the tray. It also hides after 10 seconds of inactivity. Swipe up from the bottom edge or tap the pull tab to reopen it. Open **Settings** to change **Appearance** or **Text size** for this display, or to find **Help**. Press and hold a Dashboard module to arrange the cards. Drag an icon from the **Module Tray** to place it. Tap **Done** to exit without edits. After making changes, use **Apply** or **Discard** in the Module Tray.

The Dashboard hold delay defaults to 650 ms. Set `HOMECALENDAR_ARRANGE_HOLD_MS` in `.env` or `/etc/daylight/daylight.env` on the kiosk and restart Daylight to change it.

## Run the demo

```sh
nvm use
npm ci
npm run dev
```

Open Vite's local URL. Open the same URL with `?view=wall` in a second tab for the wall display. Edit a module, then select **Apply**. The second tab updates automatically. **Discard** restores the shared layout in the current view.

Open **Module lab** or add `?view=modules` to compare modules at all four sizes or edit a sample letter board in portrait. The lab reuses the dashboard grid and module components at standard and compact widths. Lab edits stay in the preview. The lab is excluded from the Pi build.

## Run on the Pi and edit from your phone

For a new SD card and a wall display that starts automatically, follow the [Raspberry Pi kiosk setup](deploy/raspberry-pi.md).

Requires Node.js 24 LTS (24.12 or newer). Use the unpacked release or run `npm run build` in a source checkout. The released server uses Node's built-in SQLite and bundles its server dependencies.

1. Copy `.env.example` to `.env`. Set `HOMECALENDAR_HOST=0.0.0.0` and choose a dedicated edit PIN of at least six digits in `HOMECALENDAR_PIN`.
2. For live weather, [set the forecast location](#set-the-forecast-location).
3. Run `npm start` on the Pi. Open `http://127.0.0.1:4173/?view=wall` in Chromium kiosk mode.
4. On a phone on the same trusted home network, open the Pi's LAN address on port 4173. Edit the layout, enter the PIN, and select **Apply**.

The server stores the shared layout in `.homecalendar/layout.sqlite` by default. Set `HOMECALENDAR_DATA_DIR` to an absolute persistent directory if you run from versioned release folders. Keep this directory across releases and reboots. For this HTTP demo, use a dedicated PIN and keep the app within the trusted LAN. Use HTTPS before sending credentials on an untrusted network.

The service starts with the default shared layout. Saved layouts from the earlier browser-only demo serve as an offline fallback until the shared service first responds.

## Set the forecast location

During onboarding, add approximate coordinates for your ZIP code or city to the server environment. Use `.env` in a local checkout or `/etc/daylight/daylight.env` for the kiosk service. For example, ZIP 08857 in Old Bridge, NJ:

```dotenv
HOMECALENDAR_WEATHER_LATITUDE=40.39
HOMECALENDAR_WEATHER_LONGITUDE=-74.33
HOMECALENDAR_WEATHER_LOCATION="Old Bridge, NJ 08857"
```

Restart Daylight and confirm the location under **Settings → Server Setup**. Daylight fetches current conditions and a seven-day forecast from [Open-Meteo](https://open-meteo.com/). The free noncommercial service requires no API key. If the service is unavailable, the clock and dashboard continue to work.

## Connect Apple Family Calendar

1. Sign in to iCloud Calendar and check the exact name of the shared calendar. Start with the Apple Account that can already see **Family**.
2. Create a Daylight [app-specific password](https://support.apple.com/en-us/102654) from that Apple Account. Apple requires two-factor authentication for this.
3. In a local checkout, put the values below in the ignored `.env` file. On the Pi with the kiosk service, use `/etc/daylight/daylight.env` and keep it readable only by root. Restart Daylight after editing the file.

```dotenv
HOMECALENDAR_ICLOUD_ACCOUNT=your-apple-account@example.com
HOMECALENDAR_ICLOUD_APP_PASSWORD=your-app-specific-password
HOMECALENDAR_ICLOUD_CALENDARS=Family
```

To show more than one iCloud calendar, list the exact names separated by commas. If two calendars share the same name, give the one you want a unique name. Daylight reads events directly from iCloud and keeps event details on the Pi's local dashboard. The phone editor can see the configured calendar names and change which calendars the wall shows.

Open **Settings** and tap **Calendar** under **Modules** on the wall or in the phone editor. Toggle each calendar or choose its color, then tap **X** and **Apply**. If the Calendar tile shows **Schedule unavailable**, check the Apple Account, app-specific password, and calendar name. A shared calendar must be visible through CalDAV to that account. The Module Lab uses sample calendars.

## Browse the calendar

Open **Calendar** in the App Tray for a seven-day agenda starting today. Use the arrows to browse or tap **Today** to jump back. Switch to **Month** to see calendar-colored markers and select a date. Calendar filters are local to this view. The Calendar tile keeps its saved calendar settings.

## Choose countdown events

**Next up** shows up to three countdown events after today, ordered by date and up to 30 days ahead. To mark an individual event, put `[Countdown]` at the beginning or end of its title, for example `Family trip [countdown]`. Next up displays the title without the marker.

To count down to all events on a dedicated iCloud calendar, add its exact name to `HOMECALENDAR_ICLOUD_CALENDARS`, then set `HOMECALENDAR_COUNTDOWN_CALENDAR` to the same name and restart Daylight. You can turn off that calendar in Calendar settings and keep its events in Next up. Individually marked events follow the Calendar tile’s calendar selection. Titles containing Birthday, Christmas, New Year, Halloween, or Valentine also qualify and are labeled by type. Matching ignores capitalization.

## Add Google Maps travel estimates

Enable [Routes API](https://developers.google.com/maps/documentation/routes/get-api-key) for your Google Cloud project and restrict the API key to Routes API. Put these settings in the ignored `.env` file for local development or `/etc/daylight/daylight.env` on the Pi. Restart Daylight after editing.

```dotenv
HOMECALENDAR_GOOGLE_MAPS_KEY=your-routes-key
HOMECALENDAR_TRAVEL_ORIGIN="10 Example Lane, Example Town, NY 10001"
HOMECALENDAR_TRAVEL_CALENDARS=Family
HOMECALENDAR_TRAVEL_BUFFER_MINUTES=10
```

List the exact names of the calendars you want to use for travel estimates, separated by commas. On the wall, the Calendar tile checks the next visible timed event with an address in the two hours before it starts. Daylight shows a suggested departure time, drive time with traffic, and estimated arrival if you leave now. It checks about every 10 minutes while eligible. Use **Show travel estimates** in **Calendar settings**, then tap **X** and **Apply** to turn the estimates on or off. When an address matches only partially or Google cannot provide a traffic estimate, the Calendar tile still shows the event.

Enabling travel sends the configured starting address and eligible event destination to Google Maps. Daylight keeps the API key on the server and displays the estimate on the local wall. Google's [Terms of Service](https://maps.google.com/help/terms_maps/) and [Privacy Policy](https://policies.google.com/privacy) apply. See the [Routes API policies](https://developers.google.com/maps/documentation/routes/policies) before making this integration available outside your household.

## Events and general log

Open **Settings → Events** on the wall or in the phone editor. Momentary events expire after one minute. Permanent events stay active until dismissed or resolved, and dismissed events remain in the list until cleared. **Clear events** leaves the general log intact.

**Settings → General log** shows the latest 300 entries, each labeled by module. Daylight stores both lists in its local SQLite database. Dismissing or clearing events uses the same edit PIN as dashboard changes when one is configured.

## Checks

```sh
npm run check
npm run check:release
```

The first command runs linting, tests, and the production build. The second boots an extracted release and checks the wall, its browser bundle, and the layout and calendar APIs.

## Release flow

- Pull requests and pushes to `main` verify the app.
- Pushing a `v*` tag packages and tests the display and local layout server before creating a GitHub Release.
- Pi deployment remains manual until rollback and device-update behavior are designed.

Provider credentials belong in the local service. Home Assistant can supply device state and automations through an adapter. Dashboard settings and layouts belong in the local SQLite store.

## Control Sonos from the wall

1. Find the local IPv4 address of a Sonos speaker in your usual group. A DHCP reservation keeps the address stable.
2. Set `HOMECALENDAR_SONOS_IP` in `.env`, or in `/etc/daylight/daylight.env` on the kiosk, and restart Daylight.
3. Open the wall through `http://127.0.0.1:4173/?view=wall` on the Pi and tap **Sonos** in the App Tray. In development, use Vite's loopback URL.

Use Previous and Next in the Sonos Favorites gallery on the dashboard, then tap the centered sleeve to start playback. Open Sonos in the App Tray to see Now Playing and Favorites together. Use Playing on to switch groups, Group rooms to add or remove rooms, and the group and room volume sliders to adjust levels. The dashboard prefers the configured speaker’s group when it is playing and checks other groups when it is idle. Save and manage your favorites in the Sonos app. Daylight’s Sonos controls are available on the kiosk’s loopback address.
