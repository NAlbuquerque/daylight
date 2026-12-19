import { expect, it } from 'vitest';
import { defaultConfiguration, readDashboardConfiguration } from '../../domain/dashboard';
import { orderedFavorites } from './library';

const library = { order: ['B', 'C', 'A'], pinned: ['A'], collections: [{ name: 'Dinner', ids: ['B'] }] };

it('pins first and appends discoveries without altering Sonos or rendering removed IDs', () => {
  const items = ['D', 'C', 'A', 'E'].map(id => ({ id, title: id, playable: true }));
  expect(orderedFavorites(items, library).map(item => item.id)).toEqual(['A', 'C', 'D', 'E']);
  expect(items[0].id).toBe('D');
});

it('preserves collections in automatic layout and rejects malformed settings', () => {
  const read = (library: unknown) => readDashboardConfiguration({
    ...defaultConfiguration, moduleSettings: { ...defaultConfiguration.moduleSettings, sonos: { library } },
  });
  expect(read(library)?.moduleSettings.sonos?.library).toEqual(library);
  expect(read({ ...library, pinned: [42] })).toBeNull();
  expect(read({ ...library, order: ['A', 'A'] })).toBeNull();
  expect(read({ ...library, collections: [...library.collections, { name: 'dinner', ids: [] }] })).toBeNull();
});
