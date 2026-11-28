# Daylight — Project Guidance

## Product Intent

Home Calendar is a local-first, subscription-free family hub for a portrait, wall-mounted 24.5-inch touchscreen. It should make the household's day easier to understand and act on while remaining playful, calm, and private.

The product is touch-first and optimized for the Raspberry Pi 5 kiosk display. Treat it as a household appliance, not a conventional desktop web application.

## V0 Scope

Prioritize the core family dashboard:

- Clock, locally configurable weather, today/upcoming Google Calendar events, and countdowns.
- Local-folder photo screensaver with sleep/wake behavior.
- Home Assistant integration for a small set of favorite home controls and doorbell-camera events.
- Local settings for calendar selection, display preferences, themes, module order, and PIN-protected administration.
- Portrait Chromium kiosk on a Raspberry Pi 5 with a 256 GB SD card.

Defer Apple Calendar, Apple Reminders bridging, the AI assistant, digital pet, games, third-party modules, and broad smart-home coverage until the V0 experience is stable.

## High-Level Design

### Runtime and data boundaries

- Build the display as a TypeScript Vite + React application.
- Run the production display in Chromium kiosk mode on the Raspberry Pi; use a Mac for local development and emulation.
- Keep app configuration, module preferences, sync state, and cached display data in a local SQLite database on the Pi.
- Google Calendar is the initial calendar source of truth. Home Assistant is the source of truth for connected home devices.
- Keep selected screensaver photos in a local folder on the Pi. Future LAN-drive synchronization must run asynchronously and never block the display; the local cache remains usable when the network is unavailable.
- Provide a small local service/API boundary for integrations so the UI does not directly embed third-party credentials or provider-specific logic.

### Application structure

- Use independent modules for calendar, weather, countdowns, photos/screensaver, Home Assistant controls, settings, and diagnostics.
- Modules must consume a shared UI component library, interaction conventions, and theme tokens. Do not build competing versions of common controls, dialogs, cards, navigation, settings rows, or loading/error states.
- Keep integration adapters separate from UI modules. A module receives normalized, display-ready data and reports user actions through its adapter/service.
- Treat the dashboard layout as configuration: enabled modules, size, position, and dock order should be stored rather than hard-coded.
- Design for graceful degradation: cached calendar/weather data and local photos remain visible if an integration or the internet is unavailable.

### Security and operations

- Do not store secrets in the frontend bundle. Use local environment/configuration management and least-privilege tokens.
- Protect settings and personal information with PIN-based roles and guest/locked-down display modes.
- Auto-start on boot and recover from a single browser/app crash. Stop restart loops after repeated failures and leave useful local diagnostics.
- Minimize write-heavy logs on the SD card and provide a path for backup to the Mac Studio or Synology.

## UX and Visual Direction

- Default to a clean, Apple-inspired interface: calm hierarchy, readable at a glance, progressive disclosure, and restrained motion.
- Preserve delight through optional themes, the letter board, celebrations, and future companion features; none may make routine information harder to use.
- Optimize for direct touch on a 24.5-inch portrait display. Use comfortably large touch targets, generous spacing, immediate visible feedback, and simple single-touch gestures.
- The letter board is a full portrait experience and a screensaver option, not a small widget. It must remain simple and safe for a child to edit.
- Support light mode, dark mode, and themes exclusively through shared tokens so every module remains visually coherent and accessible.
- Use the button, field, and panel primitives in `src/ui` for new UI. Add reusable variants and color tokens there when needed.

## Language, Locale, and Units

- Use US English for all user-facing text, source text, examples, documentation, and default content.
- Build all user-facing strings so they can be localized later; do not concatenate sentence fragments or embed grammar-sensitive text in code.
- Region, language, date format, time format (12/24-hour), timezone, temperature unit (Fahrenheit/Celsius), and other regional units must be configurable.
- Do not hard-code temperature, time, date, timezone, or measurement formatting. Use locale-aware formatting utilities and user/device settings, with US English, Fahrenheit, and 12-hour time as defaults.

## Engineering Expectations

- Prefer TypeScript and strict types. Keep state and side effects explicit.
- Add focused unit tests for business logic, formatting, adapters, and components with important behavior.
- Keep dependencies small and well supported for Raspberry Pi Chromium.
- Do not introduce cloud dependencies or paid AI/voice services unless they are explicitly optional and have a local/low-cost fallback strategy.
- Preserve the local-first, modular design when adding features. Avoid broad refactors that are unrelated to the active module.

## In-App Help

- Update `src/help/guide.ts` when a user-facing feature ships or changes. Keep each entry to a short title and one brief description of what is available. Name the control people need and label sample data where applicable.
- Keep developer setup in the README and planned features in the PRD. The in-app guide documents what a household can use today.
