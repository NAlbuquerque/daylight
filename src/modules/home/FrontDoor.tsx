import type { ReactNode } from 'react';
import { cameraFrame, watchCamera } from './camera';
import { Maximize2, Minimize2, Video } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, DialogCloseButton } from '../../ui/Controls';
import { DialogPanel } from '../../ui/Panel';

const endpoint = '/api/home-assistant';

const stallTimeout = 6500;
const reconnectDelay = 5000;

export function FrontDoor({ ringing, onClose, children, mock = false }: { mock?: boolean; ringing: boolean; onClose: () => void; children?: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const retryCount = useRef(0);
  const [maximized, setMaximized] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [mode, setMode] = useState<'rtc' | 'hls' | 'retry'>('rtc');
  const [preview, setPreview] = useState(endpoint + '?camera-feed=snapshot');
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    if (mode === 'retry') {
      const delay = Math.min(reconnectDelay * 2 ** retryCount.current, 30_000);
      const timer = setTimeout(() => {
        retryCount.current += 1;
        setPreview(current => current.startsWith('data:') ? current : endpoint + '?camera-feed=snapshot&frame=' + Date.now());
        setMode('rtc');
      }, delay);
      return () => clearTimeout(timer);
    }
    const player = video.current;
    if (!player) return;
    const source = endpoint + '?camera-feed=hls&segments=full';
    let active = true;
    let destroy: (() => void) | undefined;
    let recoverDecoder: (() => void) | undefined;
    const fail = () => {
      if (!active) return;
      active = false;
      const frame = cameraFrame(player);
      if (frame) setPreview(frame.toDataURL('image/jpeg', 0.8));
      setPlaying(false);
      setMode(mode === 'rtc' ? 'hls' : 'retry');
    };
    let lastProgress = performance.now();
    let frameId = 0;
    let started = false;
    const onFrame = () => {
      if (!active) return;
      if (!started) {
        started = true;
        retryCount.current = 0;
        setPlaying(true);
      }
      lastProgress = performance.now();
      frameId = player.requestVideoFrameCallback(onFrame);
    };
    frameId = player.requestVideoFrameCallback(onFrame);
    const watchdog = window.setInterval(() => {
      const timeout = started ? stallTimeout : mode === 'rtc' ? 14_000 : 28_000;
      if (performance.now() - lastProgress > timeout) fail();
    }, 500);
    const onError = () => {
      if (player.error?.code === MediaError.MEDIA_ERR_DECODE && recoverDecoder) {
        const recover = recoverDecoder;
        recoverDecoder = undefined;
        recover();
      } else {
        fail();
      }
    };
    player.addEventListener('error', onError);
    player.addEventListener('ended', fail);
    const startNative = () => {
      if (!active) return;
      if (player.canPlayType('application/vnd.apple.mpegurl')) player.src = source;
      else fail();
    };
    if (mode === 'rtc') {
      try { destroy = watchCamera(player, fail); } catch { fail(); }
    } else void import('hls.js').then(({ default: Hls }) => {
      if (!active) return;
      if (!Hls.isSupported()) {
        startNative();
        return;
      }
      // Start at a complete segment boundary. Partial segments can fail to decode on this feed.
      const hls = new Hls({
        lowLatencyMode: false,
        startOnSegmentBoundary: true,
        liveSyncDurationCount: 2,
      });
      destroy = () => hls.destroy();
      recoverDecoder = () => hls.recoverMediaError();
      hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) fail(); });
      hls.attachMedia(player);
      hls.loadSource(source);
    }).catch(startNative);
    return () => {
      active = false;
      window.clearInterval(watchdog);
      player.cancelVideoFrameCallback(frameId);
      player.removeEventListener('error', onError);
      player.removeEventListener('ended', fail);
      destroy?.();
      player.removeAttribute('src');
      player.load();
    };
  }, [mode]);
  const resizeLabel = maximized ? 'Restore camera window' : 'Maximize camera window';
  const ResizeIcon = maximized ? Minimize2 : Maximize2;
  return <DialogPanel ref={dialog} className="front-door-view" data-maximized={maximized} aria-labelledby="front-door-heading" onClose={onClose}>
    <header>
      <h2 id="front-door-heading">{ringing ? 'Someone is at the front door' : 'Front door'}</h2>
      <div className="front-door-actions">
        <Button shape="circle" aria-label={resizeLabel} title={resizeLabel}
          onClick={() => setMaximized((current) => !current)}>
          <ResizeIcon size={20} aria-hidden="true" />
        </Button>
        <form method="dialog"><DialogCloseButton /></form>
      </div>
    </header>
    <div className="door-stage">
      {!mock && <video ref={video} aria-label="Front-door live camera" autoPlay muted playsInline />}
      {!playing && <Video className="door-connecting" aria-hidden="true" size={60} />}
      {!mock && !playing && <img key={preview} alt="" src={preview} onError={event => { event.currentTarget.hidden = true; }} />}
      <span role="status" data-live={playing}>{mock ? 'Mock camera' : playing ? 'Live' : mode === 'rtc' && !retryCount.current ? 'Connecting…' : 'Reconnecting…'}</span>
    </div>
    {mode !== 'rtc' && !playing && <footer>
      <span>Live video interrupted</span>
      <Button variant="quiet" onClick={() => { retryCount.current = 0; setMode('rtc'); }}>Retry live feed</Button>
    </footer>}
    {children}
  </DialogPanel>;
}
