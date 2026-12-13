import { CornerDownLeft, Delete, Keyboard, Pencil, SwatchBook } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Button, Input, Textarea } from '../../ui/Controls';
import { SettingChoices } from '../../ui/SettingChoices';
import { boardBorderWidth, boardFinishes, boardFontSize, boardLineLength, boardLineLimit, isBoardMessage, type BoardSettings } from './message';
import { BoardLetters } from './BoardLetters';
import { BoardPalette } from './BoardPalette';
import '@fontsource/nunito/700.css';
import '@fontsource/kalam/700.css';
import './letter-board.css';

const keyboardRows = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM!?'];

const finishLabels = {
  original: 'Match board style', natural: 'Natural wood', dark: 'Dark wood', black: 'Black',
  'candy-cane': 'Candy cane', 'christmas-lights': 'Christmas lights',
};
const finishOptions = boardFinishes.map((value) => ({
  value, label: finishLabels[value],
  icon: value === 'original' ? <SwatchBook size={19} /> : <span className="letter-board-swatch" data-finish={value} />,
}));
const styleOptions = [{ value: 'felt', label: 'Felt' }, { value: 'chalkboard', label: 'Chalkboard' }] as const;

export function LetterBoard({ as: Container = 'main', settings, canEdit, onChange, onClose, status }: {
  as?: 'main' | 'section';
  settings: BoardSettings;
  canEdit?: boolean;
  onChange?: (settings: BoardSettings) => void;
  onClose?: () => void;
  status?: ReactNode;
}) {
  const editorId = useId();
  const messageField = useRef<HTMLTextAreaElement>(null);
  const revealButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const keyboardButton = useRef<HTMLButtonElement>(null);
  const focusControls = useRef(false);
  const [showEdit, setShowEdit] = useState(false);
  const [panel, setPanel] = useState<'keyboard' | 'appearance' | null>(null);
  const [caret, setCaret] = useState<number>();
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
  const message = valid ? draft.message : settings.message.trim();

  useLayoutEffect(() => {
    if (!focusControls.current) return;
    focusControls.current = false;
    (isEditing ? keyboardButton : showEdit ? editButton : revealButton).current?.focus({ preventScroll: true });
  }, [isEditing, showEdit]);

  function placeCaret(offset: number) {
    messageField.current?.setSelectionRange(offset, offset);
    setCaret(offset);
  }

  function updateMessage(message: string, offset: number) {
    if (!draft) return;
    if (draft.message === message) {
      placeCaret(offset);
      return;
    }
    pendingCursor.current = offset;
    setCaret(offset);
    setDraft({ ...draft, message });
  }

  function openEditor() {
    focusControls.current = true;
    pendingCursor.current = settings.message.length;
    setCaret(settings.message.length);
    setDraft(settings);
    setPanel(null);
  }

  function closeEditor() {
    focusControls.current = true;
    setShowEdit(false);
    setDraft(null);
  }

  function togglePanel(next: typeof panel) {
    setPanel(panel === next ? null : next);
  }

  function typeOnBoard(character: string) {
    const field = messageField.current;
    if (!draft || !field) return;
    const { selectionStart, selectionEnd } = field;
    const before = draft.message.slice(0, selectionStart);
    const deletingPrevious = character === '' && selectionStart === selectionEnd;
    const prefix = deletingPrevious ? Array.from(before).slice(0, -1).join('') : before;
    const message = prefix + character + draft.message.slice(selectionEnd);
    if (!isBoardMessage(message)) return;
    updateMessage(message, prefix.length + character.length);
  }

  return (
    <Container className="letter-board-view" data-editing={isEditing} data-board-style={style} data-board-finish={borderFinish} aria-label="Letter board">
      <figure className="letter-board-frame" style={{
          '--board-font-scale': fontSize / 100,
          '--board-frame-scale': borderWidth / 100,
        } as CSSProperties} aria-label={message.replaceAll('\n', ' ').trim() || 'Blank letter board'}>
        <div className="letter-board-face">
          <span className="letter-board-rail rail-top" aria-hidden="true" />
          <span className="letter-board-rail rail-right" aria-hidden="true" />
          <span className="letter-board-rail rail-bottom" aria-hidden="true" />
          <span className="letter-board-rail rail-left" aria-hidden="true" />
          <BoardLetters key={valid ? 'edit' : 'display'} message={message} caret={caret}
            onSelect={valid ? (offset) => {
              placeCaret(offset);
              setPanel('keyboard');
            } : undefined} onMove={valid ? updateMessage : undefined} />
          {!isEditing && canEdit && onChange && <>
            <button ref={revealButton} type="button" className="letter-board-reveal"
              aria-label={showEdit ? 'Hide edit control' : 'Show edit control'} aria-expanded={showEdit}
              aria-controls={editorId + '-edit'} onClick={() => {
                focusControls.current = true;
                setShowEdit(!showEdit);
              }} />
            <Button ref={editButton} id={editorId + '-edit'} shape="circle" className="letter-board-edit"
              aria-label="Edit letter board" title="Edit letter board" hidden={!showEdit} onClick={openEditor}>
              <Pencil size={20} aria-hidden="true" />
            </Button>
          </>}
        </div>
        {draft && <BoardPalette expanded={panel !== null} onSubmit={(event) => {
          event.preventDefault();
          if (!valid || !canEdit) return;
          if (draft.message !== settings.message || style !== (settings.style ?? 'felt')
            || fontSize !== (settings.fontSize ?? boardFontSize.defaultValue)
            || borderWidth !== (settings.borderWidth ?? boardBorderWidth.defaultValue)
            || borderFinish !== (settings.borderFinish ?? 'original')) onChange?.(draft);
          closeEditor();
        }} controls={<>
          <Button ref={keyboardButton} shape="circle" aria-label="Touch keyboard" title="Touch keyboard"
            aria-expanded={panel === 'keyboard'} aria-controls={editorId + '-keyboard'}
            onClick={() => togglePanel('keyboard')}><Keyboard size={21} aria-hidden="true" /></Button>
          <Button shape="circle" aria-label="Board appearance" title="Board appearance"
            aria-expanded={panel === 'appearance'} aria-controls={editorId + '-appearance'}
            onClick={() => togglePanel('appearance')}><SwatchBook size={20} aria-hidden="true" /></Button>
          <Button onClick={closeEditor}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={!valid || !canEdit}>Done</Button>
        </>}>
          <div className="letter-board-palette-body" id={editorId + '-keyboard'}
            hidden={panel !== 'keyboard'} inert={panel !== 'keyboard'}>
            <label htmlFor={editorId + '-message'}>Board message</label>
            <Textarea ref={messageField} id={editorId + '-message'} value={draft.message} rows={2}
              aria-describedby={editorId + '-limit'} aria-invalid={!valid}
              onSelect={(event) => setCaret(event.currentTarget.selectionEnd)}
              onChange={(event) => {
                setCaret(event.currentTarget.selectionEnd);
                setDraft({ ...draft, message: event.currentTarget.value });
              }} />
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
          </div>
          <section className="letter-board-palette-body" id={editorId + '-appearance'}
            aria-label="Board appearance" hidden={panel !== 'appearance'} inert={panel !== 'appearance'}>
            <div className="letter-board-appearance">
              <SettingChoices label="Board style" value={style} options={styleOptions}
                onChange={(style) => setDraft({ ...draft, style })} />
              <SettingChoices label="Border finish" value={borderFinish} options={finishOptions}
                onChange={(borderFinish) => setDraft({ ...draft, borderFinish })} />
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
          </section>
        </BoardPalette>}
      </figure>
      {!isEditing && onClose && (
        <footer className="letter-board-actions">
          <Button variant="quiet" onClick={onClose}>Dashboard</Button>
        </footer>
      )}
      {isEditing ? null : status}
    </Container>
  );
}
