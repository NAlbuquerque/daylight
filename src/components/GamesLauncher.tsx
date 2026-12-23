import { ArrowLeft, Gamepad2, Joystick } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Button, DialogCloseButton } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import { daylightGames, type DaylightGame } from './daylightGames';
import { RemotePlay } from './RemotePlay';
import { ShutdownControl } from './ShutdownControl';
import type { AdminControls } from './useAdminAccess';

export function GamesLauncher({ admin, current, onPlay, onOpenChange, initiallyOpen = false }: {
  admin?: AdminControls;
  current?: string;
  onPlay?: (game: DaylightGame) => void;
  onOpenChange?: (open: boolean) => void;
  initiallyOpen?: boolean;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  const [batocera, setBatocera] = useState(initiallyOpen);
  const TitleIcon = batocera ? Joystick : Gamepad2;
  const dialog = useRef<HTMLDialogElement>(null);
  const back = useRef<HTMLButtonElement>(null);
  const drive = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (open) dialog.current?.showModal();
    onOpenChange?.(open);
  }, [open, onOpenChange]);

  function selectDrive(selected: boolean) {
    setBatocera(selected);
    requestAnimationFrame(() => (selected ? back : drive).current?.focus());
  }

  return <>
    <Button variant={current ? 'soft' : 'quiet'} aria-current={current ? 'page' : undefined}
      aria-haspopup="dialog" onClick={() => setOpen(true)}>
      <Gamepad2 size={23} aria-hidden="true" />
      <span>Games</span>
    </Button>
    {open && createPortal(
      <DialogPanel ref={dialog} className="wall-app-picker games-launch-dialog" aria-labelledby="games-title"
        onClose={() => { setOpen(false); setBatocera(false); }}>
        <header>
          {batocera && <Button ref={back} variant="quiet" aria-label="Back to Games" onClick={() => selectDrive(false)}>
            <ArrowLeft aria-hidden="true" />
          </Button>}
          <h2 id="games-title">
            <TitleIcon size="1em" aria-hidden="true" />
            {batocera ? 'Batocera' : 'Games'}
          </h2>
          <form method="dialog"><DialogCloseButton /></form>
        </header>
        {batocera && admin ? <ShutdownControl admin={admin} closeGames={() => selectDrive(false)} /> : <>
          {onPlay && <>
            <h3>Daylight games</h3>
            <div className="wall-app-grid">
              {daylightGames.map(({ id, label, Icon }) => (
                <Button key={id} variant="quiet" aria-current={current === id ? 'page' : undefined}
                  onClick={() => { dialog.current?.close(); onPlay(id); }}>
                  <Icon size={36} aria-hidden="true" />
                  {label}
                </Button>
              ))}
            </div>
          </>}
          {admin && <>
            <h3>Play on the Pi</h3>
            <div className="wall-app-grid">
              <Button ref={drive} variant="soft" onClick={() => selectDrive(true)}>
                <Joystick size={36} aria-hidden="true" /> Batocera
              </Button>
              <RemotePlay admin={admin} disabled={false} launcher />
            </div>
          </>}
        </>}
      </DialogPanel>, document.body)}
  </>;
}
