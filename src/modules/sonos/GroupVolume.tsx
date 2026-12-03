import { Volume2, VolumeX } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../../ui/Controls';
import type { SonosControls } from './types';

export function GroupVolume({ volume, pending, send, vertical, muted, room }: Pick<SonosControls, 'pending' | 'send'> & {
  volume: number; vertical?: boolean; muted?: boolean; room?: { id: string; name: string };
}) {
  const roomId = room?.id;
  const slider = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<number>();
  const level = draft ?? volume;

  useEffect(() => {
    const input = slider.current;
    if (!input) return;
    // Native change fires when a range drag is committed, and on keyboard adjustments.
    function commit(event: Event) {
      const next = (event.currentTarget as HTMLInputElement).valueAsNumber;
      if (next === volume) {
        setDraft(undefined);
        return;
      }
      void send(roomId ? { volume: next, room: roomId } : { volume: next }).finally(() => setDraft(undefined));
    }
    input.addEventListener('change', commit);
    return () => input.removeEventListener('change', commit);
  }, [roomId, send, volume]);

  return (
    <div className="sonos-volume">
      {vertical && muted !== undefined ? (
        <Button shape="circle" className="sonos-fader-mute" variant="quiet" aria-label="Mute group" aria-pressed={muted}
          disabled={pending} onClick={() => void send({ mute: !muted })}>
          {muted ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
        </Button>
      ) : level === 0 ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
      <input ref={slider} type="range" min={0} max={100} value={level} disabled={pending}
        aria-label={room ? room.name + ' volume' : 'Group volume'} aria-orientation={vertical ? 'vertical' : undefined} aria-valuetext={`${level}%`}
        onInput={(event) => setDraft(event.currentTarget.valueAsNumber)}
        onPointerCancel={() => setDraft(undefined)} />
      <span className="sonos-volume-level" aria-hidden="true">{level}%</span>
    </div>
  );
}
