import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, it } from 'vitest';
import { openWallVideoRoute } from './wall-video.ts';

it('delivers only valid YouTube videos from unlocked consoles to a local wall', async () => {
  const server = createServer(openWallVideoRoute((request) => request.headers.cookie === 'admin=test'));
  server.listen(0, '127.0.0.1');
  try {
    await once(server, 'listening');
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Expected a TCP address');
    const origin = `http://127.0.0.1:${address.port}`;
    const endpoint = origin + '/api/wall-video';
    const url = 'https://youtu.be/M7lc1UVf-VE?si=share-token';
    const post = (link: string, headers = { Origin: origin, Cookie: 'admin=test' }) =>
      fetch(endpoint, { method: 'POST', headers, body: JSON.stringify({ url: link }) });
    const eventHeaders = { Accept: 'text/event-stream' };

    expect((await post(url, { Origin: origin, Cookie: '' })).status).toBe(401);
    expect((await post(url, { Origin: 'https://elsewhere.test', Cookie: 'admin=test' })).status).toBe(403);
    expect((await post('https://youtube.com.evil.test/watch?v=M7lc1UVf-VE')).status).toBe(400);
    expect((await post(url)).status).toBe(503);
    expect((await fetch(endpoint, { headers: { ...eventHeaders, 'X-Forwarded-For': '192.168.1.2' } })).status).toBe(403);

    const wall = await fetch(endpoint, { headers: eventHeaders });
    const reader = wall.body!.getReader();
    const decoder = new TextDecoder();
    expect(wall.headers.get('content-type')).toBe('text/event-stream');
    const receiverEvent = decoder.decode((await reader.read()).value);
    expect(receiverEvent).toMatch(/^event: receiver\ndata: "[a-f\d-]+"\n\n$/);
    const receiver = JSON.parse(receiverEvent.split('\n')[1].slice(6));
    let playbackId = '';
    for (const link of [
      url, 'https://www.youtube.com/watch?v=M7lc1UVf-VE', 'https://youtube.com/shorts/M7lc1UVf-VE',
      'https://m.youtube.com/live/M7lc1UVf-VE',
    ]) {
      expect((await post(link)).status).toBe(202);
      const event = decoder.decode((await reader.read()).value);
      const video = JSON.parse(event.slice(6));
      expect(video.id).toBe('M7lc1UVf-VE');
      expect(video.playbackId).not.toBe(playbackId);
      playbackId = video.playbackId;
    }
    const remote = endpoint + '?view=remote';
    const phoneHeaders = { Origin: origin, Cookie: 'admin=test' };
    const player = { status: 'playing', volume: 72, muted: false };
    const status = (revision: number, currentPlayer: unknown, headers: Record<string, string> = { Origin: origin }, id = playbackId) =>
      fetch(endpoint, { method: 'PUT', headers, body: JSON.stringify({ receiver, playbackId: id, revision, player: currentPlayer }) });
    const control = (command: unknown, headers: Record<string, string> = phoneHeaders, id = playbackId) =>
      fetch(remote, { method: 'POST', headers, body: JSON.stringify({ playbackId: id, command }) });
    const snapshot = async () => (await fetch(remote, { headers: phoneHeaders })).json();

    expect((await fetch(remote)).status).toBe(401);
    expect(await snapshot()).toEqual({ connected: true, playbackId, player: { status: 'loading' } });
    expect((await control({ action: 'play' })).status).toBe(409);
    expect((await status(1, player, { Origin: origin, 'X-Forwarded-For': '192.168.1.2' })).status).toBe(403);
    expect((await status(1, player, { Origin: origin }, 'old-video')).status).toBe(409);
    expect((await status(2, player)).status).toBe(200);
    expect((await status(1, null)).status).toBe(409);
    expect(await snapshot()).toEqual({ connected: true, playbackId, player });
    expect((await control({ action: 'play' }, { Origin: origin })).status).toBe(401);
    expect((await control({ action: 'play' }, { ...phoneHeaders, Origin: 'https://elsewhere.test' })).status).toBe(403);
    expect((await control({ action: 'play' }, phoneHeaders, 'old-video')).status).toBe(409);
    expect((await control({ action: 'volume', level: 101 })).status).toBe(400);

    for (const command of [
      { action: 'play' }, { action: 'pause' }, { action: 'rewind' }, { action: 'forward' },
      { action: 'mute' }, { action: 'unmute' }, { action: 'volume', level: 40 },
    ]) {
      expect((await control(command)).status).toBe(202);
      const event = decoder.decode((await reader.read()).value);
      expect(event).toBe(`event: command\ndata: ${JSON.stringify({ playbackId, command })}\n\n`);
    }

    expect((await status(3, null)).status).toBe(200);
    expect(await snapshot()).toEqual({ connected: true, playbackId, player: null });
    expect((await control({ action: 'play' })).status).toBe(409);
    await reader.cancel();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
