import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Wifi } from 'lucide-react';
import { guestWifiEndpoint, type WifiSettings, type WifiCode } from '../domain/guestWifi';
import { Button, Input } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import type { AdminControls } from './useAdminAccess';
import './guest-wifi.css';

async function qrImage(rows: string[]) {
  const canvas = document.createElement('canvas');
  const scale = 16;
  canvas.width = canvas.height = (rows.length + 8) * scale;
  const ctx = canvas.getContext('2d')!;
  ctx.fillStyle = 'white';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = 'black';
  rows.forEach((row, y) => [...row].forEach((bit, x) => {
    if (bit === '1') ctx.fillRect((x + 4) * scale, (y + 4) * scale, scale, scale);
  }));
  const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => value ? resolve(value) : reject()));
  return new File([blob], 'Guest-WiFi.png', { type: 'image/png' });
}

function WifiDialog({ wall, close }: { wall: boolean; close: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [code, setCode] = useState<{ ssid: string; url: string; file: File }>();
  const [error, setError] = useState('');
  useEffect(() => {
    const element = dialog.current!;
    element.showModal();
    const timer = setTimeout(() => element.close(), 60000);
    const controller = new AbortController();
    let url = '';
    async function load() {
      const response = await fetch(guestWifiEndpoint, {
        method: 'POST', headers: wall ? { 'X-Party-Wall': '1' } : {}, signal: controller.signal,
      });
      if (!response.ok) throw new Error();
      const { ssid, rows }: WifiCode = await response.json();
      const file = await qrImage(rows);
      if (controller.signal.aborted) return;
      url = URL.createObjectURL(file);
      setCode({ ssid, url, file });
    }
    void load().catch(() => {
      if (!controller.signal.aborted) setError('Wi-Fi code unavailable. Check Guest Wi-Fi settings.');
    });
    return () => {
      controller.abort();
      clearTimeout(timer);
      if (url) URL.revokeObjectURL(url);
    };
  }, [wall]);

  async function share(file: File) {
    try { await navigator.share({ files: [file] }); }
    catch (reason) {
      if (!(reason instanceof Error && reason.name === 'AbortError')) setError('Could not share. Save the image and share it from Files.');
    }
  }
  return createPortal(<DialogPanel ref={dialog} className="wifi-code" data-wall={wall} aria-label="Join Wi-Fi" onClose={event => {
    event.stopPropagation();
    close();
  }}>
    {code ? <>
      <h2>{code.ssid}</h2>
      <p>Scan with your camera, then tap Join.</p>
      <img src={code.url} alt="Wi-Fi network QR code" />
      {wall ? <p>Once connected, scan the photo wall code.</p> : <>
        <p>Anyone with this image can join. On iPhone, touch and hold the image for sharing options.</p>
        {navigator.canShare?.({ files: [code.file] }) &&
          <Button variant="primary" onClick={() => void share(code.file)}>Share Wi-Fi QR</Button>}
        <a href={code.url} download={code.file.name}>Save QR image</a>
      </>}
    </> : !error && <p>Opening Wi-Fi code…</p>}
    {error && <p role="alert">{error}</p>}
    <Button onClick={() => dialog.current?.close()}>Close Wi-Fi code</Button>
  </DialogPanel>, document.body);
}

export function WifiCodeButton({ wall = false }: { wall?: boolean }) {
  const [open, setOpen] = useState(false);
  return <>
    <Button onClick={() => setOpen(true)}><Wifi size={20} aria-hidden />{wall ? 'Join Wi-Fi' : 'Show Wi-Fi QR'}</Button>
    {open && <WifiDialog wall={wall} close={() => setOpen(false)} />}
  </>;
}

export function GuestWifiSettings({ admin }: { admin: AdminControls }) {
  if (!admin.configured) return <p>Set an edit PIN on the Pi to configure Guest Wi-Fi.</p>;
  if (!admin.unlocked) return <Button onClick={() => admin.requestUnlock()}>Unlock Guest Wi-Fi</Button>;
  return <WifiEditor />;
}

function WifiEditor() {
  const [saved, setSaved] = useState<WifiSettings>();
  const [ssid, setSsid] = useState('');
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [forget, setForget] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  function reset(data: WifiSettings) {
    setSaved(data);
    setSsid(data.ssid);
    setVisible(data.showOnWall);
    setPassword('');
    setForget(false);
    setError('');
  }
  async function load(signal?: AbortSignal) {
    try {
      const response = await fetch(guestWifiEndpoint, { signal });
      if (!response.ok) throw new Error();
      const data = await response.json();
      if (!signal?.aborted) reset(data);
    } catch {
      if (!signal?.aborted) setError('Unlock Daylight and reload Guest Wi-Fi settings.');
    }
  }
  useEffect(() => {
    const controller = new AbortController();
    void load(controller.signal);
    return () => controller.abort();
  }, []);
  async function apply(remove = false) {
    setBusy(true);
    setMessage('');
    try {
      const response = await fetch(guestWifiEndpoint, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ revision: saved?.revision, ...(remove ? { action: 'forget' } : { ssid, password, showOnWall: visible }) }),
      });
      const data = await response.json();
      if (!response.ok) return setError(data.error || 'Cannot save settings.');
      reset(data);
      setMessage(remove ? 'Network forgotten.' : 'Guest Wi-Fi saved.');
    } catch { setError('Cannot reach Daylight. Try again.'); }
    finally { setBusy(false); }
  }
  const changed = ssid !== saved?.ssid || !!password || visible !== saved?.showOnWall;
  return <div className="wifi-settings">
    <p>Use a WPA personal network that can reach Daylight. This only creates a QR code and leaves the Pi’s connection unchanged.</p>
    {saved && <fieldset disabled={busy} onChange={() => setMessage('')}>
      <label>Network name (SSID)<Input autoCapitalize="none" autoCorrect="off" spellCheck={false} autoComplete="off" value={ssid} onChange={e => setSsid(e.target.value)} /></label>
      <label>Password<Input type="password" autoComplete="new-password" value={password} onChange={e => setPassword(e.target.value)}
        placeholder={saved.ssid && ssid === saved.ssid ? 'Leave blank to keep password' : 'Wi-Fi password'} /></label>
      <label><Input type="checkbox" checked={visible} onChange={e => setVisible(e.target.checked)} /> Show Join Wi-Fi on the party wall</label>
      <p>The Pi saves a QR code containing the password. Anyone who scans it can join. Configure over a trusted connection.</p>
      <div>
        <Button variant="primary" disabled={!changed} onClick={() => void apply()}>Apply</Button>
        {saved.ssid && !changed && <WifiCodeButton key={saved.revision} />}
        {saved.ssid && (forget ? <>
          <Button onClick={() => void apply(true)}>Confirm forget</Button>
          <Button onClick={() => setForget(false)}>Cancel</Button>
        </> : <Button variant="quiet" onClick={() => setForget(true)}>Forget network</Button>)}
      </div>
    </fieldset>}
    {message && <p role="status">{message}</p>}
    {error && <><p role="alert">{error}</p><Button disabled={busy} onClick={() => void load()}>Reload settings</Button></>}
  </div>;
}
