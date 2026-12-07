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
    expect(decoder.decode((await reader.read()).value)).toBe(': connected\n\n');
    for (const link of [
      url, 'https://www.youtube.com/watch?v=M7lc1UVf-VE', 'https://youtube.com/shorts/M7lc1UVf-VE',
      'https://m.youtube.com/live/M7lc1UVf-VE',
    ]) {
      expect((await post(link)).status).toBe(202);
      expect(decoder.decode((await reader.read()).value)).toBe('data: M7lc1UVf-VE\n\n');
    }
    await reader.cancel();
  } finally {
    server.closeAllConnections();
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
