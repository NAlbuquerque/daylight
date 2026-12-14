import { BookmarkPlus, Trash2 } from 'lucide-react';
import { useState } from 'react';
import { Button } from '../../ui/Controls';
import { maxBoardPresets, type BoardPreset } from './message';

export function BoardPresets({ presets, notice, messageError, screenSaverIds, protectDraft, onDelete, onCreate, onLoad, onEdit }: {
  presets: BoardPreset[];
  notice: string;
  messageError: string;
  screenSaverIds?: string[];
  protectDraft: boolean;
  onDelete: (preset: BoardPreset) => void;
  onCreate: () => void;
  onLoad: (preset: BoardPreset) => void;
  onEdit: (preset: BoardPreset) => void;
}) {
  const [pending, setPending] = useState<{ action: 'delete' | 'load'; id: string }>();
  const full = presets.length >= maxBoardPresets;

  return <>
    <div className="letter-board-panel-heading">
      <strong>Saved boards</strong>
      <Button disabled={full || !!messageError} onClick={onCreate}><BookmarkPlus size={18} aria-hidden="true" />Save a copy</Button>
    </div>
    {notice ? <small role="status">{notice}</small> : presets.length > 0 &&
      <small>Tap a message to load it. Edit changes only the saved copy.</small>}
    {messageError && <small role="alert">{messageError} Open the keyboard to fix it.</small>}
    {full && <small>All {maxBoardPresets} slots are in use. Edit a board or remove one to make room.</small>}
    {!presets.length && <div className="letter-board-empty-presets">
      <strong>No saved boards yet</strong>
      <p>Save a copy of the current message and appearance to load later or use as a screen saver.</p>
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
      return <div key={id} className="letter-board-preset">
        <Button className="letter-board-preview" aria-label={'Load ' + name} onClick={() => {
          if (protectDraft) setPending({ action: 'load', id });
          else onLoad(preset);
        }}>
          <strong>{name}</strong>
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
