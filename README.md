# Daylight

Local-first family hub for a portrait Raspberry Pi touchscreen.

Use **Appearance** to choose Light, Dark, or System on each device. The wall keeps Appearance, Arrange, and Help in its bottom menu.

## Run the demo

```sh
npm install
npm run dev
```

Open Vite's local URL. Open the same URL with `?view=wall` in a second tab for the wall display. Edit a module, then select **Apply**. The second tab updates automatically. **Discard** restores the shared layout in the current view.

Open **Module lab** or add `?view=modules` to the dev URL to compare a module at all four sizes. The lab reuses the dashboard grid and module components, supports wall and compact preview widths, and offers sample states such as an empty, offline, or long-title agenda. Lab previews use fixtures and do not read or update the shared layout. The lab is excluded from the Pi build.

## Run on the Pi and edit from your phone

For a new SD card and a wall display that starts automatically, follow the [Raspberry Pi kiosk setup](deploy/raspberry-pi.md).

Requires Node.js 22.13 or newer. Use the unpacked release or run `npm run build` in a source checkout. The released server uses Node's built-in SQLite and needs no package install.

1. Copy `.env.example` to `.env`. Set `HOMECALENDAR_HOST=0.0.0.0` and choose a dedicated edit PIN of at least six digits in `HOMECALENDAR_PIN`.
2. Run `npm start` on the Pi. Open `http://127.0.0.1:4173/?view=wall` in Chromium kiosk mode.
3. On a phone on the same trusted home network, open the Pi's LAN address on port 4173. Edit the layout, enter the PIN, and select **Apply**.

The server stores the shared layout in `.homecalendar/layout.sqlite` by default. Set `HOMECALENDAR_DATA_DIR` to an absolute persistent directory if you run from versioned release folders. Keep this directory across releases and reboots. For this HTTP demo, use a dedicated PIN and keep the app within the trusted LAN. Use HTTPS before sending credentials on an untrusted network.

The service starts with the default shared layout. Saved layouts from the earlier browser-only demo serve as an offline fallback until the shared service first responds.

## Checks

```sh
npm run check
```

The command runs linting, unit tests, TypeScript checks, and a production build.

## Release flow

- Pull requests and pushes to `main` verify the app.
- Pushing a `v*` tag packages the display and local layout server and creates a GitHub Release.
- Pi deployment remains manual until rollback and device-update behavior are designed.

Provider credentials belong in the local service. Home Assistant can supply device state and automations through an adapter. Dashboard settings and layouts belong in the local SQLite store.
