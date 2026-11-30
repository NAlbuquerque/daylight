interface GuideTopic {
  id: string;
  title: string;
  summary: string;
}

export const guideTopics: readonly GuideTopic[] = [
  {
    id: 'wall-dock',
    title: 'Switch apps',
    summary: 'Tap an app in the App Tray or swipe sideways on the App Canvas. Tap or swipe the App Canvas to hide the tray. Swipe up from the bottom edge or tap the pull tab to reopen it.',
  },
  {
    id: 'app-tray-order',
    title: 'Reorder the App Tray',
    summary: 'Press and hold an app icon, then drag it left or right. With a keyboard, focus an icon and use Alt and the arrow keys.',
  },
  {
    id: 'letter-board',
    title: 'Letter Board',
    summary: 'Open Letter Board to write a message. Use the keyboard or letter tray, then tap Done and Apply.',
  },
  {
    id: 'calendar-app',
    title: 'Browse the calendar',
    summary: 'Open Calendar for the next seven days. Tap a calendar name to filter or open Month to jump to a date. Tap Today to jump back.',
  },
  {
    id: 'today-settings',
    title: 'Calendar settings',
    summary: 'Open Settings and tap Calendar under Modules to choose calendars, colors, and the event limit. Tap the X to close settings, then tap Apply.',
  },
  {
    id: 'today-look-ahead',
    title: 'Look ahead',
    summary: 'The Calendar tile counts events over the next 7 days. At 6 PM it shows tomorrow’s schedule and any events still ahead tonight.',
  },
  {
    id: 'next-up',
    title: 'Next up',
    summary: 'The nearest event gets the large countdown. Tap the tile to see dates. Drag a counter up or down to flip through numbers. It flips back to the real count after you let go. Tap the pet to make it jump. It gets sleepy at 9 PM and falls asleep at 10 PM. Birthday and holiday titles count down automatically. For other events, put [Countdown] at either end of the title or use a dedicated countdown calendar.',
  },
  {
    id: 'today-travel',
    title: 'Travel estimates',
    summary: 'With Google Maps configured, the Calendar tile shows when to leave. Use Show travel estimates in Calendar settings to turn it on or off, then tap the X and Apply.',
  },
  {
    id: 'activity',
    title: 'Events and general log',
    summary: 'Open Settings to review module activity, dismiss events, or clear the event list.',
  },
  {
    id: 'appearance',
    title: 'Appearance',
    summary: 'Open Settings to choose Light, Dark, or System and adjust text size for this device.',
  },
  {
    id: 'weather-app',
    title: 'Weather',
    summary: 'Drag up to peek at tomorrow or down for today. On a wide card, drag left for tomorrow or right for today. Tap the tile to open the Weather app.',
  },
  {
    id: 'sonos',
    title: 'Sonos',
    summary: 'When Sonos is configured, open it from the App Tray to see artwork and track progress when available, skip tracks, and adjust group volume. Press and hold a dashboard module to enter Arrange and add Sonos from the Module Tray, then tap the tile to reveal playback and group volume controls. The tile hides after three minutes stopped.',
  },
  {
    id: 'clock',
    title: 'Clock',
    summary: 'See the live time and date at a glance. Resize or move the Clock like any card.',
  },
  {
    id: 'arrange',
    title: 'Arrange and resize',
    summary: 'Press and hold any module to enter Arrange. Drag cards to reorder or drag an icon from the Module Tray to add it. Tap Done if there are no edits, or use Apply or Discard to finish. With a keyboard, focus a module and press F2.',
  },
  {
    id: 'hidden-modules',
    title: 'Hide and restore modules',
    summary: 'Tap the crossed-out eye to hide a card. Restore it from Add modules.',
  },
  {
    id: 'phone-editor',
    title: 'Edit from your phone',
    summary: 'On your home network, reorder, resize, or hide cards. Tap Apply to update the wall.',
  },
  {
    id: 'regional-settings',
    title: 'Regional settings',
    summary: 'Choose °F or °C, 12- or 24-hour time, and your time zone.',
  },
  {
    id: 'demo-modules',
    title: 'Demo modules',
    summary: 'Weather and Home controls use sample data. The Calendar tile shows samples until iCloud is configured.',
  },
];
