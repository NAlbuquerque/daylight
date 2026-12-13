# Daylight — Product Requirements Document

## 1. Product Vision

Daylight is a subscription-free, hardware-independent family hub for a wall-mounted touchscreen. It combines calendar coordination, useful home information, smart-home controls, shared family moments, and playful interaction in a whimsical, approachable interface.

The product should offer the convenience of products such as Skylight and Cozyla without requiring their subscription or dedicated hardware. It should feel calm and Apple-like: information appears when needed, the UI remains uncluttered, and the display is useful both at a glance and through touch.

## 2. Product Principles

- **Family-first:** Make everyday coordination and home information easy for all family members.
- **Integrate rather than duplicate:** Use existing family systems—such as calendars, Home Assistant, Apple Photos, Sonos, and Apple Reminders—where practical.
- **Modular by default:** Every feature is independently enabled, configured, ordered, and developed as a module.
- **Consistent by design:** Modules share a common control library, interaction patterns, and theme tokens so the hub feels like one product rather than a collection of apps.
- **Private by default:** Respect visibility levels and make it easy to protect personal information when guests are present.
- **Delightful, not distracting:** Whimsy, themes, a digital assistant, and a pet should enrich the experience without obscuring essential information.
- **Local-friendly and low-cost:** Prefer on-device data and free services; paid AI and voice services must be optional or replaceable by local hosting.

## 3. Users, Modes, and Access

### User roles

| Role | Intended access |
| --- | --- |
| Administrator | Full configuration, diagnostics, logs, updates, and security settings. |
| Family member | Reorder/manage permitted modules and make normal household changes. |
| Child | Access only age-appropriate, permitted features. |
| Guest | A restricted, presentation-safe experience with sensitive information hidden. |

### Access modes

- Protect administrative and family changes with separate PINs; provide a child PIN with limited permissions.
- Support a lock-down/Guest Mode for visitors.
- Each module and item declares a visibility level: **non-sensitive**, **sensitive**, or **confidential**. Guest/locked-down modes suppress information at the appropriate level (for example, medical appointments).

## 4. Priorities and Delivery Plan

Priority describes delivery order, not value. Modules remain independently optional.

| Priority | Meaning |
| --- | --- |
| **P0 — Foundation** | Required for a useful, safe, maintainable installed display. |
| **P1 — Core hub** | The primary family-hub experience. |
| **P2 — Expanded home experience** | High-value enhancements after the core experience is stable. |
| **P3 — Play and experimentation** | Delightful or technically exploratory modules. |

## 5. Functional Requirements

### 5.1 P0 — Foundation experience

#### Dashboard and navigation

- Provide a configurable dashboard where modules can be rearranged and sized to occupy different areas of the screen.
- Provide a configurable App Tray for switching modules/apps. Family-authorized users can reorder and manage the App Tray.
- Arrange and configure the dashboard on the wall. Require the edit PIN to open the phone console for service status, regional settings, restart, software updates, integration setup, and diagnostics.
- Allow an administrator to confirm a Raspberry Pi shutdown from wall settings or the phone console.
- Support an on-screen keyboard where needed; the system keyboard is acceptable.

#### Time, weather, and display state

- Show a digital clock.
- Show today’s weather, the rest-of-week forecast, and notable weather advisories.
- Integrate display brightness control and system sound level (including system click sounds).
- Support light mode, dark mode, and selectable color themes.

#### Screensaver and ambient display

- Configure whether a screensaver is enabled, its timeout, wake triggers (such as touch or motion), and when the display should sleep.
- Provide ambient choices: custom/shared photos, school certificates and homework, special-occasion celebrations, event countdowns, a word of the day, jokes, game high scores, a simple black screen, or display-off mode.
- Integrate photo sources from Apple Photos, Google Photos, and/or a custom storage solution (final source(s) TBD).
- Integrate screensaver celebrations and countdowns with calendar events and countdown clocks.

#### Calendar hub

- Provide two-way calendar synchronization with Google Calendar, Apple Calendar, and iCal-compatible calendars.
- Support calendar colors, custom calendar names, and calendar categories/types including special occasions, birthdays, and holidays.
- Provide day view, upcoming events, birthdays, school A/B days through a custom calendar, and links to countdown clocks.
- Support sports-team schedules, how to watch/stream (provider), live score, and last-game score.
- Support RSS calendars.

#### Privacy and reliability

- Enforce the roles, PIN protections, visibility levels, and Guest Mode described in Section 3.
- Automatically launch when the host computer boots.
- Restart after a crash, while stopping automatic restart after repeated crashes so the failure can be diagnosed.
- Provide on-device administration and logs, plus optional remote diagnostics/log upload to a central location.

### 5.2 P1 — Core family coordination and home controls

#### Daily and weekly planning

- Provide a week/day plan and summary. Example: “Tomorrow is an A day, the weather will be cold so dress warm, softball practice is at 6 PM, and there are four other appointments this week.”
- The summary may use an AI assistant, but must remain useful without AI where possible.
- Provide countdown clocks for birthdays, Christmas, and other special events, with celebratory themes such as balloons and confetti.

#### Meals and shared lists

- Show a rolling seven-day Meals module with today highlighted first. Advance at midnight in the wall’s time zone. Keep every date visible in the list, including days with no planned meals.
- Default to Wide, with one row per date and Breakfast, Lunch, and Dinner columns. Leave unplanned cells blank. In Narrow and Tall, stack planned meals under each date in meal order, omitting unused meal labels. Use the Narrow layout for legacy Small cards.
- Allow vertical scrolling when the week exceeds the module height. Start at today and return to the top at the local midnight rollover.
- Let the household plan in Mela on iOS. Read both recipe titles and free-form notes from a dedicated shared iCloud calendar selected for Meals, independently of Calendar visibility and Countdown. Use local event start times to assign meal slots and keep multiple dishes in the same slot together.
- Support shared shopping and household lists. Apple Reminders should be evaluated as the source of truth for the family’s existing shopping lists, with a two-way display/edit/complete experience rather than a separate competing list database.

#### Smart-home control and status

- Provide Home Assistant integration as the primary smart-home bridge. The Home wall app groups selected thermostats, sensors, and lights by room or device type. The dashboard tile shows a chosen climate reading and controls a selected light or group of lights.
- Provide lighting status, on/off control, and favorite-light quick controls for Govee, Matter, Philips Hue, HomeKit, and Home Assistant-connected devices.
- Show pool status and temperature.
- When the doorbell rings, automatically show the front-door camera through Home Assistant, including supported Google/Nest and HomeKit camera access.
- Provide a display and/or casting/playback path for video from YouTube and Apple TV; exact interaction model is TBD.

#### Media control

- Provide Sonos controls with album art, play/pause, and skip.

#### Assistant and voice control

- Provide voice control for simple tasks, with an expandable AI-assisted capability over time.
- Provide an optional digital assistant with a custom voice and whimsical personality. It should understand family names and relationships, likes/dislikes, limited useful memory of prior interactions, birthdays, and anniversaries/special events.
- ElevenLabs may be used for voice where its free tier is suitable; paid AI/voice services must be opt-in, with local alternatives considered where feasible.

### 5.3 P2 — Personalization, communication, and richer information

#### Letter board and notes

- Provide an isometric letter-board module that can be set as an always-on surface or default screensaver.
- Allow users to drag letters onto the board, save boards for later recall, and enable a selected board as the screensaver.
- Provide sticky notes that overlay all modules except screensavers. Notes are dismissible/hidden, default yellow, may use other colors, and have slight rotations to make them fun to move and place.

#### Themes and occasions

- Support optional themed UI and occasion-based styling, including Christmas, Easter, and Halloween.
- Themes may add restrained decorations such as ornaments/lights at Christmas or spiderwebs, bats, and ghosts at Halloween.
- Apply themes consistently to compatible modules, celebrations, the assistant, and the pet.

#### Digital pet

- Provide an optional named digital pet with a custom color, age, birthday, and basic needs/behaviors: food, rest, funny actions, poops, farts, walking, running, fetch, and play.
- The pet follows seasonal and occasion themes with dress-up/costumes, for example a Santa beard, elf-on-the-shelf look, Easter bunny, leprechaun, or a rubber-duck floaty.

#### Sports and activity enrichment

- Extend sports information beyond schedules when supporting data is available: practice/game reminders, travel-time prompts, game-day equipment checklists, standings, tournament brackets, venue weather, schedule changes/cancellations, driving directions, and player/season statistics.

### 5.4 P3 — Games and playful modules

- Offer simple, touch-friendly games/modules such as Pac-Man, Whack-a-Mole, Mr. Potato Head builder, Snowman builder, a whiteboard/drawing app, and a Punch-Out-style game.
- If games are enabled, allow their high scores to appear in the screensaver/ambient display.

## 6. Platform and Non-Functional Requirements

### 6.1 Module platform

See the [module and wall app specification](MODULES.md) for the proposed technical contract for built-in features.

- Every module is enableable/disableable and has its own web-based configuration.
- Provide a shared UI component library and design tokens for common controls (for example, buttons, navigation, cards, dialogs, toggles, lists, settings fields, and media controls). Modules must reuse these controls where suitable instead of creating inconsistent alternatives.
- Every presentational module must support known display sizes/aspect ratios, both full-screen and dashboard-widget layouts, light/dark modes, optional themes, and the three visibility levels. Themes must be implemented through the shared design tokens so modules stay visually coherent.
- Support a developer module model so third parties can add modules by pointing to a specific GitHub repository. Define the security/review model before enabling untrusted code.

### 6.2 UX and display requirements

- Optimize for a portrait, wall-mounted 24.5-inch touchscreen with a 21.32 × 11.91 inch active display area.
- Design primarily for direct touch: controls must have comfortably large touch targets, clear state feedback, simple gestures, and sufficient spacing to prevent accidental taps. Multi-touch is optional and depends on selected hardware.
- The UI must remain usable in bright indoor sunlight and in a dark room.
- Default to a clean, Apple-inspired design language: simple, progressive/revealing information, touch-first interaction, restrained motion, and no clutter. The visual system must remain themeable while preserving legibility and shared interaction patterns.
- Use motion detection to turn off or sleep the display when nobody is nearby, both for burn-in prevention and energy use.

### 6.3 Architecture, operations, and quality

- Prefer a web-based runtime, while retaining the option to use native platform software where it is a better fit (TBD).
- Provide a Mac-based emulation environment and test harness for fast development.
- Version-control all code and require unit tests.
- Support update installation from defined GitHub releases/branches/tags, manually or automatically, with remote/UI-triggered updates.
- Store data on local/on-device systems where feasible (storage approach TBD).

### 6.4 Security and data protection

- Encrypt all data at rest.
- Use industry-standard practices for account and administrator authentication.
- Require PIN-based unlocking before personal information is shown or changed, in addition to the role/access model.

## 7. Hardware and Environment

### Target hardware

- UPerfect 24.5-inch 2K touchscreen display.
- Raspberry Pi 5 with 256 GB SD-card storage; Mac mini M1 as a backup host.
- XMSJSIY mini computer speaker with 3.5 mm TRS input.
- Motion sensor (TBD; select a compatible recommendation).
- Light sensor (TBD).

### Available systems and services

- Wi-Fi/LAN, Home Assistant server, Mac Studio capable of running server software, Synology NAT, and a Matter-connected home.
- Philips Hue, Google Home, Sonos, Apple TV, Nest Cameras, Apple Music, Netflix, YouTube, and Apple/Google calendar and photo ecosystems.
- Vercel, Supabase, Google Gemini API, GitHub repository, and optional Ollama models on the Mac Studio.

## 8. Technology Preferences and Constraints

- Prefer TypeScript when practical; otherwise choose the most suitable performant stack for the target.
- Prefer free third-party platforms already available in the environment when they meet requirements.
- Keep paid LLM and AI-voice services opt-in; allow locally hosted alternatives where practical.
- Avoid a required subscription and avoid dependence on proprietary display hardware.

## 9. Open Decisions

1. **Product name:** Select a final name.
2. **Runtime:** Confirm web-based runtime versus native/hybrid components, particularly for hardware and Apple-service integrations.
3. **Photo storage:** Choose Apple Photos, Google Photos, custom storage, or a supported combination.
4. **Apple Reminders bridge:** Confirm whether a Mac Studio-based EventKit bridge will provide two-way access to the existing shopping lists.
5. **Video behavior:** Define whether YouTube/Apple TV means in-app playback, device casting, remote control, or a combination.
6. **Hardware sensors:** Select compatible motion and ambient-light sensors.
7. **Local data architecture:** Define which data stays on-device, what may be hosted remotely, backup/restore expectations, and sync/offline behavior.
8. **Module safety:** Define package review, permissions, updates, and isolation for GitHub-sourced third-party modules.
9. **AI boundaries:** Define the assistant’s memory, consent, family-member permissions, model/provider choice, and local-versus-cloud fallback.

## 10. Future Considerations (Not Yet Committed)

The following ideas are valuable candidates from earlier product exploration but are not treated as committed requirements until prioritized: chores/responsibilities, general family to-do lists, school/activity organization, proactive morning/evening briefings, conflict and preparation reminders, energy/home-maintenance monitoring, home presence and messages, package/traffic/air-quality integrations, memory timelines and vacation planning, notification center/rules, backup/restore, offline and remote access, multi-display support, module health, accessibility settings, usage analytics, and Home Assistant automation rules.
