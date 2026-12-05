# Daylight Design Guide

Daylight is a shared family display for a 24.5-inch portrait touchscreen and a phone console for system administration. Design the wall view to be read at a glance and operated with a finger. Give each screen a clear title, one main surface, and only the controls needed for the task at hand.

## Typography

Use the shared Inter-first system font stack. Pick a text role in `src/ui/theme.css` before styling a screen. The ranges below are CSS pixels at Standard size. Large multiplies them by 1.15 and Extra Large by 1.30.

| Role | Token | Standard range | Use |
| --- | --- | --- | --- |
| App title | `--type-app-title` | 30–48 | One `h1` per app |
| Section title | `--type-section-title` | 20–26 | Speakers, Favorites, forecast panels |
| Module title | `--type-module-title` | 16–22 | Dashboard cards |
| Body | `--type-body` | 16–21 | Descriptions and status text |
| List | `--type-list` | 15–18 | Event titles, room names, track rows |
| Control | `--type-control` | 15–18 | Buttons, fields, and actionable labels |
| Supporting | `--type-supporting` | 13–16 | Event times, sources, secondary details |
| Compact | `--type-compact` | 12–14 | Chart axes, narrow calendar lanes, dense tray labels |

Use weight 650 for headings and semibold for names users scan. Use `--text-muted` for supporting text and tabular numerals for aligned times, dates, and live readings. Roomy layouts should reflow or show more content. For fixed-height modules, preserve the primary reading and fit fewer secondary rows when text grows. Keep viewport or container sizing for display values such as clock digits and temperature dials. Letter Board lettering follows its own appearance settings. Keep regional formatting for dates, times, and temperatures. [Shared theme](src/ui/theme.css) · [Regional formatting](src/lib/format.ts)

## Layout and navigation

- Let full-screen wall apps use the available canvas. Reserve inset space for headings and controls. Align content to the same edges throughout a screen.
- Use an 8 px rhythm for related controls, 16 px between sections, and 24 px for larger breaks. Scale gutters with the screen and make room for the App Tray and safe areas.
- Use the app name as the screen title. Keep product branding in the shared shell where it appears. Make the App Tray handle and other persistent chrome visually quieter than the current content.
- Keep dashboard modules readable in all four sizes. At narrow widths, reflow into a useful layout. Calendar’s timeline becomes a day-by-day agenda when there is too little space for readable columns.

## Color, surfaces, and controls

- Use `--canvas` or `--wall` for the background, `--surface` for content panels, `--line-subtle` for separators, and `--text` and `--text-muted` for content. Resolve light and dark through the shared theme.
- Reserve `--accent-fill` for the main action or selected view. Use the calendar’s saved color for its events and the dot beside its name in the filter checklist. Pair color with a title, label, or other visible state.
- Use shared `Button`, `Select`, `Panel`, and `DialogPanel` components. Use quiet buttons for navigation and secondary actions. Give icon-only controls an accessible name, a visible focus indicator, and a touch area of at least 44 × 44 CSS px. Shared controls use a 48 px minimum height on the portrait wall and 44 px on narrow screens. The calendar timeline uses a 44 px event minimum in its layout calculations. On narrow screens, dense calendar grids and the Letter Board keyboard can use narrower columns while retaining 44 px target height. Give neighboring targets room and wrap groups of controls when space runs out. [Shared controls](src/ui/Controls.tsx) · [Shared surfaces](src/ui/Panel.tsx)
- Use pill buttons for actions with visible labels and `shape="circle"` for standalone icon buttons. Match grouped controls to the pill radius. Use rounded rectangles for apps in the App Tray. Let calendar events, album covers, and tappable dashboard cards follow the shape of their content.
- Use motion for a change the user should follow, such as the Sonos record moving onto the platter. Honor the device’s reduced-motion setting and provide a clear end state.

## Before shipping a screen

- Read it on the portrait wall and at a narrow phone width. For modules, check all four sizes in Module Lab.
- Check light and dark, Standard and Extra Large text, keyboard focus, touch targets, and reduced motion. Test long titles and busy or overlapping content as well as empty, loading, and unavailable states.
- Exercise the main flow with representative data. Check that controls keep their place and focus when content refreshes. Update the in-app guide when the interaction changes.
