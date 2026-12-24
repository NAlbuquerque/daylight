import coast from '../assets/screen-saver/coast.jpg';
import dunes from '../assets/screen-saver/dunes.jpg';
import forest from '../assets/screen-saver/forest.jpg';
import mountains from '../assets/screen-saver/mountains.jpg';
import { Temporal } from 'temporal-polyfill';
import { sampleMeals } from '../modules/meals/fixtures';
import { defaultConfiguration, isRegionalPreferences, readDashboardConfiguration, type LayoutSnapshot } from '../domain/dashboard';
import { isWallAppearance } from '../domain/wallAppearance';
import type { HomeSnapshot, ThermostatHistory } from '../modules/home/types';
import type { SonosFavorites, SonosState } from '../modules/sonos/types';
import type { TravelEstimate } from '../modules/today/travel';
import { wallCalendar, wallWeather } from './wallFixtures';
import type { WallScenarios } from './wallScenarios';

const hour = 60 * 60_000;
const covers = [coast, dunes, forest, mountains];
const albums = ['Evening Sessions', 'Desert Light', 'Forest Floor', 'Mountain Air'];
const tracks = ['Blue Hour', 'Sunday Soul', 'Golden Hour', 'City Lights'];
const favorites: SonosFavorites = { status: 'ready', items: tracks.map((title, index) => ({ id: String(index), title, playable: true, artwork: covers[index], kind: index % 2 ? 'Album' : 'Playlist' })) };
const noContent = () => new Response(null, { status: 204 });

function waitForPreview(signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', cancel);
      resolve();
    }, 1500);
    function cancel() {
      clearTimeout(timer);
      reject(signal.reason);
    }
    signal.addEventListener('abort', cancel, { once: true });
  });
}

export function createMockWallFetch(scenarios: WallScenarios, origin: string, forward: typeof fetch): typeof fetch {
  const now = Date.now();
  let whiteboard = { revision: 0, board: null };
  const dismissed = new Set<string>();
  let layout: LayoutSnapshot = {
    revision: 1, requiresPin: false,
    configuration: { ...defaultConfiguration, wallAppearance: { theme: 'dark', textSize: 'extra-large' }, moduleSettings: {
      ...defaultConfiguration.moduleSettings,
      sonos: { layout: 'vinyl' },
      agenda: { ...defaultConfiguration.moduleSettings.agenda,
        calendarPreferences: { family: { enabled: true, color: '#c73976', meals: true } } },
    }, modules: [
      { id: 'clock', enabled: false, size: 'medium' },
      { id: 'time-weather', enabled: true, size: 'tall' },
      { id: 'weather', enabled: false, size: 'wide' },
      { id: 'sonos', enabled: scenarios.sonos !== 'off', size: 'tall' },
      { id: 'meals', enabled: true, size: 'tall' },
      { id: 'agenda', enabled: true, size: 'tall' },
      { id: 'home', enabled: true, size: 'medium' },
      { id: 'countdown', enabled: true, size: 'medium' },
      { id: 'photos', enabled: false, size: 'medium' },
      { id: 'word', enabled: false, size: 'medium' },
    ] },
  };
  const home: Extract<HomeSnapshot, { status: 'ready' }> = {
    status: 'ready',
    readings: [
      { id: 'climate.hall', name: 'Hallway thermostat', room: 'Hallway', kind: 'thermostat', value: 20.6, target: 21.1, mode: 'heating' },
      { id: 'sensor.humidity', name: 'Humidity', room: 'Office', kind: 'humidity', value: 46 },
    ],
    lights: [],
  };
  let shuffle = false;
  const sonos: Extract<SonosState, { status: 'ready' }> = {
    status: 'ready', rooms: ['Kitchen'], transport: scenarios.sonos === 'paused' ? 'PAUSED_PLAYBACK' : 'PLAYING',
    title: tracks[0], artist: 'Sample Radio', trackKey: '0', progress: { elapsed: 42, duration: 255 }, volume: 35,
  };

  let nextTrack = now + 12_000;
  function playTrack(index: number) {
    if (!tracks[index]) return;
    Object.assign(sonos, { title: tracks[index], trackKey: String(index), progress: { elapsed: 0, duration: 255 }, transport: 'PLAYING' });
    nextTrack = Date.now() + 12_000;
  }

  return async (input, init) => {
    const url = new URL(input instanceof Request ? input.url : String(input), origin);
    if (url.origin !== origin || !url.pathname.startsWith('/api/')) return forward(input, init);
    const request = new Request(input instanceof Request ? input : url, init);
    request.signal.throwIfAborted();
    if (scenarios.network === 'slow') await waitForPreview(request.signal);
    const query = url.searchParams;
    const timeZone = layout.configuration.regionalPreferences.timeZone;
    const writing = request.method !== 'GET';

    switch (url.pathname) {
      case '/api/whiteboard':
        if (!writing) return Response.json(whiteboard);
        whiteboard = { revision: whiteboard.revision + 1, board: (await request.json()).board };
        return noContent();
      case '/api/layout':
      case '/api/preferences': {
        const preferences = url.pathname === '/api/preferences';
        const snapshot = () => preferences ? {
          revision: layout.revision, preferences: layout.configuration.regionalPreferences, wallAppearance: layout.configuration.wallAppearance,
        } : layout;
        if (request.method === 'PUT') {
          const change = await request.json();
          const configuration = preferences ? readDashboardConfiguration({ ...layout.configuration,
            regionalPreferences: isRegionalPreferences(change.preferences) ? change.preferences : layout.configuration.regionalPreferences,
            wallAppearance: isWallAppearance(change.wallAppearance) ? change.wallAppearance : layout.configuration.wallAppearance,
          }) : readDashboardConfiguration(change.configuration);
          if (change.revision !== layout.revision) {
            return Response.json({ error: 'Another screen saved a newer layout.', latest: snapshot() }, { status: 409 });
          }
          if (!configuration) return Response.json({ error: 'Invalid preview layout.' }, { status: 400 });
          layout = { ...layout, configuration, revision: layout.revision + 1 };
        }
        return Response.json(snapshot());
      }
      case '/api/weather':
        return Response.json(query.has('radar') ? { status: 'offline' } : wallWeather(scenarios.weather, now, timeZone));
      case '/api/calendar-reminders':
        dismissed.add(query.get('id') ?? '');
        return noContent();
      case '/api/calendars': {
        if (query.has('meals')) {
          const events = scenarios.calendar === 'empty' ? [] : sampleMeals(Temporal.Now.plainDateISO(timeZone), timeZone);
          return Response.json({ calendars: [{ id: 'family', label: 'Family', color: '#c73976' }],
            data: scenarios.calendar === 'offline' ? { status: 'offline' } : { status: 'ready', events } });
        }
        const snapshot = wallCalendar(scenarios.calendar, query, now, timeZone);
        snapshot.reminders = snapshot.reminders?.filter(item => !dismissed.has(item.id));
        return Response.json(snapshot);
      }
      case '/api/calendar-travel': {
        const alerts = scenarios.calendar === 'alerts' || scenarios.calendar === 'pending';
        if ((!alerts && scenarios.calendar !== 'travel') || query.get('event') !== 'mock-trip') return noContent();
        return Response.json({ eventId: 'mock-trip', leaveBy: new Date(alerts ? now : now + 21 * 60_000).toISOString(),
          minutes: 26, trafficMinutes: 8 } satisfies TravelEstimate);
      }
      case '/api/home-assistant': {
        if (query.has('camera-config')) return Response.json({ enabled: false, doorbell: false });
        if (scenarios.home === 'offline' || scenarios.home === 'off') return Response.json({ status: scenarios.home === 'off' ? 'unconfigured' : 'offline' }, { status: writing ? 503 : 200 });
        if (query.has('thermostat-history')) {
          return Response.json({ end: now, temperatures: Array.from({ length: 33 }, (_, index) => 20 + 0.6 * Math.sin(index / 4)),
            activity: [{ action: 'heating', start: now - 2.1 * hour, end: now - 1.3 * hour }],
          } satisfies ThermostatHistory);
        }
        if (writing) return new Response(null, { status: 404 });
        return Response.json(home);
      }
      case '/api/sonos': {
        if (query.has('config')) return Response.json({ enabled: scenarios.sonos !== 'off' });
        if (scenarios.sonos === 'offline' || scenarios.sonos === 'off') return Response.json({ status: 'unavailable' }, { status: writing ? 503 : 200 });
        if (query.has('favorites')) return Response.json(favorites);
        if (query.has('queue')) return Response.json({
          status: 'ready', current: Number(sonos.trackKey) + 1, total: tracks.length, shuffle,
          tracks: tracks.map((title, index) => ({ number: index + 1, title, artist: sonos.artist, key: String(index), artwork: covers[index] })),
        });
        if (!writing) {
          if (scenarios.sonos === 'playlist' && sonos.transport === 'PLAYING' && Date.now() >= nextTrack) {
            playTrack((Number(sonos.trackKey) + 1) % tracks.length);
          }
          const index = Number(sonos.trackKey);
          return Response.json({ ...sonos, playbackContext: { album: albums[index], service: 'Sample Music' }, system: query.has('rooms') ? {
            selected: 'kitchen', rooms: [{ id: 'kitchen', name: 'Kitchen', volume: sonos.volume }],
            groups: [{ id: 'kitchen', members: ['kitchen'] }],
          } : undefined, artwork: covers[index] });
        }
        const action = query.get('action');
        if (query.has('shuffle')) shuffle = query.get('shuffle') === '1';
        if (query.has('queueTrack')) playTrack(Number(query.get('queueTrack')) - 1);
        const favorite = query.get('favorite');
        if (favorite !== null || action === 'Next' || action === 'Previous') {
          const index = favorite !== null ? Number(favorite) : (Number(sonos.trackKey) + tracks.length + (action === 'Next' ? 1 : -1)) % tracks.length;
          playTrack(index);
        }
        if (action === 'Play' || action === 'Pause') sonos.transport = action === 'Play' ? 'PLAYING' : 'PAUSED_PLAYBACK';
        if (query.has('volume')) sonos.volume = Number(query.get('volume'));
        if (query.has('mute')) sonos.muted = query.get('mute') === '1';
        if (query.has('seek') && sonos.progress) sonos.progress.elapsed = Number(query.get('seek'));
        return noContent();
      }
      case '/api/access': return Response.json({ configured: false, unlocked: true });
      case '/api/activity': return Response.json({ events: [], logs: [], requiresPin: false });
      case '/api/photos': return Response.json({ photos: [], removed: [], uploadKey: '' });
      case '/api/ui-config': return Response.json({});
      default: return Response.json({ error: 'This endpoint is unavailable in the mock wall.' }, { status: 404 });
    }
  };
}
