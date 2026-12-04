import { CornerDownLeft, Delete, Pencil } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Button, Input, Select, Textarea } from '../../ui/Controls';
import { boardBorderWidth, boardFinishes, boardFontSize, boardLineLength, boardLineLimit, isBoardMessage, type BoardSettings } from './message';
import '@fontsource/nunito/700.css';
import '@fontsource/kalam/700.css';
import './letter-board.css';

const keyboardRows = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM!?'];

const finishLabels = { original: 'Match board style', natural: 'Natural wood', dark: 'Dark wood', black: 'Black' };

export function LetterBoard({ as: Container = 'main', settings, canEdit, onChange, onClose, status }: {
  as?: 'main' | 'section';
  settings: BoardSettings;
  canEdit: boolean;
  onChange: (settings: BoardSettings) => void;
  onClose?: () => void;
  status?: ReactNode;
}) {
  const editorId = useId();
  const messageField = useRef<HTMLTextAreaElement>(null);
  const [draft, setDraft] = useState<BoardSettings | null>(null);
  const pendingCursor = useRef<number | null>(null);
  useLayoutEffect(() => {
    const cursor = pendingCursor.current;
    if (cursor === null) return;
    pendingCursor.current = null;
    messageField.current?.setSelectionRange(cursor, cursor);
  }, [draft]);
  const isEditing = draft !== null;
  const valid = draft !== null && isBoardMessage(draft.message);
  const appearance = draft ?? settings;
  const style = appearance.style ?? 'felt';
  const fontSize = appearance.fontSize ?? boardFontSize.defaultValue;
  const borderWidth = appearance.borderWidth ?? boardBorderWidth.defaultValue;
  const borderFinish = appearance.borderFinish ?? 'original';
  const lines = (valid ? draft.message : settings.message).trim().split('\n');
  const columns = Math.max(1, ...lines.map((line) => Array.from(line.toUpperCase()).length));

  function typeOnBoard(character: string) {
    const field = messageField.current;
    if (!draft || !field) return;
    const { selectionStart, selectionEnd } = field;
    const before = draft.message.slice(0, selectionStart);
    const deletingPrevious = character === '' && selectionStart === selectionEnd;
    const prefix = deletingPrevious ? Array.from(before).slice(0, -1).join('') : before;
    const message = prefix + character + draft.message.slice(selectionEnd);
    if (!isBoardMessage(message)) return;
    pendingCursor.current = prefix.length + character.length;
    setDraft({ ...draft, message });
  }

  return (
    <Container className="letter-board-view" data-editing={isEditing} data-board-style={style} data-board-finish={borderFinish} aria-label="Letter board">
      {isEditing && <header className="letter-board-editor-header">
        <h1>Edit Letter Board</h1>
        <div className="letter-board-actions">
          <Button onClick={() => setDraft(null)}>Cancel</Button>
          <Button variant="primary" type="submit" form={editorId} disabled={!valid}>Done</Button>
        </div>
      </header>}
      <figure className="letter-board-frame" style={{
          '--board-font-scale': fontSize / 100,
          '--board-frame-scale': borderWidth / 100,
        } as CSSProperties} aria-label={lines.join(' ').trim() || 'Blank letter board'}>
        <div className="letter-board-face">
          <span className="letter-board-rail rail-top" aria-hidden="true" />
          <span className="letter-board-rail rail-right" aria-hidden="true" />
          <span className="letter-board-rail rail-bottom" aria-hidden="true" />
          <span className="letter-board-rail rail-left" aria-hidden="true" />
          <div className="letter-board-felt" style={{ '--board-columns': columns, '--board-rows': lines.length } as CSSProperties} aria-hidden="true">
            {lines.map((line, index) => <div className="letter-board-line" key={index}>{line || '\u00a0'}</div>)}
          </div>
          {!isEditing && (
            <Button shape="circle" className="letter-board-edit" aria-label="Edit letter board" title="Edit letter board"
              disabled={!canEdit} onClick={() => setDraft(settings)}>
              <Pencil size={18} aria-hidden="true" />
            </Button>
          )}
        </div>
      </figure>
      {isEditing ? (
        <form id={editorId} className="letter-board-editor" onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          if (draft.message !== settings.message || style !== (settings.style ?? 'felt')
            || fontSize !== (settings.fontSize ?? boardFontSize.defaultValue)
            || borderWidth !== (settings.borderWidth ?? boardBorderWidth.defaultValue)
            || borderFinish !== (settings.borderFinish ?? 'original')) onChange(draft);
          setDraft(null);
        }}>
          <label htmlFor={editorId + '-message'}>Board message</label>
          <Textarea ref={messageField} id={editorId + '-message'} value={draft.message} rows={4}
            aria-describedby={editorId + '-limit'} aria-invalid={!valid}
            onChange={(event) => setDraft({ ...draft, message: event.currentTarget.value })} />
          <small id={editorId + '-limit'}>
            {valid ? `Up to ${boardLineLimit} lines, ${boardLineLength} characters each.`
              : `Use no more than ${boardLineLimit} lines and ${boardLineLength} characters per line.`}
          </small>
          <div className="letter-board-keyboard" role="group" aria-label="Touch keyboard">
            {keyboardRows.map((row) => <div key={row} className="letter-board-key-row">
              {Array.from(row, (letter) => <Button key={letter} onClick={() => typeOnBoard(letter)}>{letter}</Button>)}
            </div>)}
            <div className="letter-board-key-row letter-board-key-actions">
              {['♥', '★'].map((symbol) => <Button key={symbol} onClick={() => typeOnBoard(symbol)}>{symbol}</Button>)}
              <Button className="letter-board-space" onClick={() => typeOnBoard(' ')}>Space</Button>
              <Button aria-label="New line" onClick={() => typeOnBoard('\n')}><CornerDownLeft aria-hidden="true" /></Button>
              <Button aria-label="Backspace" onClick={() => typeOnBoard('')}><Delete aria-hidden="true" /></Button>
            </div>
          </div>
          <details className="letter-board-options">
            <summary>Board appearance</summary>
            <div className="letter-board-appearance">
              <label className="letter-board-style">
                Board style
                <Select aria-label="Board style" value={style} onChange={(event) => setDraft({ ...draft, style: event.currentTarget.value === 'chalkboard' ? 'chalkboard' : 'felt' })}>
                  <option value="felt">Felt letter board</option>
                  <option value="chalkboard">Chalkboard</option>
                </Select>
              </label>
              <label className="letter-board-style">
                Border finish
                <Select aria-label="Border finish" value={borderFinish} onChange={(event) => {
                  const finish = boardFinishes.find((option) => option === event.currentTarget.value);
                  if (finish) setDraft({ ...draft, borderFinish: finish });
                }}>{boardFinishes.map((finish) => <option value={finish} key={finish}>{finishLabels[finish]}</option>)}</Select>
              </label>
              <label className="letter-board-range">
                <span>Font size <output>{fontSize}%</output></span>
                <Input type="range" min={boardFontSize.min} max={boardFontSize.max} step={5}
                  aria-label="Font size" aria-valuetext={`${fontSize}%`} value={fontSize}
                  onChange={(event) => setDraft({ ...draft, fontSize: event.currentTarget.valueAsNumber })} />
              </label>
              <label className="letter-board-range">
                <span>Border thickness <output>{borderWidth === 0 ? 'None' : `${borderWidth}%`}</output></span>
                <Input type="range" min={boardBorderWidth.min} max={boardBorderWidth.max} step={5}
                  aria-label="Border thickness" aria-valuetext={borderWidth === 0 ? 'None' : `${borderWidth}%`} value={borderWidth}
                  onChange={(event) => setDraft({ ...draft, borderWidth: event.currentTarget.valueAsNumber })} />
              </label>
            </div>
          </details>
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
