import qrcode from 'qrcode-generator';
import { useEffect, useMemo, useState } from 'react';
import { Select } from '../ui/Controls';

function editorCode(url: string) {
  const qr = qrcode(0, 'M');
  qr.addData(url);
  qr.make();
  const size = qr.getModuleCount();
  const modules: string[] = [];
  for (let row = 0; row < size; row++) {
    for (let col = 0; col < size; col++) {
      if (qr.isDark(row, col)) modules.push(`M${col + 4} ${row + 4}h1v1h-1z`);
    }
  }
  return { size: size + 8, path: modules.join('') };
}

export function PhoneEditorAccess() {
  const [addresses, setAddresses] = useState<string[]>();
  const [selected, setSelected] = useState('');
  const url = addresses?.includes(selected) ? selected : addresses?.[0];
  const code = useMemo(() => url ? editorCode(url) : undefined, [url]);

  useEffect(() => {
    const controller = new AbortController();
    async function load() {
      try {
        const response = await fetch('/api/ui-config', {
          signal: AbortSignal.any([controller.signal, AbortSignal.timeout(5000)]),
        });
        if (!response.ok) return;
        const { phoneEditor } = await response.json() as { phoneEditor?: string[] };
        if (!controller.signal.aborted) setAddresses(phoneEditor);
      } catch { /* The rest of Administration remains usable without setup information. */ }
    }
    void load();
    return () => controller.abort();
  }, []);

  if (!addresses) return null;
  return <>
    <h4>Phone editor</h4>
    {code && url ? <div className="phone-editor-access">
      <svg role="img" aria-label="Scan to open the Daylight phone editor" viewBox={`0 0 ${code.size} ${code.size}`} shapeRendering="crispEdges">
        <rect width={code.size} height={code.size} fill="#fff" />
        <path d={code.path} fill="#000" />
      </svg>
      <div>
        <p>Connect your phone to the same network, then scan to open the editor.</p>
        {addresses.length > 1 && <Select aria-label="Pi network address" value={url} onChange={(event) => setSelected(event.currentTarget.value)}>
          {addresses.map((address) => <option key={address} value={address}>{new URL(address).host}</option>)}
        </Select>}
        <a href={url}>{url}</a>
      </div>
    </div> : <p>Phone editing requires a LAN connection and an edit PIN. Enable LAN access and set the PIN in the Pi’s Daylight configuration.</p>}
  </>;
}
