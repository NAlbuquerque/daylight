import { useState, type CSSProperties, type ReactNode } from 'react';
import { Button, Textarea } from '../../ui/Controls';
import { boardLineLength, boardLineLimit, isBoardMessage } from './message';
import './letter-board.css';

const trayLetters = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?♥★');

export function LetterBoard({ as: Container = 'main', message, canEdit, onChange, onClose, status }: {
  as?: 'main' | 'section';
  message: string;
  canEdit: boolean;
  onChange: (message: string) => void;
  onClose?: () => void;
  status?: ReactNode;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const isEditing = editing !== null;
  const valid = editing !== null && isBoardMessage(editing);
  const lines = (valid ? editing : message).trim().split('\n');
  const columns = Math.max(1, ...lines.map((line) => Array.from(line.toUpperCase()).length));

  function append(character: string) {
    setEditing((current) => {
      if (current === null) return current;
      const next = current + character;
      return isBoardMessage(next) ? next : current;
    });
  }

  return (
    <Container className="letter-board-view" data-editing={isEditing} aria-label="Letter board">
      <figure className="letter-board-frame" aria-label={lines.join(' ').trim() || 'Blank letter board'}>
        <span className="letter-board-rail rail-top" aria-hidden="true" />
        <span className="letter-board-rail rail-right" aria-hidden="true" />
        <span className="letter-board-rail rail-bottom" aria-hidden="true" />
        <span className="letter-board-rail rail-left" aria-hidden="true" />
        <div className="letter-board-felt" style={{ '--board-columns': columns } as CSSProperties} aria-hidden="true">
          {lines.map((line, index) => <div className="letter-board-line" key={index}>{line || '\u00a0'}</div>)}
        </div>
      </figure>
      {isEditing ? (
        <form className="letter-board-editor" onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          if (editing !== message) onChange(editing);
          setEditing(null);
        }}>
          <label htmlFor="letter-board-message">Board message</label>
          <Textarea id="letter-board-message" value={editing} rows={4}
            aria-describedby="letter-board-limit" aria-invalid={!valid}
            onChange={(event) => setEditing(event.currentTarget.value)} />
          <small id="letter-board-limit">
            {valid ? `Up to ${boardLineLimit} lines, ${boardLineLength} characters each.`
              : `Use no more than ${boardLineLimit} lines and ${boardLineLength} characters per line.`}
          </small>
          <details className="letter-board-tray">
            <summary>Letter tray</summary>
            <div className="letter-board-keys">
              {trayLetters.map((letter) => <Button key={letter} onClick={() => append(letter)}>{letter}</Button>)}
            </div>
            <div className="letter-board-actions">
              <Button onClick={() => append(' ')}>Space</Button>
              <Button onClick={() => append('\n')}>New line</Button>
              <Button onClick={() => setEditing(Array.from(editing).slice(0, -1).join(''))}>Erase last</Button>
            </div>
          </details>
          <div className="letter-board-actions">
            <Button onClick={() => setEditing(null)}>Cancel</Button>
            <Button variant="primary" type="submit" disabled={!valid}>Done</Button>
          </div>
        </form>
      ) : (
        <footer className="letter-board-actions">
          {onClose ? <Button variant="quiet" onClick={onClose}>Dashboard</Button> : null}
          <Button disabled={!canEdit} onClick={() => setEditing(message)}>Edit message</Button>
        </footer>
      )}
      {isEditing ? null : status}
    </Container>
  );
}
