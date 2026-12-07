import { useEffect, useRef, useState } from 'react';
import { isYouTubeVideoId } from '../domain/youtube';
import { Button } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import './wall-video.css';

export function WallVideo({ blocked }: { blocked: boolean }) {
  const [video, setVideo] = useState<{ id: string; sequence: number }>();
  useEffect(() => {
    if (!['localhost', '127.0.0.1', '[::1]'].includes(window.location.hostname) || !window.EventSource) return;
    let stream: EventSource | undefined;
    function sync() {
      if (document.hidden) {
        stream?.close();
        stream = undefined;
      } else if (!stream) {
        stream = new EventSource('/api/wall-video');
        stream.onmessage = ({ data }) => {
          if (typeof data === 'string' && isYouTubeVideoId(data)) {
            setVideo((current) => ({ id: data, sequence: (current?.sequence ?? 0) + 1 }));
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

  return video && !blocked ? <VideoDialog video={video} close={() => setVideo(undefined)} /> : null;
}

function VideoDialog({ video, close }: { video: { id: string; sequence: number }; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { dialog.current?.showModal(); }, []);

  return <DialogPanel ref={dialog} className="wall-video" data-maximized="true" aria-label="YouTube video"
    onCancel={(event) => { event.preventDefault(); close(); }}>
    <header>
      <Button onClick={close} autoFocus>Close video</Button>
    </header>
    <div className="wall-video-stage">
      <iframe key={video.sequence} src={`https://www.youtube.com/embed/${video.id}?autoplay=1&playsinline=1`}
        title="YouTube video player" allow="autoplay; encrypted-media; fullscreen"
        allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />
    </div>
  </DialogPanel>;
}
