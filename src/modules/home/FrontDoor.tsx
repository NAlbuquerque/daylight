import { Maximize2, Minimize2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button, DialogCloseButton } from '../../ui/Controls';
import { DialogPanel } from '../../ui/Panel';

const endpoint = '/api/home-assistant';
const startupTimeout = 28_000;
const stallTimeout = 18_000;
const reconnectDelay = 5000;

export function FrontDoor({ ringing, onClose }: { ringing: boolean; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const retryCount = useRef(0);
  const [maximized, setMaximized] = useState(false);
  const [playing, setPlaying] = useState(false);
  const [imageFailed, setImageFailed] = useState(false);
  const [snapshot, setSnapshot] = useState(false);
  const [frame, setFrame] = useState(0);
  useEffect(() => { dialog.current?.showModal(); }, []);
  useEffect(() => {
    const player = video.current;
    if (snapshot || !player) return;
    const source = endpoint + '?camera-feed=hls';
    let active = true;
    let destroy: (() => void) | undefined;
    const fail = () => {
      if (active) setSnapshot(true);
    };
    let lastTime = 0;
    let lastProgress = performance.now();
    const watchdog = window.setInterval(() => {
      const now = performance.now();
      if (player.currentTime !== lastTime) {
        lastTime = player.currentTime;
        lastProgress = now;
        retryCount.current = 0;
      } else if (now - lastProgress >= (lastTime > 0 ? stallTimeout : startupTimeout)) {
        fail();
      }
    }, 1000);
    const onPlaying = () => setPlaying(true);
    player.addEventListener('playing', onPlaying);
    player.addEventListener('error', fail);
    player.addEventListener('ended', fail);
    if (player.canPlayType('application/vnd.apple.mpegurl')) {
      player.src = source;
    } else {
      void import('hls.js').then(({ default: Hls }) => {
        if (!active) return;
        if (!Hls.isSupported()) {
          fail();
          return;
        }
        const hls = new Hls({ lowLatencyMode: false });
        destroy = () => hls.destroy();
        hls.on(Hls.Events.ERROR, (_, data) => { if (data.fatal) fail(); });
        hls.loadSource(source);
        hls.attachMedia(player);
      }).catch(fail);
    }
    return () => {
      active = false;
      window.clearInterval(watchdog);
      player.removeEventListener('playing', onPlaying);
      player.removeEventListener('error', fail);
      player.removeEventListener('ended', fail);
      destroy?.();
      player.removeAttribute('src');
      player.load();
    };
  }, [snapshot]);
  useEffect(() => {
    if (!snapshot) return;
    const timer = window.setInterval(() => setFrame((current) => current + 1), 2500);
    const delay = Math.min(reconnectDelay * 2 ** retryCount.current, 30_000);
    const retry = window.setTimeout(() => {
      retryCount.current += 1;
      setPlaying(false);
      setSnapshot(false);
    }, delay);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(retry);
    };
  }, [snapshot]);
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
    {snapshot
      ? <img alt="Front-door camera snapshot" src={endpoint + `?camera-feed=snapshot&frame=${frame}`}
          onLoad={() => setImageFailed(false)} onError={() => setImageFailed(true)} />
      : <video ref={video} aria-label="Front-door live camera" autoPlay muted playsInline />}
    {!snapshot && !playing && <p role="status">Connecting to the live camera…</p>}
    {snapshot && <footer>
      <span role="status">{imageFailed ? 'Camera unavailable' : 'Live video interrupted. Reconnecting…'}</span>
      <Button variant="quiet" onClick={() => { retryCount.current = 0; setPlaying(false); setSnapshot(false); }}>Retry live feed</Button>
    </footer>}
  </DialogPanel>;
}
