import { CalendarDays, CloudSun, House, Images, LayoutDashboard, Music2, PenLine, Type } from 'lucide-react';
import { useState } from 'react';
import { daylightGames } from './daylightGames';
import { useAppTrayOrder } from './useAppTrayOrder';

export const apps = [
  { id: 'dashboard', label: 'Dashboard', Icon: LayoutDashboard },
  { id: 'letter-board', label: 'Letter Board', Icon: Type },
  { id: 'weather', label: 'Weather', Icon: CloudSun },
  { id: 'calendar', label: 'Calendar', Icon: CalendarDays },
  { id: 'sonos', label: 'Sonos', Icon: Music2 },
  { id: 'home', label: 'Home', Icon: House },
  { id: 'photos', label: 'Photos', Icon: Images },
  ...daylightGames,
  { id: 'whiteboard', label: 'Whiteboard', Icon: PenLine },
] as const;
export type WallApp = (typeof apps)[number]['id'];
const defaultOrder = apps.map(({ id }) => id);
export const isGame = (id: WallApp) => daylightGames.some(game => game.id === id);

const edgeKey = 'daylight.app-tray-edge';
const pinsKey = 'daylight.app-tray-pins';

function loadPins(persist: boolean): WallApp[] {
  if (persist) {
    try {
      const saved: unknown = JSON.parse(localStorage.getItem(pinsKey) ?? 'null');
      if (Array.isArray(saved) && saved.every((id) => defaultOrder.includes(id))) {
        return defaultOrder.filter((id) => !isGame(id) && (id === 'dashboard' || saved.includes(id)));
      }
    } catch { /* Storage is optional. */ }
  }
  return defaultOrder.filter((id) => !isGame(id) && id !== 'home' && id !== 'photos' && id !== 'whiteboard');
}

export function useAppTray(persist = true) {
  const tray = useAppTrayOrder(defaultOrder, persist);
  const [edge, setEdge] = useState<'top' | 'bottom'>(() => {
    try { return persist && localStorage.getItem(edgeKey) === 'bottom' ? 'bottom' : 'top'; }
    catch { return 'top'; }
  });
  const [pins, setPins] = useState(() => loadPins(persist));

  function saveEdge(next: 'top' | 'bottom') {
    setEdge(next);
    if (persist) {
      try { localStorage.setItem(edgeKey, next); } catch { /* Storage is optional. */ }
    }
  }

  function savePins(next: WallApp[]) {
    setPins(next);
    if (persist) {
      try { localStorage.setItem(pinsKey, JSON.stringify(next)); } catch { /* Storage is optional. */ }
    }
  }

  function togglePin(id: WallApp) {
    if (id === 'dashboard') return;
    savePins(pins.includes(id) ? pins.filter(pin => pin !== id) : [...pins, id]);
  }

  function reset() {
    saveEdge('top');
    savePins(loadPins(false));
    tray.setOrder(defaultOrder);
  }

  return { ...tray, edge, saveEdge, pins, togglePin, reset };
}

export type AppTray = ReturnType<typeof useAppTray>;
