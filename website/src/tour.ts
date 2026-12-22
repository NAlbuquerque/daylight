import { LayoutGrid, CalendarDays, CloudSun, Disc3, MessageSquareText, House } from '@lucide/astro';
import dashboard from './images/Dashboard.png';
import calendar from './images/Calendar.png';
import weather from './images/Weather.png';
import sonos from './images/Sonos.png';
import letter from './images/Letter.png';
import apps from './images/Apps.png';

export const tour = [
  {
    name: 'Dashboard',
    icon: LayoutGrid,
    image: dashboard,
    id: 'arrange',
    alt: 'Wall dashboard with a forecast, record player, meals, events, thermostat and birthday countdown',
    text: 'Put school pickup, dinner plans and the next birthday on one screen. Press and hold a card to move it, resize it or make room for another.',
  },
  {
    name: 'Family calendar',
    icon: CalendarDays,
    image: calendar,
    id: 'calendar-app',
    alt: 'Three-day calendar with school, softball practice and dinner',
    text: 'See shared calendars together. Check for clashes across three, five or seven days, or zoom out to the whole month.',
  },
  {
    name: 'Weather',
    icon: CloudSun,
    image: weather,
    id: 'weather-app',
    alt: 'Hourly temperatures and a seven-day forecast',
    text: 'Check the temperature before the school run, then look ahead to the weekend with hourly conditions and a seven-day forecast.',
  },
  {
    name: 'Music',
    icon: Disc3,
    image: sonos,
    id: 'sonos',
    alt: 'Sonos turntable with a playback queue and favorites',
    text: 'Start a Sonos favorite in the kitchen, adjust the volume and see what’s playing next while the record spins.',
  },
  {
    name: 'Letter Board',
    icon: MessageSquareText,
    image: letter,
    id: 'letter-board',
    alt: 'A message spelled out in white letters on black felt',
    text: 'Leave a note for the morning crew. Choose the lettering, felt and frame, then save favorite messages to bring back later.',
  },
  {
    name: 'Home controls & apps',
    icon: House,
    image: apps,
    id: 'indoor-home',
    alt: 'App picker with Home, Photos, Whiteboard and games',
    text: 'Open Home to check the thermostat and control lights through Home Assistant. The same tray opens photos, a whiteboard and two-player games.',
  },
];
