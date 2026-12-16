import { useRef, useState, type PointerEvent } from 'react';
import { Button } from '../ui/Controls';

export function TouchTest() {
  const contacts = useRef(new Map<number, HTMLSpanElement>());
  const [peak, setPeak] = useState(0);
  const [input, setInput] = useState('Waiting for input');

  function move(event: PointerEvent) {
    const marker = contacts.current.get(event.pointerId);
    if (marker) marker.style.transform = `translate3d(${event.clientX}px, ${event.clientY}px, 0) translate(-50%, -50%)`;
  }

  function start(event: PointerEvent<HTMLElement>) {
    if (event.button !== 0 || contacts.current.has(event.pointerId)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    const marker = document.createElement('span');
    marker.dataset.input = event.pointerType;
    marker.style.cssText = 'position:fixed;top:0;left:0;width:88px;height:88px;border:5px solid var(--accent);border-radius:50%;pointer-events:none';
    event.currentTarget.append(marker);
    contacts.current.set(event.pointerId, marker);
    move(event);
    setInput(event.pointerType || 'Unknown');
    const touches = [...contacts.current.values()].filter(item => item.dataset.input === 'touch').length;
    setPeak(previous => Math.max(previous, touches));
  }

  function end(event: PointerEvent) {
    contacts.current.get(event.pointerId)?.remove();
    contacts.current.delete(event.pointerId);
  }

  return <main style={{ textAlign: 'center', padding: 16 }}>
    <h1>Touch test</h1>
    <p>Drag two fingers together inside the box. Each finger should have its own ring.</p>
    <p>Last input · {input} · Peak simultaneous touches · {peak}</p>
    <div style={{ height: '55dvh', background: 'var(--surface-muted)', border: '2px solid var(--line)', touchAction: 'none', marginBottom: 16 }}
      data-wall-swipe="local" onContextMenu={event => event.preventDefault()}
      onPointerDown={start} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end} />
    <Button onClick={() => location.assign('/')}>Back to Dashboard</Button>
  </main>;
}
