import { Copy, Plus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../ui/Controls';
import { boardAppearance, BoardFace } from './BoardFace';
import { BoardLetters } from './BoardLetters';
import { maxBoardPresets, type BoardPreset } from './message';

export function BoardPresets({ presets, notice, messageError, screenSaverIds, protectDraft, onDelete, onCreate, onLoad, onEdit }: {
  presets: BoardPreset[];
  notice: string;
  messageError: string;
  screenSaverIds?: string[];
  protectDraft: boolean;
  onDelete: (preset: BoardPreset) => void;
  onCreate: (source: 'blank' | 'copy') => void;
  onLoad: (preset: BoardPreset) => void;
  onEdit: (preset: BoardPreset) => void;
}) {
  const [pending, setPending] = useState<{ action: 'delete' | 'load'; id: string }>();
  const full = presets.length >= maxBoardPresets;

  return <>
    <div className="letter-board-panel-heading">
      <Button onClick={() => onCreate('blank')} disabled={full}><Plus size={18} aria-hidden="true" />New board</Button>
      <Button onClick={() => onCreate('copy')} disabled={full || !!messageError}><Copy size={18} aria-hidden="true" />Copy current</Button>
    </div>
    {notice ? <small role="status">{notice}</small> : presets.length > 0 &&
      <small>Load replaces the current board. Edit changes only the saved board.</small>}
    {messageError && <small role="alert">{messageError} Open Text to fix it.</small>}
    {full && <small>All {maxBoardPresets} slots are in use. Edit a board or remove one to make room.</small>}
    {!presets.length && <div className="letter-board-empty-presets">
      <strong>No saved boards yet</strong>
      <p>Start blank or copy the current board to use later or as a screen saver.</p>
    </div>}
    {presets.map((preset) => {
      const { id, name, board } = preset;
      if (pending?.id === id) {
        const deleting = pending.action === 'delete';
        return <div key={id} className="letter-board-confirm" role="group" aria-label={name}>
          <div>
            <strong>{deleting ? `Delete “${name}”?` : `Replace your unsaved message and appearance with “${name}”?`}</strong>
            {deleting && screenSaverIds?.includes(id) && <small>{screenSaverIds.length === 1
              ? 'The screen saver will switch to the current board.'
              : 'The screen saver will use the other selected boards.'}</small>}
          </div>
          <Button variant="primary" onClick={() => {
            setPending(undefined);
            if (deleting) onDelete(preset);
            else onLoad(preset);
          }}>{deleting ? 'Delete' : 'Replace'}</Button>
          <Button autoFocus onClick={() => setPending(undefined)}>Keep</Button>
        </div>;
      }
      const appearance = boardAppearance(board);
      return <div key={id} className="letter-board-preset">
        <div className="letter-board-thumbnail" aria-hidden="true">
          <BoardFace appearance={appearance}>
            <BoardLetters message={board.message} font={appearance.font} />
          </BoardFace>
        </div>
        <Button className="letter-board-preview" aria-label={'Load ' + name} onClick={() => {
          if (protectDraft) setPending({ action: 'load', id });
          else onLoad(preset);
        }}>
          <strong>{name}</strong>
          <b>Load</b>
          {screenSaverIds?.includes(id) && <small>Screen saver</small>}
          <span>{board.message.trim() ? board.message : 'Blank board'}</span>
        </Button>
        <Button aria-label={'Edit ' + name} onClick={() => onEdit(preset)}>Edit</Button>
        <Button shape="circle" aria-label={'Delete ' + name} onClick={() => setPending({ action: 'delete', id })}>
          <Trash2 size={19} aria-hidden="true" />
        </Button>
      </div>;
    })}
  </>;
}
