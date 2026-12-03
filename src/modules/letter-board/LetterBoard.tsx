import { Pencil } from 'lucide-react';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { Button, Select, Textarea } from '../../ui/Controls';
import { boardLineLength, boardLineLimit, isBoardMessage, type BoardStyle } from './message';
import './letter-board.css';

const trayLetters = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?♥★');

export function LetterBoard({ as: Container = 'main', message, style = 'felt', canEdit, onChange, onClose, status }: {
  as?: 'main' | 'section';
  message: string;
  style?: BoardStyle;
  canEdit: boolean;
  onChange: (message: string, style: BoardStyle) => void;
  onClose?: () => void;
  status?: ReactNode;
}) {
  const [editing, setEditing] = useState<string | null>(null);
  const [draftStyle, setDraftStyle] = useState<BoardStyle>(style);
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
    <Container className="letter-board-view" data-editing={isEditing} data-board-style={isEditing ? draftStyle : style} aria-label="Letter board">
      <figure className="letter-board-frame" aria-label={lines.join(' ').trim() || 'Blank letter board'}>
        <span className="letter-board-rail rail-top" aria-hidden="true" />
        <span className="letter-board-rail rail-right" aria-hidden="true" />
        <span className="letter-board-rail rail-bottom" aria-hidden="true" />
        <span className="letter-board-rail rail-left" aria-hidden="true" />
        <div className="letter-board-felt" style={{ '--board-columns': columns, '--board-rows': lines.length } as CSSProperties} aria-hidden="true">
          {lines.map((line, index) => <div className="letter-board-line" key={index}>{line || '\u00a0'}</div>)}
        </div>
        {!isEditing && (
          <Button shape="circle" className="letter-board-edit" aria-label="Edit message" title="Edit message"
            disabled={!canEdit} onClick={() => { setDraftStyle(style); setEditing(message); }}>
            <Pencil size={18} aria-hidden="true" />
          </Button>
        )}
      </figure>
      {isEditing ? (
        <form className="letter-board-editor" onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          if (editing !== message || draftStyle !== style) onChange(editing, draftStyle);
          setEditing(null);
        }}>
          <label className="letter-board-style">
            Board style
            <Select value={draftStyle} onChange={(event) => setDraftStyle(event.currentTarget.value === 'chalkboard' ? 'chalkboard' : 'felt')}>
              <option value="felt">Felt letter board</option>
              <option value="chalkboard">Chalkboard</option>
            </Select>
          </label>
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
      ) : onClose ? (
        <footer className="letter-board-actions">
          <Button variant="quiet" onClick={onClose}>Dashboard</Button>
        </footer>
      ) : null}
      {isEditing ? null : status}
    </Container>
  );
}
