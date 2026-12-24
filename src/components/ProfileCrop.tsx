import { dismissDialog } from '../ui/dismissDialog';
import { useEffect, useRef, useState } from 'react';
import { decodePhoto } from '../lib/preparePhoto';
import { Button } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import { Skeleton } from '../ui/Skeleton';
import { photoCrop, type Crop } from './photoCrop';

function draw(canvas: HTMLCanvasElement, image: ImageBitmap, crop: Crop) {
  const { x, y, size } = photoCrop(image, crop);
  const context = canvas.getContext('2d', { alpha: false });
  if (!context) throw new Error();
  context.imageSmoothingQuality = 'high';
  context.drawImage(image, x - size / 2, y - size / 2, size, size, 0, 0, canvas.width, canvas.height);
}

export function ProfileCrop({ file, finish }: { file: File; finish: (photo?: string) => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLCanvasElement>(null);
  const drag = useRef<{ id: number; x: number; y: number } | null>(null);
  const [image, setImage] = useState<ImageBitmap>();
  const [crop, setCrop] = useState<Crop>({ x: 0, y: 0, zoom: 1 });
  const [error, setError] = useState('');

  useEffect(() => {
    dialog.current?.showModal();
    let disposed = false;
    let bitmap: ImageBitmap | undefined;
    void decodePhoto(file).then(result => {
      if (disposed) return result.close();
      bitmap = result;
      setCrop({ x: result.width / 2, y: result.height / 2, zoom: 1 });
      setImage(result);
    }).catch(() => setError('Choose a readable photo under 30 MB.'));
    return () => { disposed = true; bitmap?.close(); };
  }, [file]);

  useEffect(() => {
    if (image && preview.current) {
      try { draw(preview.current, image, crop); }
      catch { setError('Photo processing is unavailable.'); }
    }
  }, [image, crop]);

  function move(dx: number, dy: number) {
    if (!image) return;
    setCrop(previous => {
      const { x, y, size } = photoCrop(image, previous);
      return { x: x - dx * size, y: y - dy * size, zoom: previous.zoom };
    });
  }

  function save() {
    if (!image) return;
    try {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 96;
      draw(canvas, image, crop);
      finish(canvas.toDataURL('image/jpeg', 0.82));
    } catch {
      setError('Could not create this thumbnail. Try a different photo.');
    }
  }

  return <DialogPanel ref={dialog} className="profile-crop" aria-labelledby="crop-heading" onClose={() => finish()}>
    <h2 id="crop-heading">Adjust photo</h2>
    {error ? <p role="alert">{error}</p> : image ? <>
      <p id="crop-help">Drag the photo or use the arrow keys to center the face.</p>
      <canvas ref={preview} width={512} height={512} tabIndex={0} aria-label="Photo position" aria-describedby="crop-help"
        onPointerDown={event => {
          if (!event.isPrimary) return;
          event.currentTarget.setPointerCapture(event.pointerId);
          drag.current = { id: event.pointerId, x: event.clientX, y: event.clientY };
        }}
        onLostPointerCapture={() => { drag.current = null; }}
        onPointerMove={event => {
          const start = drag.current;
          if (!start || start.id !== event.pointerId) return;
          const width = event.currentTarget.getBoundingClientRect().width;
          move((event.clientX - start.x) / width, (event.clientY - start.y) / width);
          start.x = event.clientX;
          start.y = event.clientY;
        }}
        onKeyDown={event => {
          const direction = new Map([['ArrowLeft', [-1, 0]], ['ArrowRight', [1, 0]], ['ArrowUp', [0, -1]], ['ArrowDown', [0, 1]]]).get(event.key);
          if (!direction) return;
          event.preventDefault();
          move(direction[0] / 40, direction[1] / 40);
        }} />
      <label>Zoom
        <input type="range" min={1} max={6} step={0.05} value={crop.zoom}
          onChange={event => {
            const zoom = event.currentTarget.valueAsNumber;
            const { x, y } = photoCrop(image, crop);
            setCrop({ x, y, zoom });
          }} />
        <output>{crop.zoom.toFixed(2)}×</output>
      </label>
    </> : <Skeleton label="Opening photo" />}
    <div className="phone-console-actions">
      <Button onClick={() => dismissDialog(dialog.current)}>Cancel</Button>
      <Button variant="primary" disabled={!image || !!error} onClick={save}>Use photo</Button>
    </div>
  </DialogPanel>;
}
