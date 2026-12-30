import { expect, it } from 'vitest';
import { defaultScreenSaver, isScreenSaverSettings, pickBoardPreset } from './screenSaver';

const presets = ['One', 'Two', 'Three'].map((name, i) => ({ name, id: String(i).repeat(16), board: { message: name } }));
const board = { message: 'Current', presets };
const [first, , last] = presets.map(({ id }) => id);
const selection = { presetIds: [first, last], randomize: false };

it('keeps old current, single and random board choices working', () => {
  expect(pickBoardPreset(board, undefined, 0)).toBeUndefined();
  expect(pickBoardPreset(board, 'current', 0)).toBeUndefined();
  expect(pickBoardPreset(board, first, .9)).toBe(first);
  expect(pickBoardPreset(board, 'random', .9)).toBe(last);
  expect(pickBoardPreset({ message: '' }, 'random', 0)).toBeUndefined();
});

it('cycles only through selected boards or picks one at random on start', () => {
  expect(pickBoardPreset(board, selection, .8)).toBe(first);
  expect(pickBoardPreset(board, selection, 0, first)).toBe(last);
  expect(pickBoardPreset(board, selection, .8, last)).toBe(first);
  const shuffled = { ...selection, randomize: true };
  expect(pickBoardPreset(board, shuffled, .45)).toBe(first);
  expect(pickBoardPreset(board, shuffled, .55)).toBe(last);
  expect(pickBoardPreset({ message: '' }, shuffled, .4)).toBeUndefined();
});

it('requires distinct valid preset IDs and a randomization choice', () => {
  expect(isScreenSaverSettings({ ...defaultScreenSaver, boardSource: selection })).toBe(true);
  for (const presetIds of [[], [first, first], ['invalid'], null]) {
    expect(isScreenSaverSettings({ ...defaultScreenSaver, boardSource: { ...selection, presetIds } })).toBe(false);
  }
  expect(isScreenSaverSettings({ ...defaultScreenSaver, boardSource: { ...selection, randomize: 'yes' } })).toBe(false);
});

it('allows trivia without photos or a board selection', () => {
  expect(isScreenSaverSettings({ ...defaultScreenSaver, enabled: true, style: 'trivia' })).toBe(true);
});

it('allows one or both trivia topics and rejects empty, duplicate or unknown selections', () => {
  const settings = { ...defaultScreenSaver, style: 'trivia' };
  expect(isScreenSaverSettings({ ...settings, triviaTopics: ['world-events'] })).toBe(true);
  expect(isScreenSaverSettings({ ...settings, triviaTopics: ['pop-culture', 'world-events'] })).toBe(true);
  for (const triviaTopics of [[], ['other'], ['pop-culture', 'pop-culture'], 'world-events', null]) {
    expect(isScreenSaverSettings({ ...settings, triviaTopics })).toBe(false);
  }
});
