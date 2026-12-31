import { useLayoutEffect, useRef, useState } from 'react';
import type { RegionalPreferences } from '../domain/dashboard';
import { Button, Input } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import { TouchKeyboard } from '../ui/TouchKeyboard';

type Entry = { name: string; ms: number; date: number };
const storageKey = 'daylight.one-second.top-five';
const error = (entry: Entry) => Math.abs(entry.ms - 1000);
const nameLimit = 20;

function readEntries(): Entry[] {
  try {
    const saved = JSON.parse(localStorage.getItem(storageKey) ?? '[]');
    return saved.filter((item: Entry) => typeof item?.name === 'string' && item.name.trim() &&
      Number.isInteger(item.ms) && error(item) <= 50 && Number.isFinite(item.date) &&
      Number.isFinite(new Date(item.date).getTime())).slice(0, 5);
  } catch { return []; }
}

export function ScoreDialog({ date, result, preferences, close }: {
  date: number | 'scores';
  result: number | null;
  preferences?: RegionalPreferences;
  close: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [entries, setEntries] = useState(readEntries);
  const [symbols, setSymbols] = useState(false);
  const [name, setName] = useState('');
  const [message, setMessage] = useState('');
  const [entering, setEntering] = useState(date !== 'scores');
  const formatter = new Intl.DateTimeFormat(preferences?.locale, {
    dateStyle: 'medium', timeZone: preferences?.timeZone,
  });
  useLayoutEffect(() => { dialog.current?.showModal(); }, []);

  function save() {
    if (!name.trim() || result === null || date === 'scores') return;
    const entry = { name: name.trim(), ms: result, date };
    const top = [...entries, entry].sort((a, b) => error(a) - error(b)).slice(0, 5);
    setEntries(top);
    setEntering(false);
    if (!top.includes(entry)) {
      setMessage('So close! This attempt missed the top five.');
      return;
    }
    setMessage('You placed #' + (top.indexOf(entry) + 1) + '!');
    try { localStorage.setItem(storageKey, JSON.stringify(top)); }
    catch { setMessage('Storage unavailable. This score is temporary.'); }
  }

  function edit(letter: string, direction?: 'left' | 'right') {
    const field = input.current;
    if (!field) return;
    field.focus();
    const start = field.selectionStart ?? field.value.length;
    const end = field.selectionEnd ?? start;
    const before = [...field.value.slice(0, start)].pop()?.length ?? 0;
    const after = [...field.value.slice(end)][0]?.length ?? 0;
    if (direction) {
      const pos = direction === 'left' ? start - before : end + after;
      field.setSelectionRange(pos, pos);
      return;
    }
    if (field.value.length - (end - start) + letter.length > nameLimit) return;
    field.setRangeText(letter, !letter && start === end ? start - before : start, end, 'end');
    setName(field.value);
  }

  return <DialogPanel ref={dialog} className="second-scores" aria-labelledby="second-title" onClose={close}>
    {entering && result !== null ? <form onSubmit={event => { event.preventDefault(); save(); }}>
      <h2 id="second-title">{result === 1000 ? 'Perfect!' : 'So close!'} {(result / 1000).toFixed(3)} s</h2>
      <label>Your name
        <Input ref={input} inputMode="none" autoComplete="off" maxLength={nameLimit}
          onChange={event => setName(event.target.value)} />
      </label>
      <TouchKeyboard naming symbols={symbols} setSymbols={setSymbols} typeKey={edit}
        moveCursor={direction => edit('', direction)} />
      <footer>
        <Button onClick={() => dialog.current?.close()}>Skip</Button>
        <Button type="submit" variant="primary" disabled={!name.trim()}>Save score</Button>
      </footer>
    </form> : <>
      <h2 id="second-title">High scores</h2>
      <div role="status">{message || 'Get within 50 ms of one second to enter your name.'}</div>
      {entries.length > 0 && <table>
        <thead><tr><th>#</th><th>Name</th><th>Time</th><th>Off by</th><th>Date</th></tr></thead>
        <tbody>{entries.map((entry, index) => <tr key={index}>
          <td>{index + 1}</td><td>{entry.name}</td><td>{(entry.ms / 1000).toFixed(3)} s</td>
          <td>{error(entry)} ms</td><td>{formatter.format(entry.date)}</td>
        </tr>)}</tbody>
      </table>}
      <form method="dialog"><Button type="submit" variant="primary">Back to game</Button></form>
    </>}
  </DialogPanel>;
}
