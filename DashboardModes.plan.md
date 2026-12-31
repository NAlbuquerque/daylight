# Dashboard modes implementation plan

Proposed for a future release. The goal is to let a household try different routines on the wall and always recover its familiar dashboard.

## 1. Protect the existing layout

- In `src/domain/dashboard.ts`, migrate version 3 to a versioned configuration that defaults to Fixed. Keep the existing `modules` list as the authoritative Fixed layout. Preserve existing migrations and all saved settings.
- Give Scheduled and Adaptive independent copies of module order, visibility and size on first setup. Never recopy on mode switches. Keep module content, integrations, regional preferences, appearance and App Tray shared. Explain this distinction in Settings.
- Validate each layout against the module catalog. Handle new modules consistently across saved layouts. Bound the number of presets and rules. Recover to Fixed if optional mode data is unusable, preserving the original data for repair.
- Keep one revisioned SQLite configuration through `server/layout.ts`. Only Apply writes changes. Automatic switches, preview and relevance calculations must never update the saved revision.

## 2. Ship Fixed and Scheduled together

Add **Settings → Dashboard → Layout mode** on the wall. Show the active layout and next scheduled change. Keep the phone console focused on administration.

1. Choose Scheduled to create a baseline copy of Fixed. Duplicate, rename, edit and delete named layouts with the existing editor. Show the name being edited even when that layout is inactive.
2. Assign weekdays and a start and end time to each rule. Use the wall time zone. Include the start and exclude the end. Attribute overnight rules to the starting day. Reject overlaps, equal endpoints and deletion of a referenced layout until reassigned. Use the Scheduled baseline for gaps.
3. Resolve the visible layout in a pure function using configuration and wall time. Recalculate at the next boundary, time-zone change, wake and page activation. Test skipped and repeated daylight-saving hours. Defer changes during interaction, dialogs and editing, then resolve the current time once.
4. In `src/App.tsx`, use the same resolved module list for rendering and dashboard data needs. Keep other consumers and wall-wide doorbell behavior intact. Use `useWallPageActive` for slide-local work and stop unnecessary reads. Never save the resolved list over Fixed.
5. Use the existing PIN, Apply, Cancel and revision-conflict flow. On conflict, preserve the draft for review and avoid overwriting another device's changes.

## 3. Include preview in the first release

- Pick a weekday and time or use Now. Show the resulting layout on the actual wall with a visible **Preview** label and **Return to saved dashboard**. Let users return to editing without losing their draft.
- Keep preview local and temporary. Disable device commands during preview. Exit on inactivity or reload. Return to the latest saved mode at the current time. Cancel discards the draft.
- Check portrait touch targets, keyboard focus, reduced motion, all four module sizes and both themes. Update `src/help/guide.ts` when the feature ships.

**Release gate** — Start with a customized version 3 dashboard. Preview a morning layout, cancel, then save a schedule, cross a boundary, reboot and switch back to Fixed. Verify exact module order, sizes and visibility, unchanged shared settings and no unexpected writes. Run migration, resolver, conflict and UI tests, then `npm run check` and `npm run check:release`.

## 4. Trial Adaptive after using Scheduled

Use the household's experience with Scheduled to identify which tiles actually compete for space. Start with one optional, fixed-size slot and a short list of eligible modules. Keep everything else stationary. Give Adaptive its own baseline, routines and priorities.

- Let the household choose candidates and a fallback. Only offer modules that fit. Never surface hidden or unauthorized content.
- Rank candidates by user priority, routine and fresh signals already available locally. For example, prefer Meals near dinner and Sonos during playback. Ignore stale signals. Avoid polling hidden providers to score candidates.
- Keep the current winner on ties. Start with changes only at routine boundaries or wake. Show why a tile won in preview. Keep urgent alerts independent.
- Compare a typical weekday and weekend against Scheduled. Check whether the right information is visible without extra taps, whether swaps surprise anyone, and whether Pi CPU, memory or provider reads increase. Expand to additional slots only if the trial is useful.

**Decisions for the trial** — Choose routines, eligible modules and scoring weights after observing real usage. Keep Adaptive out of the mode picker until it works end to end.
