interface GuideTopic {
  id: string;
  title: string;
  summary: string;
}

export const guideTopics: readonly GuideTopic[] = [
  {
    id: 'wall-dock',
    title: 'Switch apps',
    summary: 'Tap Dashboard, Letter Board, or Weather in the dock, or swipe sideways on the wall. Swipe down on the dock to hide it. Swipe up from the bottom edge or tap the lip to reopen it.',
  },
  {
    id: 'letter-board',
    title: 'Letter Board',
    summary: 'Open Letter Board to write a message. Use the keyboard or letter tray, then tap Done and Apply.',
  },
  {
    id: 'today-settings',
    title: 'Today settings',
    summary: 'Open Settings → Modules → Today to choose calendars, colors, and the event limit. Tap Done and Apply.',
  },
  {
    id: 'today-look-ahead',
    title: 'Look ahead',
    summary: 'Today counts events over the next 7 days. At 6 PM it shows tomorrow’s schedule and any events still ahead tonight.',
  },
  {
    id: 'next-up',
    title: 'Next up',
    summary: 'Birthday and holiday titles count down automatically. For other events, put [Countdown] at either end of the title or use a dedicated countdown calendar.',
  },
  {
    id: 'today-travel',
    title: 'Travel estimates',
    summary: 'With Google Maps configured, Today shows when to leave. Use Show travel estimates in Today settings to turn it on or off, then tap Done and Apply.',
  },
  {
    id: 'activity',
    title: 'Events and general log',
    summary: 'Open Settings to review module activity, dismiss events, or clear the event list.',
  },
  {
    id: 'appearance',
    title: 'Appearance',
    summary: 'Open Settings to choose Light, Dark, or System for this device.',
  },
  {
    id: 'weather-app',
    title: 'Weather',
    summary: 'Drag up to peek at tomorrow or down for today. On a wide card, drag left for tomorrow or right for today. Tap to open Weather.',
  },
  {
    id: 'sonos',
    title: 'Sonos',
    summary: 'When Sonos is configured, open it from the wall dock to see artwork and control playback. Use Arrange → Add modules → Sonos for a Now Playing card that hides after three minutes stopped.',
  },
  {
    id: 'clock',
    title: 'Clock',
    summary: 'See the live time and date at a glance. Resize or move the Clock like any card.',
  },
  {
    id: 'arrange',
    title: 'Arrange and resize',
    summary: 'Drag cards to reorder. Tap Narrow, Wide, or Tall. Tall spans two rows.',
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
    summary: 'Weather and Home controls use sample data. Today shows samples until iCloud is configured.',
  },
];
