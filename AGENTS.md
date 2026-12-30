# Daylight — Project Guidance

Daylight is a local-first family hub for a 24.5-inch portrait Raspberry Pi 5 kiosk, with wall dashboard editing and a phone console for system administration. See `HomeCalendar.revised.md` for scope and roadmap.

## Project Map

- `MODULES.md` defines the proposed shared contract and adoption checks for dashboard modules and wall apps.
- `src/domain/moduleCatalog.ts` defines module IDs, labels, and default sizes. `src/domain/dashboard.ts` validates and migrates saved layouts.
- `src/modules/today/` is the reference for typed module settings, fixtures, and rendering. Use `?view=modules` to check all four sizes.
- `src/ui/` owns shared controls, panels, and theme tokens. `DESIGN.md` defines typography and touch standards. `src/help/guide.ts` lists shipped features in short, glanceable entries.
- `server/` owns local persistence and provider adapters. `deploy/raspberry-pi.md` covers hardware setup and kiosk operation.

## Rules

- Use strict TypeScript, Vite + React, and Node 24 LTS. Keep module rendering separate from provider data and credentials.
- The Pi owns shared layouts and settings in SQLite. Edits use the existing Apply and conflict flow. Preserve saved settings through schema migrations. The Pi stores optional overrides for wall theme and text size. Browser appearance outside the wall stays local.
- Calendar providers own their events and Home Assistant owns device state. Normalize each calendar source in a server adapter so Calendar can display iCloud, Google, and file-based calendars. Keep credentials on the server and require appropriate access controls before exposing private data. Core display and editing should degrade gracefully when providers are offline.
- A dashboard module can use its surface as a tap target to reveal more controls or open its full app. Provide a named keyboard control and a visible focus indicator.
- Use shared UI and theme tokens. Keep portrait touch targets large, support all four display sizes, and honor reduced motion. Use US English and locale-aware time, date, and temperature formatting.
- Keep changes focused. Update the in-app guide when a feature ships or changes. Keep setup in the README or Pi guide and roadmap detail in the PRD.

## Data and performance patterns

- Keep provider credentials and requests in the Pi server adapter. Share one browser snapshot or query across consumers of the same data. Pass data and commands into modules. Use separate queries for data with different scope or cadence, such as visible calendar ranges, thermostat history, and camera media.
- Share in-flight provider reads and bound caches by freshness and size. Cache slow-changing discovery and configuration separately from live state. Check provider state fresh when a command depends on it, then invalidate affected reads after the command. Keep stale data visibly marked when it is useful during an outage, and retain the existing access checks.
- Poll only while a consumer needs the data. Carousel slides stay mounted for swipe transitions, so use `useWallPageActive` for slide-local polling and timers. Stop timers and cancel browser reads on deactivation. Keep wall-wide events, such as the doorbell, active when their app is offscreen. Match timer frequency to what the screen displays.
- In new adapters, verify upstream request counts, cache invalidation after writes, and retry after a provider failure. When tuning the Pi, compare Chromium and Node CPU and memory for the same idle dashboard, app switches, and front-door camera session.

## Verify

- Verify wall UI on the large portrait display only. Skip phone-sized previews unless explicitly requested.

- `npm run check` runs lint, tests, and the production build.
- `npm run check:release` boots the packaged Pi release after the build. Add focused tests for settings, migrations, and adapter logic.

## Pushes and releases

- For a push request, push the requested commits to the branch’s configured upstream. Create a release only when requested.
- For a release, run `npm run release -- <major.minor.patch>` from a clean `main` checkout. It commits the version update in `package.json` and `package-lock.json`, then pushes `main` and the annotated `v<major.minor.patch>` tag together to `origin`. The tag triggers the GitHub Actions release workflow.
- If the push fails, resolve the error and rerun the same command from the tagged commit. Test the command with a temporary Git remote to avoid publishing a test release.
