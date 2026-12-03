# Daylight Design Guide

Daylight is a shared family display for a 24.5-inch portrait touchscreen and an editor people can use from a phone. Design the wall view to be read at a glance and operated with a finger. Give each screen a clear title, one main surface, and only the controls needed for the task at hand.

## Typography

Use the shared Inter-first system font stack. Give each app one `h1` and use `h2` for sections. Let the shape, placement, and weight of text establish the hierarchy across screens.

| Role | Style | Examples |
| --- | --- | --- |
| App title | `--type-app-title`, weight 650, tight line height | Calendar, Weather |
| Section title | `--type-section-title`, weight 650 | Now Playing, Favorites |
| Main content and controls | Inherited sans text, weight 400–500, with 600–650 for names users scan | Event titles, room names, buttons |
| Supporting text | `--type-supporting` and `--text-muted` | Event times, sources, secondary details |

Keep the device’s text-size preference in effect. Use tabular numerals for aligned times, dates, and changing readouts. Format dates, times, and temperatures with the existing regional preferences. Letter Board artwork and clock faces may keep typography that is part of their design. [Shared theme](src/ui/theme.css) · [Regional formatting](src/lib/format.ts)

## Layout and navigation

- Let full-screen wall apps use the available canvas. Reserve inset space for headings and controls. Align content to the same edges throughout a screen.
- Use an 8 px rhythm for related controls, 16 px between sections, and 24 px for larger breaks. Scale gutters with the screen and make room for the App Tray and safe areas.
- Use the app name as the screen title. Keep product branding in the shared shell where it appears. Make the App Tray handle and other persistent chrome visually quieter than the current content.
- Keep dashboard modules readable in all four sizes. At narrow widths, reflow into a useful layout. Calendar’s timeline becomes a day-by-day agenda when there is too little space for readable columns.

## Color, surfaces, and controls

- Use `--canvas` or `--wall` for the background, `--surface` for content panels, `--line-subtle` for separators, and `--text` and `--text-muted` for content. Resolve light and dark through the shared theme.
- Reserve `--accent-fill` for the main action or selected view. Use the calendar’s saved color for its events and the dot beside its name in the filter checklist. Pair color with a title, label, or other visible state.
- Use shared `Button`, `Select`, `Panel`, and `DialogPanel` components. Use quiet buttons for navigation and secondary actions. Give icon-only controls an accessible name, a visible focus indicator, and a touch area of at least 44 by 44 px where the layout allows. [Shared controls](src/ui/Controls.tsx) · [Shared surfaces](src/ui/Panel.tsx)
- Use pill buttons for actions with visible labels and `shape="circle"` for standalone icon buttons. Match grouped controls to the pill radius. Use rounded rectangles for apps in the App Tray. Let calendar events, album covers, and tappable dashboard cards follow the shape of their content.
- Use motion for a change the user should follow, such as the Sonos record moving onto the platter. Honor the device’s reduced-motion setting and provide a clear end state.

## Before shipping a screen

- Read it on the portrait wall and at a narrow phone width. For modules, check all four sizes in Module Lab.
- Check light and dark, larger text, keyboard focus, touch targets, and reduced motion. Test long titles and busy or overlapping content as well as empty, loading, and unavailable states.
- Exercise the main flow with representative data. Check that controls keep their place and focus when content refreshes. Update the in-app guide when the interaction changes.
