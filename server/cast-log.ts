import type { VideoCommand, VideoPlayerState } from '../src/domain/wallVideo.ts';

export type ReceiverEvent = 'sender connected' | 'sender disconnected' | 'sender lost' |
  'message delivery failed' | 'connection error' | 'receiver terminated' | 'advancing queue' | 'state update failed';

type Details = Record<string, number | string | boolean | undefined>;

// Only pass fixed labels and validated numbers here. Receiver errors and URLs can contain credentials.
export function castLog(warn?: (message: string) => void) {
  let sequence = 0;
  let session: number | undefined;
  let previous: VideoPlayerState | null = null;
  let lastReport = 0;
  let lastSample = 0;
  let timer: NodeJS.Timeout | undefined;
  let silent = false;
  let seekUntil = 0;
  const warnings = new Map<string, number>();

  function event(label: string, details: Details = {}, issue = false) {
    // The receiver resets the player before emitting the last sender's disconnect.
    const disconnect = label === 'sender lost' || label === 'sender disconnected';
    const lastSession = disconnect && !session && sequence ? sequence : undefined;
    console.info('[cast]', JSON.stringify({ session, lastSession, event: label, ...details }));
    if (!issue || !warn) return;
    const now = performance.now();
    if (now - (warnings.get(label) ?? -Infinity) < 60_000) return;
    warnings.set(label, now);
    try { warn(`YouTube Cast${session ? ' #' + session : ''} — ${label}.`); }
    catch { /* The wall stream can close after the activity database. */ }
  }

  function stop(reason: string, issue = false) {
    clearTimeout(timer);
    if (session) event(reason, { status: previous?.status, sinceReportMs: Math.round(performance.now() - lastReport) }, issue);
    session = undefined;
    previous = null;
    seekUntil = 0;
    silent = false;
  }

  function start(position: number) {
    stop('replaced by another cast');
    session = ++sequence;
    lastSample = lastReport = performance.now();
    event('play requested', { position });
    watch('loading');
  }

  // The wall suppresses identical reports, so silence is expected while paused.
  function watch(status: VideoPlayerState['status']) {
    clearTimeout(timer);
    if (status !== 'playing' && status !== 'loading' && status !== 'buffering') return;
    timer = setTimeout(() => {
      silent = true;
      event('no playback progress', { status, elapsedMs: Math.round(performance.now() - lastReport),
        position: previous && 'position' in previous ? previous.position : undefined }, true);
    }, 10_000);
    timer.unref();
  }

  function report(player: VideoPlayerState | null, revision: number) {
    if (!player) return stop('wall closed playback');
    const now = performance.now();
    const elapsed = now - lastReport;
    const position = 'position' in player ? player.position : undefined;
    const drift = previous?.status === 'playing' && player.status === 'playing' &&
      previous.position !== undefined && position !== undefined
      ? position - previous.position - elapsed / 1000 : undefined;
    const jump = drift !== undefined && Math.abs(drift) >= 3;
    if (silent || jump || previous?.status !== player.status || now - lastSample >= 30_000) {
      const expectedSeek = jump && now < seekUntil;
      const failed = player.status === 'unavailable' || player.status === 'autoplay-blocked';
      const label = failed ? player.status : expectedSeek ? 'position after seek' : jump ? 'position jump' : 'wall report';
      event(label, {
        status: player.status, position, revision, elapsedMs: Math.round(elapsed),
        driftSeconds: drift === undefined ? undefined : Number(drift.toFixed(1)), resumedReports: silent || undefined,
      }, failed || (jump && !expectedSeek));
      if (jump) seekUntil = 0;
      lastSample = now;
    }
    silent = false;
    previous = player;
    lastReport = now;
    watch(player.status);
  }

  function command(source: 'receiver' | 'remote', command: VideoCommand, delivery: 'queued' | 'sent' | 'flushed' | 'ignored') {
    if ((delivery === 'sent' || delivery === 'flushed') && ['seek', 'rewind', 'forward'].includes(command.action)) {
      seekUntil = performance.now() + 5000;
    }
    event('command', { source, delivery, action: command.action, seconds: command.action === 'seek' ? command.seconds : undefined });
  }
  return { start, stop, report, command, event };
}
