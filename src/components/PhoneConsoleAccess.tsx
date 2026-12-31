import qrcode from 'qrcode-generator';
import { useMemo, useState } from 'react';
import { Select } from '../ui/Controls';

function qrCode(url: string) {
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

export function PhoneConsoleAccess({ addresses, view = 'manage', uploadKey }: {
  addresses?: string[];
  view?: 'manage' | 'video' | 'upload';
  uploadKey?: string;
}) {
  const [selected, setSelected] = useState('');
  const address = addresses?.includes(selected) ? selected : addresses?.[0];
  const url = useMemo(() => {
    if (!address) return;
    const link = new URL(address);
    link.searchParams.set('view', view);
    // Force a separate navigation from a regular Photos tab, including older upload pages.
    if (view === 'upload' && uploadKey?.startsWith('party-')) link.searchParams.set('party', '1');
    if (uploadKey) link.hash = uploadKey;
    return link.href;
  }, [address, view, uploadKey]);
  const code = useMemo(() => url ? qrCode(url) : undefined, [url]);
  const destination = view === 'upload' ? 'photo uploader' : view === 'video' ? 'video remote' : 'phone console';

  if (!addresses) return <p>Open Settings on the Pi wall to find the {destination} QR code.</p>;
  return <>
    {code && url ? <div className="phone-console-access">
      <svg role="img" aria-label={`Scan to open the Daylight ${destination}`} viewBox={`0 0 ${code.size} ${code.size}`} shapeRendering="crispEdges">
        <rect width={code.size} height={code.size} fill="#fff" />
        <path d={code.path} fill="#000" />
      </svg>
      <div>
        <p>Connect your phone to the same network, then scan to open the {destination}.</p>
        {addresses.length > 1 && <Select aria-label="Pi network address" value={address} onChange={(event) => setSelected(event.currentTarget.value)}>
          {addresses.map((entry) => <option key={entry} value={entry}>{new URL(entry).host}</option>)}
        </Select>}
        {view !== 'upload' && <a href={url}>{url}</a>}
      </div>
    </div> : <p>Phone access requires a LAN connection and an edit PIN. Enable LAN access and set the PIN in the Pi’s Daylight configuration.</p>}
  </>;
}
