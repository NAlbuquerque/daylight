import { X } from 'lucide-react';
import { useEffect, useRef, useState, type RefObject } from 'react';
import { parseVideoCommand, type VideoCommand, type VideoPlayerState, type WallVideo as Video } from '../domain/wallVideo';
import { isYouTubeVideoId } from '../domain/youtube';
import { Button } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import { controlYouTubePlayer, loadYouTubePlayer, readYouTubePlayer } from './youtubePlayer';
import './wall-video.css';

type PlayerStatus = { playbackId: string; player: VideoPlayerState };
type PlayerControls = { playbackId: string; run(command: VideoCommand): void };
const loading: VideoPlayerState = { status: 'loading' };
const waiting: VideoPlayerState = { status: 'waiting' };

export function WallVideo({ blocked, onOpen }: { blocked: boolean; onOpen(): void }) {
  const [video, setVideo] = useState<Video & { closed?: boolean }>();
  const [receiver, setReceiver] = useState<string>();
  const [status, setStatus] = useState<PlayerStatus>();
  const controls = useRef<PlayerControls | null>(null);
  const revision = useRef(0);

  function closeVideo(playbackId: string) {
    if (controls.current?.playbackId === playbackId) controls.current = null;
    setVideo((current) => current?.playbackId === playbackId && !current.closed ? { ...current, closed: true } : current);
  }

  useEffect(() => {
    if (!['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) || !window.EventSource) return;
    let stream: EventSource | undefined;
    function sync() {
      if (document.hidden) {
        stream?.close();
        stream = undefined;
        setReceiver(undefined);
      } else if (!stream) {
        stream = new EventSource('/api/wall-video');
        stream.addEventListener('receiver', ({ data }) => setReceiver(JSON.parse(data)));
        stream.onerror = () => setReceiver(undefined);
        stream.addEventListener('command', ({ data }) => {
          const { playbackId, command } = JSON.parse(data);
          const parsed = parseVideoCommand(command);
          if (parsed?.action === 'close') {
            closeVideo(playbackId);
            return;
          }
          const active = controls.current;
          if (active && active.playbackId === playbackId && parsed) active.run(parsed);
        });
        stream.onmessage = ({ data }) => {
          const { id, playbackId, start } = JSON.parse(data) as Video;
          if (isYouTubeVideoId(id) && typeof playbackId === 'string') {
            controls.current = null;
            setVideo({ id, playbackId, start });
          }
        };
      }
    }
    sync();
    document.addEventListener('visibilitychange', sync);
    return () => {
      document.removeEventListener('visibilitychange', sync);
      stream?.close();
    };
  }, []);

  const playbackId = video?.playbackId;
  const videoId = video?.id;
  const player = video?.closed ? null : blocked ? waiting : status?.playbackId === playbackId ? status?.player ?? loading : loading;
  useEffect(() => {
    if (!receiver || !playbackId) return;
    const controller = new AbortController();
    let timer: ReturnType<typeof setTimeout>;
    const body = JSON.stringify({ receiver, playbackId, videoId, player, revision: ++revision.current });
    async function publish() {
      try {
        const response = await fetch('/api/wall-video', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body,
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(4000)]),
        });
        if (response.status < 500) return;
      } catch { /* Retry while this player status is current. */ }
      if (!controller.signal.aborted) timer = setTimeout(publish, 2000);
    }
    void publish();
    return () => { controller.abort(); clearTimeout(timer); };
  }, [receiver, playbackId, videoId, player]);

  return video && !video.closed && !blocked ? <VideoDialog video={video} controls={controls} report={setStatus}
    key={video.playbackId} onOpen={onOpen} close={() => closeVideo(video.playbackId)} /> : null;
}

function VideoDialog({ video, controls, report, onOpen, close }: {
  video: Video;
  controls: RefObject<PlayerControls | null>;
  report(status: PlayerStatus): void;
  onOpen(): void;
  close(): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const stage = useRef<HTMLDivElement>(null);
  const { id, playbackId, start } = video;

  useEffect(() => {
    const element = dialog.current;
    onOpen();
    if (element) {
      // Keep the close button's focus ring for keyboard navigation.
      element.showModal();
      element.focus({ preventScroll: true });
    }
    return () => element?.close();
  }, [onOpen]);

  useEffect(() => {
    const container = stage.current;
    if (!container) return;
    let disposed = false;
    let autoplayBlocked = false;
    let ready = false;
    let stateJson = '';
    let timer: ReturnType<typeof setInterval> | undefined;
    let destroyPlayer: (() => void) | undefined;
    let refresh: (() => void) | undefined;
    function publish(player: VideoPlayerState) {
      const next = JSON.stringify(player);
      if (disposed || next === stateJson) return;
      stateJson = next;
      report({ playbackId, player });
    }
    function syncRefresh() {
      clearInterval(timer);
      if (!document.hidden && ready && refresh) {
        refresh();
        timer = setInterval(refresh, 1000);
      }
    }
    document.addEventListener('visibilitychange', syncRefresh);
    function unavailable() {
      if (disposed) return;
      controls.current = null;
      ready = false;
      clearInterval(timer);
      publish({ status: 'unavailable' });
    }

    publish(loading);
    const iframe = document.createElement('iframe');
    const query = new URLSearchParams({ autoplay: '1', playsinline: '1', enablejsapi: '1', origin: window.location.origin });
    if (start) query.set('start', String(Math.floor(start)));
    iframe.src = `https://www.youtube.com/embed/${id}?${query}`;
    iframe.title = 'YouTube video player';
    iframe.allow = 'autoplay; encrypted-media; fullscreen';
    iframe.allowFullscreen = true;
    iframe.referrerPolicy = 'strict-origin-when-cross-origin';
    container.append(iframe);

    void loadYouTubePlayer().then(({ Player }) => {
      if (disposed) return;
      const player = new Player(iframe, {
        events: {
          onReady({ target }) {
            if (disposed) return;
            ready = true;
            refresh = () => {
              const state = readYouTubePlayer(target, autoplayBlocked);
              if (start !== undefined && 'volume' in state) {
                state.position = Math.floor(target.getCurrentTime());
                state.duration = Math.round(target.getDuration());
              }
              publish(state);
            };
            controls.current = { playbackId, run: (command) => controlYouTubePlayer(target, command) };
            clearTimeout(readyTimeout);
            // The API has no volume-change event for adjustments made on the wall.
            syncRefresh();
          },
          onStateChange({ target }) {
            if (target.getPlayerState() === 1) autoplayBlocked = false;
            if (ready) refresh?.();
          },
          onAutoplayBlocked() {
            autoplayBlocked = true;
            if (ready) refresh?.();
          },
          onError: unavailable,
        },
      });
      destroyPlayer = () => player.destroy();
    }).catch(unavailable);
    const readyTimeout = setTimeout(unavailable, 15_000);

    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', syncRefresh);
      controls.current = null;
      clearTimeout(readyTimeout);
      clearInterval(timer);
      destroyPlayer?.();
      iframe.remove();
      report({ playbackId, player: loading });
    };
  }, [controls, id, playbackId, report, start]);

  return <DialogPanel ref={dialog} className="wall-video" data-maximized="true" aria-label="YouTube video"
    onCancel={(event) => { event.preventDefault(); close(); }}>
    <Button className="wall-video-close" shape="circle" onClick={close} aria-label="Close video" title="Close video">
      <X size={28} aria-hidden="true" />
    </Button>
    <div className="wall-video-stage" ref={stage} />
  </DialogPanel>;
}
