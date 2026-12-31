import dashboard from '../../website/src/images/Dashboard.webp';
import calendar from '../../website/src/images/Calendar.webp';
import alerts from '../../website/src/images/Alerts.webp';
import weather from '../../website/src/images/Weather.webp';
import sonos from '../../website/src/images/Sonos.webp';
import home from '../../website/src/images/Home.webp';
import letter from '../../website/src/images/Letter.webp';
import boxing from '../../website/src/images/Boxing.webp';
import plinko from '../../website/src/images/Plinko.webp';
import shuffleboard from '../../website/src/images/Shuffleboard.webp';

export const introduction = 'From the morning school run to a round of Plinko after dinner, Daylight brings the family together around one touchscreen.';

export const previews = {
  dashboard: {
    name: 'Dashboard',
    icon: 'LayoutGrid',
    image: dashboard,
    id: 'arrange',
    alt: 'Dashboard with music, meals, family events, climate, a birthday countdown and Word of the Day',
    text: 'Put dinner plans beside the family calendar and count down to a birthday. Tap the dashboard pet’s speech bubble for a briefing on the day ahead.',
  },
  calendar: {
    name: 'Family calendar',
    icon: 'CalendarDays',
    image: calendar,
    id: 'calendar-app',
    alt: 'May calendar with a seasonal banner and color-coded school, practice and dinner events',
    text: 'Scan the month, then tap a day to see the hours. Family profiles show who’s going, and a forecast above each day helps you plan around the weather.',
  },
  alerts: {
    name: 'Reminders & travel',
    icon: 'BellRing',
    image: alerts,
    id: 'wall-notifications',
    alt: 'A departure alert for softball practice above a recycling reminder',
    text: 'Get a heads-up when it’s time to leave for practice. Keep a recycling reminder on the wall until someone takes the bins out and dismisses it.',
  },
  sonos: {
    name: 'Music',
    icon: 'Disc3',
    image: sonos,
    id: 'sonos',
    alt: 'Sonos vinyl player with a queue, liner notes and favorites',
    text: 'Pick a Sonos favorite, then drag the needle to your favorite part of the song. Lift the arm onto its rest to pause, or open the liner notes while you listen.',
  },
  weather: {
    name: 'Weather',
    icon: 'CloudSun',
    image: weather,
    id: 'weather-app',
    alt: 'Hourly rain chart with precipitation, UV, sunrise and sunset details',
    text: 'Will it rain at pickup? Drag across the hourly chart to check. Play the past hour of radar or look ahead at the next 12 hours of precipitation.',
  },
  home: {
    name: 'Home controls',
    icon: 'House',
    image: home,
    id: 'indoor-home',
    alt: 'Thermostat history and light switches grouped by room',
    text: 'See when the heat kicked in and turn off the kitchen lights from the hallway. Browse Home Assistant devices by room or type.',
  },
  letter: {
    name: 'Letter Board',
    icon: 'MessageSquareText',
    image: letter,
    id: 'letter-board',
    alt: 'A framed felt board spelling out Make today weird!',
    text: 'Leave a message for the early risers. Mix lettering, felt and frames, then save a favorite to bring back on special days.',
  },
  boxing: {
    name: 'Boxing',
    icon: 'Zap',
    image: boxing,
    id: 'boxing',
    alt: 'Blue gloves facing Pulse in a neon boxing ring',
    text: 'Take on Pulse in the ring. Swipe to throw a punch, use two fingers for an uppercut, then duck before Pulse swings back.',
  },
  plinko: {
    name: 'Plinko',
    icon: 'Gamepad2',
    image: plinko,
    id: 'plinko',
    alt: 'Plinko board with glowing party slots and a blue puck ready to drop',
    text: 'Gather up to four players. Aim along the rail and let the puck bounce through the pins. Play for points or try Party mode for surprise prompts.',
  },
  shuffleboard: {
    name: 'Shuffleboard',
    icon: 'Target',
    image: shuffleboard,
    id: 'shuffleboard',
    alt: 'Shuffleboard scoring zones with the first puck ready to launch',
    text: 'Pull back to aim and release to slide. Land in a scoring zone or knock a rival’s puck off the edge before the round ends.',
  },
} as const;

export const tourGroups = [
  { title: 'Plan the day', features: [previews.calendar, previews.alerts, previews.dashboard] },
  { title: 'Around the house', features: [previews.sonos, previews.weather, previews.home, previews.letter] },
  { title: 'Game night', features: [previews.boxing, previews.plinko, previews.shuffleboard] },
];

export const tour = Object.values(previews);

export const hardware = [
  [
    'Cpu',
    'Raspberry Pi 5',
    'The Pi runs Daylight and stores your layout and settings at home. Add a compatible power supply.',
  ],
  [
    'Monitor',
    'Portrait touchscreen',
    'Connect HDMI for video and USB for touch. Daylight is designed around a 24.5-inch, 1440 × 2560 display.',
  ],
  [
    'HardDrive',
    'microSD card',
    'Install Raspberry Pi OS (64-bit) with Desktop. Have a keyboard handy for first boot.',
  ],
  [
    'Smartphone',
    'Phone on home Wi-Fi',
    'For remote management, scan the wall’s QR code with a phone on the same network. Enter your edit PIN to open the console.',
  ],
] as const;
