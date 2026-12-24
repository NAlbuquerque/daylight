export const wallScenarios = {
  weather: { clear: 'Clear', rain: 'Rain', snow: 'Snow', alert: 'Severe weather alert', stale: 'Stale forecast', offline: 'Offline' },
  calendar: { everyday: 'Everyday', family: 'Family profiles', busy: 'Busy and overlapping', long: 'Long event title', travel: 'Upcoming trip', alerts: 'Reminders due now', pending: 'Ten persistent reminders', empty: 'Empty', partial: 'One calendar unavailable', offline: 'Offline' },
  home: { ready: 'Thermostat', package: 'Package delivered', offline: 'Offline', off: 'Unconfigured' },
  sonos: { playing: 'Playing', playlist: 'Playlist · every 12 seconds', paused: 'Paused', offline: 'Offline', off: 'Unconfigured' },
  network: { instant: 'Instant', slow: 'Slow (1.5 seconds)' },
} as const;

export type WallScenarios = { [Key in keyof typeof wallScenarios]: keyof (typeof wallScenarios)[Key] };
export const defaultWallScenarios: WallScenarios = {
  weather: 'clear', calendar: 'everyday', home: 'ready', sonos: 'playing', network: 'instant',
};

export const wallScenarioKeys = Object.keys(wallScenarios) as (keyof WallScenarios)[];

function scenarioValue<Key extends keyof WallScenarios>(key: Key, value: string | null): WallScenarios[Key] {
  return value && Object.hasOwn(wallScenarios[key], value) ? value as WallScenarios[Key] : defaultWallScenarios[key];
}

export function readWallScenarios(query: URLSearchParams): WallScenarios {
  return {
    weather: scenarioValue('weather', query.get('weather')),
    calendar: scenarioValue('calendar', query.get('calendar')),
    home: scenarioValue('home', query.get('home')),
    sonos: scenarioValue('sonos', query.get('sonos')),
    network: scenarioValue('network', query.get('network')),
  };
}
