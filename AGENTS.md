# Daylight — Project Guidance

Daylight is a local-first family hub for a 24.5-inch portrait Raspberry Pi 5 kiosk, with dashboard editing from the phone and wall. See `HomeCalendar.revised.md` for scope and roadmap.

## Project Map

- `src/domain/moduleCatalog.ts` defines module IDs, labels, and default sizes. `src/domain/dashboard.ts` validates and migrates saved layouts.
- `src/modules/today/` is the reference for typed module settings, fixtures, and rendering. Use `?view=modules` to check all four sizes.
- `src/ui/` owns shared controls, panels, and theme tokens. `src/help/guide.ts` lists shipped features in short, glanceable entries.
- `server/` owns local persistence and provider adapters. `deploy/raspberry-pi.md` covers hardware setup and kiosk operation.

## Rules

- Use strict TypeScript, Vite + React, and Node 24 LTS. Keep module rendering separate from provider data and credentials.
- The Pi owns shared layouts and settings in SQLite. Edits use the existing Apply and conflict flow. Preserve saved settings through schema migrations. Device appearance stays local to the browser.
- Calendar providers own their events and Home Assistant owns device state. Normalize each calendar source in a server adapter so Calendar can display iCloud, Google, and file-based calendars. Keep credentials on the server and require appropriate access controls before exposing private data. Core display and editing should degrade gracefully when providers are offline.
- A dashboard module can use its surface as a tap target to reveal more controls or open its full app. Provide a named keyboard control and a visible focus indicator.
- Use shared UI and theme tokens. Keep portrait touch targets large, support all four display sizes, and honor reduced motion. Use US English and locale-aware time, date, and temperature formatting.
- Keep changes focused. Update the in-app guide when a feature ships or changes. Keep setup in the README or Pi guide and roadmap detail in the PRD.

## Verify

- `npm run check` runs lint, tests, and the production build.
- `npm run check:release` boots the packaged Pi release after the build. Add focused tests for settings, migrations, and adapter logic.
