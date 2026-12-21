import { useEffect, useState } from 'react';
import type { WallAudio } from '../domain/wallAudio';
import { Button } from '../ui/Controls';
import { TensionSlider } from '../ui/TensionSlider';
import type { AdminControls } from './useAdminAccess';

export function WallAudioControl({ admin }: { admin: AdminControls }) {
  const [request, setRequest] = useState({ command: 'read' });
  const [state, setState] = useState<WallAudio>();
  const [preview, setPreview] = useState<number>();
  const [busy, setBusy] = useState(true);
  const [locked, setLocked] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    const controller = new AbortController();
    async function send() {
      setBusy(true);
      setError('');
      try {
        const response = await fetch('/api/wall-audio?command=' + encodeURIComponent(request.command), {
          method: 'POST', signal: AbortSignal.any([controller.signal, AbortSignal.timeout(25000)]),
        });
        if (response.status === 401) {
          setLocked(true);
          setState(undefined);
          return;
        }
        const result: WallAudio = await response.json();
        if (controller.signal.aborted) return;
        setLocked(false);
        setState(response.ok ? result : undefined);
        setError(result.error ?? (response.ok ? '' : 'Refresh to check the Pi.'));
      } catch {
        if (!controller.signal.aborted) {
          setState(undefined);
          setError('Could not reach the Pi audio controls. Check the kiosk launcher and refresh.');
        }
      } finally {
        if (!controller.signal.aborted) {
          setPreview(undefined);
          setBusy(false);
        }
      }
    }
    void send();
    return () => controller.abort();
  }, [request]);

  const { audio, devices } = state ?? {};
  const refresh = () => setRequest({ command: 'read' });
  return <div className="admin-settings">
    {locked && <Button disabled={busy} onClick={() => admin.authorize(refresh, true)}>Unlock sound controls</Button>}
    {state && <>
      <h4>System volume</h4>
      {audio ? <>
        <span>Pi default output · {preview ?? audio.volume}%{audio.muted && ' · Muted'}</span>
        <TensionSlider label="System volume" disabled={busy} value={Math.min(100, preview ?? audio.volume)}
          onPreview={setPreview} onCommit={level => setRequest({ command: 'volume=' + level })} />
        <Button disabled={busy} onClick={() => setRequest({ command: audio.muted ? 'unmute' : 'mute' })}>
          {audio.muted ? 'Unmute' : 'Mute'}
        </Button>
      </> : <p>No system audio output available.</p>}
      <h4>Paired Bluetooth devices</h4>
      {!devices ? <p>Bluetooth is unavailable.</p> : !devices.length ? <p>Pair a device on the Pi desktop first.</p> :
        devices.map(device => <div className="wall-audio-device" key={device.address}>
          <span>{device.name}</span>
          {device.connected ? <strong>Connected</strong> :
            <Button disabled={busy} aria-label={'Reconnect ' + device.name}
              onClick={() => setRequest({ command: 'connect=' + device.address })}>Reconnect</Button>}
        </div>)}
    </>}
    {busy && <p role="status">{request.command.startsWith('connect=') ? 'Connecting…' : 'Checking the Pi…'}</p>}
    {error && <p role="alert">{error}</p>}
    {!locked && !busy && <Button onClick={refresh}>Refresh</Button>}
  </div>;
}
