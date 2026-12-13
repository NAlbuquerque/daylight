import { describe, expect, it } from 'vitest';
import { calendarPreference, visibleTodayEvents } from './events';
import { todayFixtures } from './fixtures';
import { defaultTodaySettings, isTodaySettings } from './settings';

describe('Today settings', () => {
  it('filters calendars before applying the event limit', () => {
    const events = todayFixtures.busy.data.events;
    const settings = { ...defaultTodaySettings, calendars: ['family'] as ['family'], eventLimit: 1 as const };
    expect(visibleTodayEvents(events, settings).map((event) => event.id)).toEqual(['lunch']);
    expect(visibleTodayEvents(events, { ...settings, calendars: [] })).toEqual([]);
  });

  it('applies saved colors and toggles independently for live calendars', () => {
    const calendars = [
      { id: 'source-aaaaaaaaaaaaaaaaaaaaaaaa', label: 'Family', color: '#c73976' },
      { id: 'source-bbbbbbbbbbbbbbbbbbbbbbbb', label: 'School', color: '#226dc9' },
    ];
    const settings = {
      ...defaultTodaySettings,
      calendarPreferences: {
        [calendars[0].id]: { enabled: false, color: '#112233' },
      },
    };
    const events = calendars.map(({ id, label }, index) => ({
      id: String(index), calendar: id, title: label, startsAt: '2026-11-01T14:00:00Z',
    }));

    expect(isTodaySettings(settings)).toBe(true);
    expect(calendarPreference(calendars[0], settings)).toEqual({ enabled: false, color: '#112233' });
    expect(visibleTodayEvents(events, settings, calendars)).toEqual([events[1]]);
    expect(isTodaySettings({
      ...settings,
      calendarPreferences: { [calendars[0].id]: { enabled: true, color: 'url(https://example.test/)' } },
    })).toBe(false);
  });

  it('accepts saved layouts from before the travel toggle and validates new values', () => {
    const { calendars, eventLimit, showLocations } = defaultTodaySettings;
    const legacy = { calendars, eventLimit, showLocations };
    expect(isTodaySettings(legacy)).toBe(true);
    expect(isTodaySettings({ ...legacy, showTravelEstimates: false })).toBe(true);
    expect(isTodaySettings({ ...legacy, showTravelEstimates: 'off' })).toBe(false);
  });

  it('keeps older layouts valid and accepts only supported header themes', () => {
    const legacy = { calendars: ['family'], eventLimit: 2, showLocations: false };
    expect(isTodaySettings(legacy)).toBe(true);
    expect(isTodaySettings({ ...legacy, headerTheme: 'americana' })).toBe(true);
    expect(isTodaySettings({ ...legacy, headerTheme: 'none' })).toBe(true);
    expect(isTodaySettings({ ...legacy, headerTheme: 'unknown' })).toBe(false);
  });

  it('rejects unsupported calendars, duplicate calendars, and event limits', () => {
    expect(isTodaySettings(defaultTodaySettings)).toBe(true);
    expect(isTodaySettings({ ...defaultTodaySettings, calendars: ['school', 'school'] })).toBe(false);
    expect(isTodaySettings({ ...defaultTodaySettings, calendars: ['unknown'] })).toBe(false);
    expect(isTodaySettings({ ...defaultTodaySettings, eventLimit: 6 })).toBe(false);
  });
});
