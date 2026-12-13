import { randomUUID } from 'node:crypto';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { parseVideoCommand, parseVideoPlayerState, type VideoPlayerState, type VideoRemoteState } from '../src/domain/wallVideo.ts';
import { isYouTubeVideoId, youtubeVideoId } from '../src/domain/youtube.ts';
import { onThisDevice, sameDaylightOrigin } from './device-access.ts';

type Wall = {
  response: ServerResponse;
  playbackId?: string;
  videoId?: string;
  title?: string;
  metadataRequest?: AbortController;
  player: VideoPlayerState | null;
  revision: number;
};

function writeEvent(response: ServerResponse, value: unknown, name?: string) {
  response.write(`${name ? `event: ${name}\n` : ''}data: ${JSON.stringify(value)}\n\n`);
}

export function openWallVideoRoute(unlocked: (request: IncomingMessage) => boolean, fetchMetadata = fetch) {
  const walls = new Map<string, Wall>();

  async function loadTitle(wall: Wall, id: string) {
    wall.metadataRequest?.abort();
    const controller = new AbortController();
    wall.metadataRequest = controller;
    wall.videoId = id;
    wall.title = undefined;
    const url = new URL('https://www.youtube.com/oembed');
    url.searchParams.set('url', `https://www.youtube.com/watch?v=${id}`);
    url.searchParams.set('format', 'json');
    try {
      const response = await fetchMetadata(url, {
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]),
      });
      if (!response.ok) return;
      const data: unknown = await response.json();
      if (!controller.signal.aborted && data && typeof data === 'object' && 'title' in data && typeof data.title === 'string') {
        wall.title = data.title.trim().slice(0, 300) || undefined;
      }
    } catch { /* Keep playback available if the title lookup fails. */ }
    finally {
      if (wall.metadataRequest === controller) wall.metadataRequest = undefined;
    }
  }

  function currentWall() {
    return [...walls.values()].findLast(({ response }) => !response.destroyed && !response.writableEnded);
  }

  return async (request: IncomingMessage, response: ServerResponse) => {
    const send = (status: number, value: unknown) => response.writeHead(status, {
      'Content-Type': 'application/json', 'Cache-Control': 'no-store',
    }).end(JSON.stringify(value));
    const remote = new URLSearchParams(request.url?.split('?')[1]).get('view') === 'remote';
    const local = onThisDevice(request);

    if (request.method === 'GET' && !remote) {
      if (!local || !request.headers.accept?.includes('text/event-stream')) {
        return send(403, { error: 'The video receiver is available on the Pi wall only.' });
      }
      const receiver = randomUUID();
      response.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store' });
      const wall: Wall = { response, player: null, revision: 0 };
      walls.set(receiver, wall);
      writeEvent(response, receiver, 'receiver');
      const heartbeat = setInterval(() => response.write(': heartbeat\n\n'), 20_000);
      response.once('close', () => {
        clearInterval(heartbeat);
        wall.metadataRequest?.abort();
        walls.delete(receiver);
      });
      return;
    }

    if (request.method === 'GET') {
      if (!unlocked(request)) return send(401, { error: 'Unlock Daylight to use the video remote.' });
      const wall = currentWall();
      const state: VideoRemoteState = {
        connected: !!wall, playbackId: wall?.playbackId, player: wall?.player ?? null,
        videoId: wall?.player ? wall.videoId : undefined, title: wall?.player ? wall.title : undefined,
      };
      return send(200, state);
    }

    if (request.method !== 'POST' && request.method !== 'PUT') return send(405, { error: 'Method unavailable.' });
    if (!sameDaylightOrigin(request)) return send(403, { error: 'Open the video remote from the same Daylight address.' });
    if (request.method === 'PUT' ? !local : !unlocked(request)) {
      return send(request.method === 'PUT' ? 403 : 401, { error: 'Video access is required.' });
    }

    let body = '';
    let input: Record<string, unknown>;
    try {
      for await (const chunk of request.setEncoding('utf8').iterator({ destroyOnReturn: false })) {
        body += chunk;
        if (body.length > 4096) {
          request.resume();
          return send(413, { error: 'The video request is too long.' });
        }
      }
      input = JSON.parse(body);
      if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid video request');
    } catch {
      return send(400, { error: 'Invalid video request.' });
    }

    if (request.method === 'PUT') {
      const { receiver, playbackId, revision, videoId } = input;
      const player = parseVideoPlayerState(input.player);
      if (typeof receiver !== 'string' || typeof playbackId !== 'string' ||
        typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision <= 0 || player === undefined ||
        (videoId !== undefined && (typeof videoId !== 'string' || !isYouTubeVideoId(videoId)))) {
        return send(400, { error: 'Invalid player status.' });
      }
      const wall = walls.get(receiver);
      if (!wall || (wall.playbackId && wall.playbackId !== playbackId) || revision <= wall.revision) {
        return send(409, { error: 'This player status is out of date.' });
      }
      wall.playbackId = playbackId;
      wall.player = player;
      wall.revision = revision;
      if (!player) wall.metadataRequest?.abort();
      // A reconnected wall can report a video it was already playing.
      else if (!wall.videoId && typeof videoId === 'string') void loadTitle(wall, videoId);
      return send(200, { accepted: true });
    }

    if (remote) {
      const command = parseVideoCommand(input.command);
      if (!command || typeof input.playbackId !== 'string') return send(400, { error: 'Invalid video control.' });
      const wall = currentWall();
      if (!wall) return send(503, { error: 'Open Daylight on the Pi wall and try again.' });
      if (wall.playbackId !== input.playbackId || !wall.player) {
        return send(409, { error: 'This video is no longer open on the wall.' });
      }
      if (command.action !== 'close' && !('volume' in wall.player)) {
        return send(409, { error: 'Wait for the wall video to be ready and try again.' });
      }
      writeEvent(wall.response, { playbackId: wall.playbackId, command }, 'command');
      return send(202, { accepted: true });
    }

    const id = typeof input.url === 'string' ? youtubeVideoId(input.url) : undefined;
    if (!id) return send(400, { error: 'Paste a YouTube video link.' });

    const wall = currentWall();
    if (!wall) return send(503, { error: 'Open Daylight on the Pi wall and try again.' });
    wall.playbackId = randomUUID();
    wall.player = { status: 'loading' };
    writeEvent(wall.response, { id, playbackId: wall.playbackId });
    void loadTitle(wall, id);
    return send(202, { accepted: true });
  };
}
