import { Bookmark, ChevronLeft, ChevronRight, CornerDownLeft, Delete, Pencil, Type, SwatchBook } from 'lucide-react';
import { useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { Button, Input, Select, Textarea } from '../../ui/Controls';
import { SettingChoices } from '../../ui/SettingChoices';
import {
  boardBorderWidth, boardFinishes, boardFonts, boardFontSize, boardGraphemes, boardLineLength, boardThemes,
  boardMessageError, christmasLights, maxBoardPresets, presetNameLength, sameBoard, samePresets, suggestBoardName,
  type BoardPreset, type BoardSettings,
} from './message';
import { boardAppearance, BoardFace } from './BoardFace';
import { BoardLetters } from './BoardLetters';
import { BoardPresets } from './BoardPresets';
import { BoardPalette } from './BoardPalette';
import '@fontsource/nunito/700.css';
import '@fontsource/kalam/700.css';
import '@fontsource/amatic-sc/400.css';
import '@fontsource/courier-prime/400.css';
import './letter-board.css';

const keyboardRows = ['1234567890', 'QWERTYUIOP', 'ASDFGHJKL', 'ZXCVBNM!?'];

const symbolRows = ['☺☻☹♡♥☆★☀☾☁', '♪♫♬♩←↑→↓↔↕', '@#$%&*+-=/', '.,:;()“”’_'];

const finishLabels = {
  original: 'Match board style', natural: 'Natural wood', rustic: 'Rustic white', dark: 'Dark wood', black: 'Black',
  'candy-cane': 'Candy cane', evergreen: 'Evergreen', walnut: 'Walnut',
};
const lightLabels = {
  'christmas-lights': 'Multicolor bulbs', 'warm-white-lights': 'Warm white bulbs',
  'multicolor-leds': 'Multicolor LEDs', 'warm-white-leds': 'Warm white LEDs',
};
const fontLabels = { sans: 'Sans', typewriter: 'Typewriter', skinny: 'Skinny', handwritten: 'Handwritten' };
const colorOptions = [{ value: 'white', label: 'White letters' }, { value: 'black', label: 'Black letters' }] as const;
const styleOptions = [{ value: 'felt', label: 'Felt' }, { value: 'tan', label: 'Tan felt' }, { value: 'warm-gray', label: 'Warm gray felt' }, { value: 'chalkboard', label: 'Chalkboard' }] as const;

function BoardSelect<T extends string>({ label, value, options, onChange }: {
  label: string;
  value: T;
  options: readonly { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return <label className="letter-board-select">{label}
    <Select aria-label={label} value={value} onChange={(event) => onChange(options[event.currentTarget.selectedIndex].value)}>
      {options.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
    </Select>
  </label>;
}

function newPresetId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(8)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export function LetterBoard({ as: Container = 'main', settings, revision, screenSaverIds, canEdit, onChange, onClose, status }: {
  as?: 'main' | 'section';
  settings: BoardSettings;
  revision?: number;
  screenSaverIds?: string[];
  canEdit?: boolean;
  onChange?: (settings: BoardSettings, revision?: number) => void;
  onClose?: () => void;
  status?: ReactNode;
}) {
  const editorId = useId();
  const messageField = useRef<HTMLTextAreaElement>(null);
  const nameField = useRef<HTMLInputElement>(null);
  const [enteredName, setPresetName] = useState<string | null>('');
  const [naming, setNaming] = useState(false);
  const revealButton = useRef<HTMLButtonElement>(null);
  const editButton = useRef<HTMLButtonElement>(null);
  const textButton = useRef<HTMLButtonElement>(null);
  const focusControls = useRef(false);
  const [showEdit, setShowEdit] = useState(false);
  const [panel, setPanel] = useState<'keyboard' | 'appearance' | 'presets' | null>(null);
  const [editingPreset, setEditingPreset] = useState<{
    original: BoardSettings;
    source: 'blank' | 'copy' | BoardPreset;
  } | null>(null);
  const [notice, setNotice] = useState('');
  const [keyError, setKeyError] = useState('');
  const [confirmDiscard, setConfirmDiscard] = useState(false);
  const presetsButton = useRef<HTMLButtonElement>(null);
  const selectName = useRef(false);
  const focusPresets = useRef(false);
  const [symbols, setSymbols] = useState(false);
  const [caret, setCaret] = useState<number>();
  const [base, setBase] = useState({ settings, revision });
  const [draft, setDraft] = useState<BoardSettings | null>(null);
  const presetName = enteredName ?? (draft ? suggestBoardName(draft) : '');
  const source = editingPreset?.source;
  const existing = typeof source === 'object' ? source : undefined;
  const mode = existing ? 'Editing saved board “' + existing.name + '”' : source === 'blank' ? 'New board'
    : source === 'copy' ? 'New copy' : 'Editing current board';
  const pendingCursor = useRef<number | null>(null);
  useLayoutEffect(() => {
    const cursor = pendingCursor.current;
    if (cursor === null) return;
    pendingCursor.current = null;
    const field = naming ? nameField : messageField;
    field.current?.setSelectionRange(cursor, cursor);
  }, [draft, naming, presetName]);
  const isEditing = draft !== null;
  const messageError = draft ? boardMessageError(draft.message) : '';
  const valid = draft !== null && !messageError;
  const presets = draft?.presets ?? [];
  const libraryChanged = !!draft && !editingPreset && !samePresets(draft.presets, base.settings.presets);
  const boardChangedElsewhere = revision !== base.revision
    && (!sameBoard(base.settings, settings) || !samePresets(base.settings.presets, settings.presets));
  const protectDraft = !!draft && !sameBoard(draft, base.settings) && !presets.some(({ board }) => sameBoard(board, draft));
  const currentLine = draft?.message.slice(0, caret).split('\n').length ?? 1;
  const lineLength = Array.from(draft?.message.split('\n')[currentLine - 1] ?? '').length;
  const nameError = !editingPreset ? '' : !presetName.trim() ? 'Enter a board name.'
    : presets.some((preset) => preset.id !== existing?.id && preset.name.toLowerCase() === presetName.trim().toLowerCase())
      ? 'That name is already in use.' : '';
  const appearance = boardAppearance(draft ?? settings);
  const { style, font, fontColor, fontSize, borderWidth, borderFinish, theme, lights } = appearance;
  const message = valid ? draft.message : settings.message;

  useLayoutEffect(() => {
    if (!focusControls.current) return;
    focusControls.current = false;
    (isEditing ? textButton : showEdit ? editButton : revealButton).current?.focus({ preventScroll: true });
  }, [isEditing, showEdit]);

  useLayoutEffect(() => {
    if (panel === 'presets' && focusPresets.current) {
      focusPresets.current = false;
      presetsButton.current?.focus({ preventScroll: true });
    }
    if (panel !== 'keyboard') return;
    if (naming) {
      nameField.current?.focus({ preventScroll: true });
      if (selectName.current) nameField.current?.select();
      selectName.current = false;
    } else {
      messageField.current?.focus({ preventScroll: true });
    }
  }, [panel, naming, editingPreset]);

  // Touch keys move the selection without focusing the textarea, so the browser
  // doesn't automatically scroll the active line into view.
  useLayoutEffect(() => {
    const field = messageField.current;
    if (!field || panel !== 'keyboard' || naming || field.scrollHeight <= field.clientHeight) return;
    const lineHeight = parseFloat(getComputedStyle(field).lineHeight);
    const top = (currentLine - 1) * lineHeight;
    const bottom = (currentLine - field.rows) * lineHeight;
    if (field.scrollTop > top) field.scrollTop = top;
    else if (field.scrollTop < bottom) field.scrollTop = Math.ceil(bottom);
  }, [currentLine, panel, naming]);

  function placeCaret(offset: number) {
    setNaming(false);
    setKeyError('');
    messageField.current?.setSelectionRange(offset, offset);
    setCaret(offset);
  }

  function updateMessage(message: string, offset: number) {
    if (!draft) return;
    if (draft.message === message) {
      placeCaret(offset);
      return;
    }
    setNaming(false);
    pendingCursor.current = offset;
    setCaret(offset);
    setDraft({ ...draft, message });
  }

  function openEditor() {
    focusControls.current = true;
    setBase({ settings, revision });
    previewBoard(settings);
    setPresetName('');
    setPanel('keyboard');
  }

  function closeEditor() {
    focusControls.current = true;
    setShowEdit(false);
    setConfirmDiscard(false);
    setNotice('');
    setKeyError('');
    setPanel(null);
    setDraft(null);
  }

  function previewBoard(board: BoardSettings) {
    setNaming(false);
    setSymbols(false);
    setKeyError('');
    pendingCursor.current = board.message.length;
    setCaret(board.message.length);
    setDraft(board);
  }

  function editSavedBoard(source: 'blank' | 'copy' | BoardPreset) {
    if (!draft || (typeof source === 'string' && presets.length >= maxBoardPresets)) return;
    setEditingPreset({ source, original: draft });
    if (source === 'blank') {
      previewBoard({ message: '', presets });
      setPresetName(null);
    } else if (source === 'copy') {
      previewBoard(draft);
      setPresetName(suggestBoardName(draft));
      selectName.current = true;
      setNaming(true);
    } else {
      previewBoard({ ...source.board, presets });
      setPresetName(source.name);
    }
    setPanel('keyboard');
  }

  function finishPresetEdit(save: boolean) {
    if (!editingPreset || !draft) return;
    const { original } = editingPreset;
    const id = existing?.id;
    let next = original;
    if (save) {
      const { presets: library = [], ...board } = draft;
      const name = presetName.trim();
      const updated = id
        ? library.map((preset) => preset.id === id ? { id, name, board } : preset)
        : [{ id: newPresetId(), name, board }, ...library];
      next = { ...original, presets: updated };
      setNotice(`${id ? 'Updated' : 'Added'} “${name}”.`);
    }
    previewBoard(next);
    setEditingPreset(null);
    setPresetName('');
    focusPresets.current = true;
    setPanel('presets');
  }

  function togglePanel(next: typeof panel) {
    setKeyError('');
    setPanel(panel === next ? null : next);
  }

  function moveCursor(direction: 'left' | 'right') {
    const field = naming ? nameField.current : messageField.current;
    if (!field) return;
    const { selectionStart, selectionEnd, value } = field;
    if (selectionStart === null || selectionEnd === null) return;
    setKeyError('');
    const left = direction === 'left';
    let offset = left ? selectionStart : selectionEnd;
    if (selectionStart === selectionEnd) {
      const letter = boardGraphemes.segment(value).containing(left ? offset - 1 : offset);
      if (letter) offset = left ? letter.index : letter.index + letter.segment.length;
    }
    field.focus({ preventScroll: true });
    field.setSelectionRange(offset, offset);
    if (!naming) setCaret(offset);
  }

  function typeKey(character: string) {
    const field = naming ? nameField.current : messageField.current;
    if (!draft || !field) return;
    const { selectionStart, selectionEnd, value } = field;
    if (selectionStart === null || selectionEnd === null) return;
    const before = value.slice(0, selectionStart);
    const deletingPrevious = character === '' && selectionStart === selectionEnd;
    const prefix = deletingPrevious ? before.slice(0, boardGraphemes.segment(before).containing(selectionStart - 1)?.index ?? 0) : before;
    const next = prefix + character + value.slice(selectionEnd);
    const offset = prefix.length + character.length;
    setKeyError('');
    if (!naming) {
      const error = boardMessageError(next);
      if (!error || (messageError && next.length < value.length)) updateMessage(next, offset);
      else setKeyError(error);
    } else if (next.length <= presetNameLength) {
      if (next === value) field.setSelectionRange(offset, offset);
      else {
        pendingCursor.current = offset;
        setPresetName(next);
      }
    } else setKeyError(`Use up to ${presetNameLength} characters for the name.`);
  }

  return (
    <Container className="letter-board-view" data-editing={isEditing} aria-label="Letter board">
      <figure className="letter-board-frame" aria-label={message.replaceAll('\n', ' ').trim() || 'Blank letter board'}>
        <BoardFace appearance={appearance} wind={!isEditing}>
          <BoardLetters key={valid ? 'edit' : 'display'} message={message} font={font} caret={naming ? undefined : caret}
            onSelect={valid && !confirmDiscard ? (offset) => {
              placeCaret(offset);
              setPanel('keyboard');
            } : undefined} onMove={valid && !confirmDiscard ? updateMessage : undefined} />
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
        </BoardFace>
        {draft && <BoardPalette title={confirmDiscard ? 'Discard all edits?' : mode} onSubmit={(event) => {
          event.preventDefault();
          if (confirmDiscard || !valid || !canEdit || nameError) return;
          if (editingPreset) return finishPresetEdit(true);
          if (libraryChanged || !sameBoard(draft, base.settings)) {
            // Keep the original revision for conflicting board edits, but allow unrelated updates.
            if (boardChangedElsewhere) onChange?.(draft, base.revision);
            else onChange?.(draft);
          }
          closeEditor();
        }} controls={confirmDiscard ? <>
          <Button autoFocus onClick={() => setConfirmDiscard(false)}>Keep editing</Button>
          <Button onClick={closeEditor}>Discard</Button>
        </> : <>
          <Button variant="quiet" onClick={() => {
            if (editingPreset) finishPresetEdit(false);
            else if (libraryChanged) setConfirmDiscard(true);
            else closeEditor();
          }}>Cancel</Button>
          <Button variant="primary" type="submit" disabled={!valid || !canEdit || !!nameError}>
            {existing ? 'Update' : editingPreset ? 'Create' : 'Save'}
          </Button>
        </>}>
          {!confirmDiscard && <div className="letter-board-tools" role="group" aria-label="Board tools">
            <Button ref={textButton} variant="quiet" aria-expanded={panel === 'keyboard'}
              aria-controls={editorId + '-keyboard'} onClick={() => togglePanel('keyboard')}>
              <Type size={18} aria-hidden="true" />Text
            </Button>
            <Button variant="quiet" aria-expanded={panel === 'appearance'}
              aria-controls={editorId + '-appearance'} onClick={() => togglePanel('appearance')}>
              <SwatchBook size={18} aria-hidden="true" />Style
            </Button>
            {!editingPreset && <Button ref={presetsButton} variant="quiet" aria-expanded={panel === 'presets'}
              aria-controls={editorId + '-presets'} onClick={() => togglePanel('presets')}>
              <Bookmark size={18} aria-hidden="true" />Saved
            </Button>}
          </div>}
          <div className="letter-board-palette-body" id={editorId + '-keyboard'}
            hidden={confirmDiscard || panel !== 'keyboard'}>
            {boardChangedElsewhere && <small role="alert">Another screen changed the board. You can still review your draft, but it cannot replace the newer board.</small>}
            {editingPreset && <>
              <label htmlFor={editorId + '-name'}>Board name</label>
              <Input id={editorId + '-name'} ref={nameField} value={presetName} maxLength={presetNameLength}
                inputMode="none" enterKeyHint="next" onKeyDown={(event) => {
                  if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    messageField.current?.focus();
                  }
                }}
                data-target={naming} onFocus={() => { setNaming(true); setKeyError(''); }} aria-invalid={!!nameError}
                onChange={(event) => { setKeyError(''); setPresetName(event.currentTarget.value); }} />
              <small role={nameError ? 'alert' : undefined}>{nameError || 'The current board will stay unchanged.'}</small>
            </>}
            <label htmlFor={editorId + '-message'}>Board message</label>
            <Textarea ref={messageField} id={editorId + '-message'} placeholder="Type your message"
              inputMode="none"
              value={draft.message} rows={4} wrap="off" spellCheck={false}
              data-target={!naming} onFocus={() => { setNaming(false); setKeyError(''); }}
              aria-describedby={editorId + '-limit'} aria-invalid={!valid}
              onSelect={(event) => setCaret(event.currentTarget.selectionEnd)}
              onChange={(event) => {
                setKeyError('');
                setCaret(event.currentTarget.selectionEnd);
                setDraft({ ...draft, message: event.currentTarget.value });
              }} />
            <div className="letter-board-input-info" id={editorId + '-limit'}>
              {keyError || messageError
                ? <small role="alert">{keyError || messageError}</small>
                : naming ? <small>Typing in board name</small>
                  : <small>Line {currentLine} · {lineLength}/{boardLineLength} characters</small>}
              <Button variant="quiet" onClick={() => {
                setKeyError('');
                const field = naming ? nameField.current : messageField.current;
                field?.focus();
                field?.select();
              }}>{naming ? 'Select name' : 'Select all'}</Button>
            </div>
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
          </div>
          <section className="letter-board-palette-body" id={editorId + '-appearance'}
            aria-label="Board appearance" hidden={confirmDiscard || panel !== 'appearance'}>
            {(nameError || messageError) && <small role="alert">{nameError || messageError} Open Text to fix it.</small>}
            <div className="letter-board-appearance">
              <BoardSelect label="Board style" value={style} options={styleOptions}
                onChange={(style) => setDraft({ ...draft, style })} />
              <BoardSelect label="Font" value={font} options={boardFonts.map((value) => ({ value, label: fontLabels[value] }))}
                onChange={(font) => setDraft({ ...draft, font })} />
              <SettingChoices label="Font color" value={fontColor} options={colorOptions}
                onChange={(fontColor) => setDraft({ ...draft, fontColor })} />
              <label className="letter-board-range">
                <span>Font size <output>{fontSize}%</output></span>
                <Input type="range" min={boardFontSize.min} max={boardFontSize.max} step={5}
                  aria-label="Font size" aria-valuetext={`${fontSize}%`} value={fontSize}
                  onChange={(event) => setDraft({ ...draft, fontSize: event.currentTarget.valueAsNumber })} />
              </label>
              <BoardSelect label="Border finish" value={borderFinish}
                options={boardFinishes.map((value) => ({ value, label: finishLabels[value] }))}
                onChange={(borderFinish) => setDraft({ ...draft, borderFinish })} />
              <label className="letter-board-range">
                <span>Border thickness <output>{borderWidth === 0 ? 'None' : `${borderWidth}%`}</output></span>
                <Input type="range" min={boardBorderWidth.min} max={boardBorderWidth.max} step={5}
                  aria-label="Border thickness" aria-valuetext={borderWidth === 0 ? 'None' : `${borderWidth}%`} value={borderWidth}
                  onChange={(event) => setDraft({ ...draft, borderWidth: event.currentTarget.valueAsNumber })} />
              </label>
              <BoardSelect label="Theme" value={theme ?? 'none'}
                options={[{ value: 'none', label: 'None' }, ...boardThemes] as const}
                onChange={(value) => setDraft({ ...draft, theme: value === 'none' ? undefined : value })} />
              {theme === 'christmas' && <BoardSelect label="Christmas lights" value={lights}
                options={christmasLights.map((value) => ({ value, label: lightLabels[value] }))}
                onChange={(lights) => setDraft({ ...draft, lights })} />}
              {theme && !borderWidth && <small>Increase border thickness to show the decorations.</small>}
            </div>
          </section>
          <section className="letter-board-palette-body" id={editorId + '-presets'}
            aria-label="Board presets" hidden={confirmDiscard || panel !== 'presets'}>
            {panel === 'presets' && <BoardPresets presets={presets} protectDraft={protectDraft}
              screenSaverIds={screenSaverIds} messageError={messageError}
              notice={libraryChanged ? `${notice} Tap Save to keep your changes.`.trim() : ''}
              onDelete={(preset) => {
                setDraft({ ...draft, presets: presets.filter(({ id }) => id !== preset.id) });
                setNotice(`Removed “${preset.name}”.`);
                presetsButton.current?.focus({ preventScroll: true });
              }}
              onCreate={editSavedBoard}
              onLoad={(preset) => {
                previewBoard({ ...preset.board, presets });
                setNotice('');
                setPanel('keyboard');
              }}
              onEdit={editSavedBoard} />}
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
