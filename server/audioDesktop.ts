import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import type { WallAudio } from '../src/domain/wallAudio.ts';
import { validAudioCommand } from './wallAudio.ts';

async function run(file: string, ...args: string[]) {
  const { stdout } = await promisify(execFile)(file, args, {
    timeout: args[0] === 'connect' ? 12000 : 2000, env: { ...process.env, LC_ALL: 'C' },
  });
  return stdout.trim();
}

const sink = '@DEFAULT_AUDIO_SINK@';

export async function desktopAudio(command: string, execute = run): Promise<WallAudio> {
  if (!validAudioCommand(command)) throw new Error('Invalid command');
  const result: WallAudio = {};
  const bluetooth = (...args: string[]) => execute('bluetoothctl', ...args);
  async function devices() {
    const [paired, connected] = await Promise.all([bluetooth('devices', 'Paired'), bluetooth('devices', 'Connected')]);
    if (/^(No default controller|Failed|Invalid command)/m.test(paired + '\n' + connected)) throw new Error();
    const addresses = new Set(connected.split('\n').map(line => line.split(' ')[1]));
    return Array.from(paired.matchAll(/^Device ((?:[A-F0-9]{2}:){5}[A-F0-9]{2}) (.+)$/gm),
      ([, address, name]) => ({ address, name: name.slice(0, 100), connected: addresses.has(address) })).slice(0, 64);
  }

  const [action, value] = command.split('=');
  if (action === 'connect') {
    try {
      const device = (await devices()).find(item => item.address === value);
      if (!device) throw new Error();
      if (!device.connected) await bluetooth('connect', value);
    } catch { result.error = 'Could not connect. Check that the device is paired, awake and nearby.'; }
  }
  async function audio() {
    try {
      if (action === 'volume') await execute('wpctl', 'set-volume', sink, value + '%');
      if (action === 'mute' || action === 'unmute') await execute('wpctl', 'set-mute', sink, action === 'mute' ? '1' : '0');
    } catch { result.error = 'Could not change system audio.'; }
    const output = await execute('wpctl', 'get-volume', sink);
    const match = /^Volume: (\d+(?:\.\d+)?)/.exec(output);
    if (match) result.audio = { volume: Math.round(Number(match[1]) * 100), muted: output.includes('[MUTED]') };
  }
  // A missing audio output should never prevent reconnecting a speaker.
  await Promise.allSettled([audio(), devices().then(list => { result.devices = list; })]);
  if (action === 'connect' && !result.devices?.some(item => item.address === value && item.connected)) {
    result.error ??= 'Could not confirm the connection. Check the device and refresh.';
  }
  return result;
}

if (import.meta.main) {
  console.log(JSON.stringify(await desktopAudio(process.argv[2])));
}
