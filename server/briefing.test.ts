import { once } from 'node:events';
import { createServer } from 'node:http';
import { expect, it, vi } from 'vitest';
import { openBriefingRoute } from './briefing.ts';

async function setup(key?: string) {
  const upstream = vi.fn<typeof fetch>();
  const server = createServer(openBriefingRoute({ HOMECALENDAR_GEMINI_API_KEY: key }, upstream));
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error();
  const url = 'http://127.0.0.1:' + address.port;
  const headers = { 'x-daylight-briefing': '1', 'content-type': 'application/json' };
  const post = (lines: unknown = ['Monday', 'Lunch'], revision = 'Monday-6') => fetch(url, { method: 'POST', headers, body: JSON.stringify({ revision, lines }) });
  return { upstream, server, url, headers, post };
}

const summary = [{ topic: 'meal', title: 'Lunch time', text: 'Pack lunch.' }];
const answer = () => Response.json({ candidates: [{ finishReason: 'STOP',
  content: { parts: [{ thought: true, text: 'hidden' }, { text: JSON.stringify(summary) }] } }] });

it('keeps the integration optional and local to the wall', async () => {
  const { server, upstream, url, headers, post } = await setup();
  try {
    expect((await fetch(url)).status).toBe(403);
    expect((await fetch(url, { headers: { ...headers, origin: 'https://example.com' } })).status).toBe(403);
    expect(await (await fetch(url, { headers })).json()).toEqual({ enabled: false });
    expect((await post()).status).toBe(503);
    expect(upstream).not.toHaveBeenCalled();
  } finally { server.close(); }
});

it('shares in-flight generations, caches matching snapshots and limits changed ones', async () => {
  const { server, upstream, post } = await setup('private');
  let resolve!: (response: Response) => void;
  const deferred = new Promise<Response>(done => { resolve = done; });
  try {
    expect((await post(['Monday', { location: 'private' }])).status).toBe(400);
    upstream.mockReturnValueOnce(deferred);
    const pending = [post(), post()];
    await vi.waitFor(() => expect(upstream).toHaveBeenCalledTimes(1));
    resolve(answer());
    for (const response of await Promise.all(pending)) expect(await response.json()).toMatchObject({ summary, preparedAt: expect.any(Number) });
    expect((await post()).status).toBe(200);
    expect((await post(['Monday', 'Dinner'], 'Monday-6-edited')).status).toBe(429);
    expect(upstream).toHaveBeenCalledTimes(1);
    const [url, init] = upstream.mock.calls[0];
    expect(String(url)).not.toContain('private');
    expect(init?.headers).toMatchObject({ 'x-goog-api-key': 'private' });
    expect(JSON.parse(String(init?.body)).contents[0].parts[0].text).toBe('["Monday","Lunch"]');
  } finally { server.close(); }
});

it('does not cache failures or relay provider errors and retries after cooldown', async () => {
  const { server, upstream, post } = await setup('private');
  const clock = vi.spyOn(Date, 'now');
  try {
    upstream.mockResolvedValueOnce(new Response('private', { status: 500 })).mockResolvedValueOnce(answer());
    const failure = await post();
    expect(failure.status).toBe(502);
    expect(await failure.text()).not.toContain('private');
    clock.mockReturnValue(Date.now() + 301_000);
    expect((await post()).status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(2);
  } finally { clock.mockRestore(); server.close(); }
});

it('serves a morning briefing on return despite live changes, then generates once for noon', async () => {
  const { server, upstream, post } = await setup('private');
  const clock = vi.spyOn(Date, 'now');
  const morning = Date.parse('2026-07-03T10:00:00Z');
  try {
    upstream.mockImplementation(async () => answer());
    clock.mockReturnValue(morning);
    expect((await post()).status).toBe(200);
    clock.mockReturnValue(morning + 5 * 3_600_000);
    expect(await (await post(['Monday 11 AM', 'Warmer'])).json()).toMatchObject({ preparedAt: morning });
    expect(upstream).toHaveBeenCalledTimes(1);
    clock.mockReturnValue(morning + 6 * 3_600_000);
    expect((await post(['Monday noon', 'Lunch'], 'Monday-12')).status).toBe(200);
    expect((await post(['Monday noon', 'Lunch'], 'Monday-12')).status).toBe(200);
    expect(upstream).toHaveBeenCalledTimes(2);
  } finally { clock.mockRestore(); server.close(); }
});

it('rejects unsupported tip topics instead of displaying unstructured content', async () => {
  const { server, upstream, post } = await setup('private');
  try {
    const text = JSON.stringify([{ topic: 'unknown', title: 'Surprise', text: 'Invalid tip.' }]);
    upstream.mockResolvedValueOnce(Response.json({ candidates: [{ finishReason: 'STOP', content: { parts: [{ text }] } }] }));
    expect((await post()).status).toBe(502);
  } finally { server.close(); }
});
