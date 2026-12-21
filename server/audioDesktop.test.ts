import { expect, it, vi } from 'vitest';
import { desktopAudio } from './audioDesktop.ts';

const address = 'AB:12:34:56:78:90';
const speaker = 'Device ' + address + ' Kitchen speaker';

it('checks pairing before connecting and reads back the new connection without an audio sink', async () => {
  let connected = false;
  const execute = vi.fn(async (file: string, command?: string, arg?: string) => {
    if (file === 'wpctl') throw new Error();
    if (command === 'connect') connected = true;
    return arg === 'Paired' || connected ? speaker : '';
  });
  expect(await desktopAudio('connect=' + address, execute)).toEqual({
    devices: [{ address, name: 'Kitchen speaker', connected: true }],
  });
  expect(execute).toHaveBeenCalledWith('bluetoothctl', 'connect', address);
  expect(execute).toHaveBeenCalledTimes(6);
  execute.mockClear();
  await desktopAudio('connect=' + address, execute);
  await desktopAudio('connect=00:00:00:00:00:00', execute);
  expect(execute.mock.calls.some(([, action]) => action === 'connect')).toBe(false);
});

it('rejects invalid commands and retries failed audio reads independently of Bluetooth', async () => {
  const execute = vi.fn().mockRejectedValue(new Error());
  await expect(desktopAudio('connect=--help', execute)).rejects.toThrow();
  expect(execute).not.toHaveBeenCalled();
  expect(await desktopAudio('read', execute)).toEqual({});
  execute.mockImplementation(async (file: string) => { if (file === 'wpctl') return 'Volume: 0.58'; throw new Error(); });
  expect(await desktopAudio('unmute', execute)).toEqual({ audio: { muted: false, volume: 58 } });
  expect(execute).toHaveBeenCalledWith('wpctl', 'set-mute', '@DEFAULT_AUDIO_SINK@', '0');
});
