import { Pencil } from 'lucide-react';
import { useState, type CSSProperties, type ReactNode } from 'react';
import { Button, Input, Select, Textarea } from '../../ui/Controls';
import { boardBorderWidth, boardFinishes, boardFontSize, boardLineLength, boardLineLimit, isBoardMessage, type BoardSettings } from './message';
import '@fontsource/nunito/700.css';
import '@fontsource/kalam/700.css';
import './letter-board.css';

const trayLetters = Array.from('ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?♥★');

const finishLabels = { original: 'Match board style', natural: 'Natural wood', dark: 'Dark wood', black: 'Black' };

export function LetterBoard({ as: Container = 'main', settings, canEdit, onChange, onClose, status }: {
  as?: 'main' | 'section';
  settings: BoardSettings;
  canEdit: boolean;
  onChange: (settings: BoardSettings) => void;
  onClose?: () => void;
  status?: ReactNode;
}) {
  const [draft, setDraft] = useState<BoardSettings | null>(null);
  const isEditing = draft !== null;
  const valid = draft !== null && isBoardMessage(draft.message);
  const appearance = draft ?? settings;
  const style = appearance.style ?? 'felt';
  const fontSize = appearance.fontSize ?? boardFontSize.defaultValue;
  const borderWidth = appearance.borderWidth ?? boardBorderWidth.defaultValue;
  const borderFinish = appearance.borderFinish ?? 'original';
  const lines = (valid ? draft.message : settings.message).trim().split('\n');
  const columns = Math.max(1, ...lines.map((line) => Array.from(line.toUpperCase()).length));

  function append(character: string) {
    setDraft((current) => {
      if (!current) return current;
      const message = current.message + character;
      return isBoardMessage(message) ? { ...current, message } : current;
    });
  }

  return (
    <Container className="letter-board-view" data-editing={isEditing} data-board-style={style} data-board-finish={borderFinish} aria-label="Letter board">
      <figure className="letter-board-frame" style={{
          '--board-font-scale': fontSize / 100,
          '--board-font-max-scale': boardFontSize.max / 100,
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
        <form className="letter-board-editor" onSubmit={(event) => {
          event.preventDefault();
          if (!valid) return;
          if (draft.message !== settings.message || style !== (settings.style ?? 'felt')
            || fontSize !== (settings.fontSize ?? boardFontSize.defaultValue)
            || borderWidth !== (settings.borderWidth ?? boardBorderWidth.defaultValue)
            || borderFinish !== (settings.borderFinish ?? 'original')) onChange(draft);
          setDraft(null);
        }}>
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
          <label htmlFor="letter-board-message">Board message</label>
          <Textarea id="letter-board-message" value={draft.message} rows={4}
            aria-describedby="letter-board-limit" aria-invalid={!valid}
            onChange={(event) => setDraft({ ...draft, message: event.currentTarget.value })} />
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
              <Button onClick={() => setDraft({ ...draft, message: Array.from(draft.message).slice(0, -1).join('') })}>Erase last</Button>
            </div>
          </details>
          <div className="letter-board-actions">
            <Button onClick={() => setDraft(null)}>Cancel</Button>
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
