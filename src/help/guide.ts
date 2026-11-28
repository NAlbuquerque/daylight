interface GuideTopic {
  id: string;
  title: string;
  summary: string;
}

export const guideTopics: readonly GuideTopic[] = [
  {
    id: 'appearance',
    title: 'Appearance',
    summary: 'Choose Light, Dark, or System for this device.',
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
    summary: 'Weather, Today, Home controls, and Countdown use sample data.',
  },
];
