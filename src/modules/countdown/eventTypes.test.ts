import { expect, it } from 'vitest';
import { classifyCountdownEvent } from './eventTypes';

it.each([
  ['Alex’s BIRTHDAY party', 'Birthday'],
  ['Early Christmas dinner', 'Christmas'],
  ["New Year's Eve", 'New Year’s'],
  ['School Halloween parade', 'Halloween'],
  ["Valentine's brunch", 'Valentine’s Day'],
])('classifies %s', (title, eventType) => {
  expect(classifyCountdownEvent(title, false)).toEqual({ title, eventType });
});

it('keeps explicit countdowns and skips other ordinary events', () => {
  expect(classifyCountdownEvent('Family trip', false)).toBeUndefined();
  expect(classifyCountdownEvent('Family trip', true)?.title).toBe('Family trip');
  expect(classifyCountdownEvent('[Countdown] Family trip', false)?.title).toBe('Family trip');
});

it('accepts the countdown tag at the end of a title', () => {
  expect(classifyCountdownEvent('Family trip [countdown]', false)?.title).toBe('Family trip');
  expect(classifyCountdownEvent('Family trip [COUNTDOWN]  ', false)?.title).toBe('Family trip');
  expect(classifyCountdownEvent('Family [Countdown] trip', false)).toBeUndefined();
});
