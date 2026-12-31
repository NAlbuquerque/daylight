import { ChevronLeft, ChevronRight, CornerDownLeft, Delete } from 'lucide-react';
import { Button } from './Controls';
import './touch-keyboard.css';

const keyboardRows = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM!?'];

const symbolRows = ['☺☻☹♡♥☆★☀☾☁', '♪♫♬♩←↑→↓↔↕', '@#$%&*+-=/', '.,:;()“”’_'];

export function TouchKeyboard({ symbols, setSymbols, naming, moveCursor, typeKey }: {
  symbols: boolean;
  setSymbols: (value: boolean) => void;
  naming: boolean;
  moveCursor: (direction: 'left' | 'right') => void;
  typeKey: (letter: string) => void;
}) {
  return (
    <div className="letter-board-keyboard" role="group" aria-label="Touch keyboard"
      onMouseDown={(event) => event.preventDefault()}>
      {(symbols ? symbolRows : keyboardRows).map((row) => <div key={row} className="letter-board-key-row">
        {Array.from(row, (letter) => <Button key={letter} onClick={() => typeKey(letter)}>{letter}</Button>)}
      </div>)}
      <div className="letter-board-key-row letter-board-key-actions">
        <Button aria-label={symbols ? 'Show letters' : 'Show symbols'} onClick={() => setSymbols(!symbols)}>
          {symbols ? 'ABC' : '☺♪'}
        </Button>
        <Button aria-label="Move cursor left" onClick={() => moveCursor('left')}><ChevronLeft aria-hidden="true" /></Button>
        <Button aria-label="Move cursor right" onClick={() => moveCursor('right')}><ChevronRight aria-hidden="true" /></Button>
        <Button className="letter-board-space" onClick={() => typeKey(' ')}>Space</Button>
        <Button disabled={naming} aria-label="New line" onClick={() => typeKey('\n')}><CornerDownLeft aria-hidden="true" /></Button>
        <Button aria-label="Backspace" onClick={() => typeKey('')}><Delete aria-hidden="true" /></Button>
      </div>
    </div>
  );
}
