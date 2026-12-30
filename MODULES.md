# Daylight module and wall app specification

**Version 0.1 · Proposed contract for built-in features**

This specification defines how a feature joins the dashboard, App Tray, settings, and Pi data layer. It applies to dashboard modules, including those with a wall app, and to standalone wall apps. The [product requirements](HomeCalendar.revised.md) describe future capabilities, including third-party modules. The [design guide](DESIGN.md) defines visual and interaction standards.

## 1. Identity and registration

A **dashboard module** is a card in the Dashboard grid. A **wall app** is a page in the App Tray shell. A feature can provide either or both surfaces. Multiple modules may link to the same app. Dashboard itself is a wall app owned by the shell.

| Registration | Required metadata | Optional metadata |
| --- | --- | --- |
| Dashboard module | Stable module ID, label, default enabled state, default size, card renderer | Destination app ID |
| Wall app | Stable app ID, label, icon, default tray position, canonical `view` value, page renderer | Legacy `view` aliases, availability predicate |
| Shared settings | Stable storage key, typed value, default resolution, and validator | Settings fields, migration for older values |

- Use one typed registry per surface. Derive the ID union and host lookups from each registry. Keep metadata imported by the server free of React, CSS, and browser APIs. A browser renderer map keyed by the same ID union can bind components without duplicating IDs as a second list.
- Treat module IDs, app IDs, URL values, and settings keys as separate compatibility boundaries. Keep them stable across label changes. If one must change, migrate persisted entries or accept existing aliases as appropriate.
- For the dashboard, persist one entry per registered module with its enabled state and size. Array order is display order. Disabling a module hides the card and ends its demand for data. Its settings and any independently available destination app remain accessible.
- The App Tray uses the shell's availability decision for tray entries, module links, and direct URLs. Default to available unless a prerequisite is missing. For example, an unconfigured integration may hide its app. If a requested app is unavailable, resolve to Dashboard. A configured app with a temporary provider failure should stay reachable and show its status.
- The shell owns navigation, URL handling, Dashboard fallback, tray order, transitions, and focus at page changes. Feature renderers request navigation through a host callback. A module receives an app-opening callback only when its destination is available. Any local reveal action remains available on its own terms.

## 2. Rendering and interaction

Adapters at the React composition boundary translate feature-specific hooks and data into the shared surface contract. Existing components can retain their internal prop signatures behind these adapters. These TypeScript shapes specify the boundary for the first implementation.

```ts
interface SurfaceProps<Settings, Model, Commands> {
  preferences: Readonly<RegionalPreferences>
  settings: Readonly<Settings>
  model: Readonly<Model>
  commands: Readonly<Commands>
}

interface ModuleProps<Settings, Model, Commands>
  extends SurfaceProps<Settings, Model, Commands> {
  size: ModuleSize
  openApp?: () => void
}

type WallAppProps<Settings, Model, Commands> =
  SurfaceProps<Settings, Model, Commands>

interface SettingsFieldsProps<Settings> {
  value: Readonly<Settings>
  disabled: boolean
  onChange: (next: Settings) => void
}
```

- Bind concrete types for each registered renderer. Use `undefined` for absent settings or commands. A provider-free feature can use a local model. Feature-specific props such as the list of configured calendars can extend the settings fields contract.
- Accept all four sizes from the dashboard host (`small`, `medium`, `tall`, and `wide`). The grid owns placement. The card preserves its primary information and actions as available space shrinks. Use container-based styling where appropriate.
- Use a named keyboard-operable control and visible focus for an app launcher or local reveal. If there are other controls on the card, keep those targets independently operable. The full app uses the available canvas, with one page title and room for the App Tray. Host-owned chrome stays outside feature renderers.
- Use the shared controls and theme tokens. Follow the design guide for portrait touch targets, text scaling, themes, and reduced motion. Format times, dates, and temperatures with the supplied regional preferences.
- Render from injected models and commands. A fixture can supply the same props as the live host, with deterministic time and test commands. Provide status alongside data as needed. Display loading, empty, unavailable, or access-restricted states distinctly when they apply. Label stale or partial data and preserve useful authorized content. Use sample data only in an explicit demo or preview.
- Expose commands as typed functions with a pending or unavailable state and a user-visible failure path. Prevent duplicate submissions while a command is pending. Commands that can safely run concurrently may have independent pending states.

### Wall app edges

The shell exposes the registered app ID through `data-active-app` and the visible clock edge through `data-clock="top"` or `"bottom"`. When the clock is hidden, the shell omits `data-clock`. The shell owns placement, timekeeping, and default theme colors. Apps keep their content in the remaining viewport.

In the feature stylesheet, scope optional overrides to `[data-active-app="…"]`. Add `[data-clock="top"]` or `[data-clock="bottom"]` when the two edges differ. Set `--wall-edge-background` to a CSS background, with optional `--wall-edge-text`, `--wall-edge-muted`, and `--wall-edge-shadow` for contrast. For continuous top artwork, mark the surface with `data-wall-bleed="top"`. The shell overlays the clock on that artwork and supplies `--wall-bleed-top` for the surface to add to its content inset (use a fallback of `0px`). Provide a contrasting `--wall-edge-scrolled` background if the artwork scrolls away. See Sonos and Calendar. Keep feature selectors and artwork in the feature stylesheet.

Mark redundant date or time elements with `data-wall-clock-redundant`. Keep dates used for navigation visible. Check both edges with the App Tray open and closed, scrolling, large text, and both themes.

## 3. State and settings

| State | Owner | Examples |
| --- | --- | --- |
| Shared configuration | Pi SQLite layout | Module order, enabled state, size, calendar colors, Letter Board message |
| Browser preferences | Browser, through the host or feature preference helper | Tray order and edge, Calendar view selection |
| Transient interaction | Mounted surface | Expanded card, selected date, pending action |
| Provider state and credentials | Provider and Pi adapter | Calendar events, Home Assistant device state, Sonos playback |

- Resolve shared settings once for each owner, then supply the same value to its consumers. Validate at the domain/server boundary using a runtime validator. Define defaults for a new layout and for existing layouts with missing optional fields. Defaults may use authorized discovery, as Home does, and must also handle missing or offline discovery. Rendering a default must never save it implicitly.
- Shared settings fields emit draft changes to the host. The host previews changes locally, sends the configuration with its starting revision through the existing Apply flow, and honors existing edit PIN checks. A stale revision returns HTTP 409 with the latest snapshot. Keep the conflicting draft local until the user discards it or retries from the latest configuration. Discard restores the latest applied settings.
- Keep schema migrations at the persisted layout boundary. Test migration of saved configurations through every affected version. Preserve user values and order when adding fields or registrations. Use an explicit migration when removing or renaming keys.
- Scope settings by their owner, independently of surface IDs. Calendar's saved `agenda` settings serve the Calendar module, Calendar app, and Countdown module. Features without any shared settings omit a storage entry.
- Reserve shared layout writes for configuration. Send device and playback actions through provider commands. Keep browser preferences and transient state outside the shared layout.

## 4. Data, lifecycle, and access

- Put provider requests, credentials, normalization, and authorization in Pi server adapters. Browser adapters call Daylight endpoints and pass typed models and commands to renderers. Enforce access on the server before serving private data or executing commands. App availability, hidden cards, and an inactive page are UI state. Avoid exposing private fields through a less restricted endpoint, including the shared layout response. Partition authorized caches by query scope and access context where those change the response.
- Share one browser query per equivalent request across active consumers. Declare the inputs, consumer activity, and owner for each query. Give different ranges or cadences their own queries, such as the Calendar app's visible range, thermostat history, and camera media. Keep discovery separate from frequently changing state.
- The shell sets page activity and makes offscreen or paused pages inert. Pages can stay mounted across transitions. Slide-local effects use `useWallPageActive()` to start work when active, and cancel reads, clear timers, and ignore late results on deactivation. A shared query stays active while any consumer needs it, including open settings. Wall-wide services such as the doorbell follow the wall lifecycle independently of the current app.
- Give Pi reads bounded caches and share equivalent in-flight reads. Define freshness and failure behavior for each query. Allow the next eligible refresh after failure. Read current provider state before any command whose validity depends on it, then invalidate affected reads and refresh visible consumers.
- Keep core display and layout editing usable when a provider is unconfigured or offline. For each integration, document the server access policy, query and command capabilities, and states each consumer can render.

## 5. Built-in registrations

This inventory records the shipped IDs, links, and settings relationships that adoption must preserve. Dashboard defaults and sizes come from the current catalog and layout defaults.

| Feature | Dashboard module IDs and defaults | Wall app ID and `view` | Shared settings key and consumers |
| --- | --- | --- | --- |
| Dashboard | Shell | `dashboard` → `wall` | Layout and regional preferences owned by the shell |
| Clock | `clock` · wide · enabled | — | — |
| Word of the Day | `word` · medium · disabled | — | — |
| Weather | `weather` · wide · enabled, `time-weather` · wide · disabled | `weather` → `weather` | — |
| Calendar and Countdown | `agenda` · wide · enabled, `countdown` · medium · enabled | `calendar` → `calendar` | `agenda` · both cards and Calendar app |
| Home | `home` · medium · enabled | `home` → `home` | `home` · card and app |
| Sonos | `sonos` · medium · disabled | `sonos` → `sonos`, when configured | `sonos` · dashboard card layout |
| Letter Board | — | `letter-board` → `board` | `letterBoard` · app and screen saver |

The Calendar card opens Calendar. Countdown reveals dates in place. Both weather cards open Weather. Home and Sonos cards open their matching apps when available. The screen saver, front-door and video overlays, and phone console are shell or system surfaces.

## 6. Adoption and verification

1. Consolidate registration starting with [module catalog](src/domain/moduleCatalog.ts), [dashboard configuration](src/domain/dashboard.ts), [wall app shell](src/components/WallApps.tsx), and [root composition](src/App.tsx). Derive lookup, navigation, and renderer coverage from the registries. Preserve route and storage compatibility. Verify disabled cards, shared destinations, direct links, and fallback when Sonos is unavailable.
2. Adapt [dashboard rendering](src/components/DashboardModuleView.tsx) and the app renderers to the typed boundaries. Use keyed bindings that require every registered ID to have a renderer. Use Calendar to verify shared settings across surfaces, Weather to verify two launchers for one app, and Letter Board to verify an app with no card. Use the shared draft and Apply boundary for module settings that currently save automatically through System Settings.
3. Audit query ownership and activity. Weather currently polls whenever the wall is visible. The dashboard Calendar snapshot starts on an active Dashboard even when both calendar-dependent cards are disabled. Gate each by actual consumer demand and verify that shared queries stop after the last consumer deactivates. Exercise Calendar ranges, Home history, and wall-wide doorbell activity as independent scopes.
4. Verify every card in [Module Lab](src/dev/ModuleLab.tsx) at all four sizes. Use the dev [Wall Preview](src/dev/WallPreview.tsx) or the Pi wall for app navigation. Check the design guide's touch, focus, and reduced-motion cases and exercise applicable provider states with fixtures.
5. Add focused tests for changed defaults and migrations, Apply/Discard and conflict handling, request deduplication, activation and cancellation, provider failure and retry, and command invalidation and access as applicable. Run `npm run check` for implementation changes and update the [in-app guide](src/help/guide.ts) when user-visible behavior ships.
