import { Volume2, VolumeX } from 'lucide-react';
import { useCallback, useState } from 'react';
import { TensionSlider } from '../../ui/TensionSlider';
import { Button } from '../../ui/Controls';
import type { SonosControls } from './types';

export function GroupVolume({ volume, pending, send, muteButton, muted, room }: Pick<SonosControls, 'pending' | 'send'> & {
  volume: number; muteButton?: boolean; muted?: boolean; room?: { id: string; name: string };
}) {
  const roomId = room?.id;
  const [draft, setDraft] = useState<number>();
  const level = draft ?? volume;

  const commit = useCallback((next: number) => {
    if (next === volume) {
      setDraft(undefined);
      return;
    }
    void send(roomId ? { volume: next, room: roomId } : { volume: next }).finally(() => setDraft(undefined));
  }, [roomId, send, volume]);

  return (
    <div className="sonos-volume">
      {muteButton && muted !== undefined ? (
        <Button shape="circle" className="sonos-fader-mute" variant="quiet" aria-label="Mute group" aria-pressed={muted}
          disabled={pending} onClick={() => void send({ mute: !muted })}>
          {muted ? <VolumeX size={20} aria-hidden="true" /> : <Volume2 size={20} aria-hidden="true" />}
        </Button>
      ) : level === 0 ? <VolumeX size={18} aria-hidden="true" /> : <Volume2 size={18} aria-hidden="true" />}
      <TensionSlider label={room ? room.name + ' volume' : 'Group volume'} value={level} disabled={pending}
        contrast={!room} showValue={!room} onPreview={setDraft} onCommit={commit} />
      {room && <span className="sonos-volume-level" aria-hidden="true">{level}%</span>}
    </div>
  );
}
