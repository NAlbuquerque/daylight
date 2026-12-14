import { useRef, useState, type CSSProperties, type PointerEvent } from 'react';
import { boardGraphemes, isBoardMessage, type BoardFont } from './message';

const letterSelector = '[data-letter-start]';

function insertionAt(board: HTMLElement, x: number, y: number) {
  const rows = board.querySelectorAll<HTMLElement>('[data-line-end]');
  let closest: HTMLElement | undefined;
  let distance = Infinity;
  for (const row of rows) {
    const { top, bottom } = row.getBoundingClientRect();
    const gap = Math.max(top - y, y - bottom, 0);
    if (gap < distance) {
      closest = row;
      distance = gap;
    }
  }
  if (!closest) return;
  for (const letter of closest.querySelectorAll<HTMLElement>(letterSelector)) {
    const { left, width } = letter.getBoundingClientRect();
    if (x < left + width / 2) return Number(letter.dataset.letterStart);
  }
  return Number(closest.dataset.lineEnd);
}

export function BoardLetters({ message, font, caret, onSelect, onMove }: {
  message: string;
  font: BoardFont;
  caret?: number;
  onSelect?: (offset: number) => void;
  onMove?: (message: string, caret: number) => void;
}) {
  const drag = useRef<{ pointer: number; x: number; y: number; start: number; end: number; moving: boolean } | null>(null);
  const suppressClick = useRef(false);
  const [drop, setDrop] = useState<{ start: number; offset?: number; letter: string; touch: boolean } | null>(null);
  const lines = message.split('\n');
  // Narrow letters leave room for a taller face. Reserve full width for fallback symbols.
  const columns = Math.max(1, ...lines.map((line) => {
    const letters = Array.from(line.toUpperCase());
    if (font !== 'skinny') return letters.length;
    return letters.reduce((width, letter) => {
      if (/[MW@]/.test(letter)) return width + .58;
      if (/[A-Z0-9 ]/.test(letter)) return width + .43;
      return width + 1.15;
    }, 0);
  }));

  function targetAt(event: PointerEvent<HTMLDivElement>) {
    const board = event.currentTarget;
    const hit = document.elementFromPoint(event.clientX, event.clientY);
    if (hit && board.contains(hit)) return insertionAt(board, event.clientX, event.clientY);
  }

  function moveTo(offset: number) {
    if (!drag.current) return;
    const { start, end } = drag.current;
    if (offset >= start && offset <= end) return;
    const letter = message.slice(start, end);
    const remaining = message.slice(0, start) + message.slice(end);
    const destination = offset > end ? offset - letter.length : offset;
    const result = remaining.slice(0, destination) + letter + remaining.slice(destination);
    if (isBoardMessage(result)) return { message: result, caret: destination + letter.length };
  }

  function finish(event: PointerEvent<HTMLDivElement>, canceled = false) {
    const gesture = drag.current;
    if (gesture?.pointer !== event.pointerId) return;
    if (gesture.moving) {
      suppressClick.current = true;
      if (!canceled) {
        const offset = targetAt(event);
        const result = offset === undefined ? undefined : moveTo(offset);
        if (result) onMove?.(result.message, result.caret);
      }
    }
    drag.current = null;
    event.currentTarget.style.removeProperty('--drag-letter-x');
    event.currentTarget.style.removeProperty('--drag-letter-y');
    setDrop(null);
  }

  let lineStart = 0;
  return <div className="letter-board-felt" style={{ '--board-columns': columns, '--board-rows': lines.length } as CSSProperties}
    aria-hidden="true" data-direct-edit={!!onSelect}
    onPointerDown={(event) => {
      if (!onMove || !event.isPrimary || event.button !== 0 || drag.current) return;
      suppressClick.current = false;
      const letter = (event.target as Element).closest<HTMLElement>(letterSelector);
      if (!letter) return;
      drag.current = {
        pointer: event.pointerId, x: event.clientX, y: event.clientY, moving: false,
        start: Number(letter.dataset.letterStart), end: Number(letter.dataset.letterEnd),
      };
      event.currentTarget.setPointerCapture(event.pointerId);
    }}
    onPointerMove={(event) => {
      const gesture = drag.current;
      if (gesture?.pointer !== event.pointerId) return;
      if (!gesture.moving && Math.hypot(event.clientX - gesture.x, event.clientY - gesture.y) < 6) return;
      gesture.moving = true;
      const offset = targetAt(event);
      const available = offset !== undefined && moveTo(offset) ? offset : undefined;
      const board = event.currentTarget;
      const bounds = board.getBoundingClientRect();
      board.style.setProperty('--drag-letter-x', `${event.clientX - bounds.left}px`);
      board.style.setProperty('--drag-letter-y', `${event.clientY - bounds.top}px`);
      setDrop((previous) => previous?.offset === available && previous?.start === gesture.start
        ? previous : {
          start: gesture.start,
          offset: available,
          letter: message.slice(gesture.start, gesture.end),
          touch: event.pointerType === 'touch',
        });
    }}
    onPointerUp={(event) => finish(event)}
    onPointerCancel={(event) => finish(event, true)}
    onLostPointerCapture={(event) => finish(event, true)}
    onClick={(event) => {
      if (suppressClick.current) {
        suppressClick.current = false;
        return;
      }
      if (!onSelect) return;
      const offset = insertionAt(event.currentTarget, event.clientX, event.clientY);
      if (offset !== undefined) onSelect(offset);
    }}>
    {lines.map((line, row) => {
      const start = lineStart;
      const end = start + line.length;
      lineStart = end + 1;
      if (!onSelect) return <div className="letter-board-line" key={row}>{line || '\u00a0'}</div>;
      const cursor = drop ? drop.offset : caret;
      return <div className="letter-board-line" key={row} data-line-end={end}>
        {Array.from(boardGraphemes.segment(line), ({ segment, index }) => {
          const offset = start + index;
          return <span className="letter-board-letter" key={offset} data-letter-start={offset} data-letter-end={offset + segment.length}
            data-board-caret={offset === cursor} data-grabbed={drop?.start === offset}>{segment}</span>;
        })}
        <span className="letter-board-letter letter-board-line-end" data-board-caret={end === cursor} />
      </div>;
    })}
    {drop && <span className="letter-board-line letter-board-drag-letter" data-touch={drop.touch}>
      {drop.letter.trim() ? drop.letter : '␣'}
    </span>}
  </div>;
}
