import { boardLimit, isBoard, whiteboardEndpoint, type Board, type BoardSnapshot } from '../domain/whiteboard';

const draftKey = 'daylight.whiteboard.pending';

export class BoardLocked extends Error {}

export async function loadBoard(signal: AbortSignal) {
  const response = await fetch(whiteboardEndpoint, { signal });
  if (response.status === 401) throw new BoardLocked();
  if (!response.ok) throw new Error();
  const snapshot: BoardSnapshot = await response.json();
  if (!Number.isSafeInteger(snapshot.revision) || (snapshot.board !== null && !isBoard(snapshot.board))) throw new Error();
  let draft: Board | undefined;
  try {
    const pending = JSON.parse(sessionStorage.getItem(draftKey) ?? 'null');
    if (pending && isBoard(pending.board) && (pending.revision === snapshot.revision ||
      (pending.revision + 1 === snapshot.revision && JSON.stringify(pending.sent) === JSON.stringify(snapshot.board)))) {
      if (JSON.stringify(pending.board) !== JSON.stringify(snapshot.board)) draft = pending.board;
    }
  } catch { /* Storage may be disabled. */ }
  return { ...snapshot, draft };
}

// Serialize writes, coalescing edits made while the previous board is in flight.
export function boardWriter(revision: number, report: (error: string) => void) {
  let latest: Board | undefined;
  let sent: Board | undefined;

  async function flush() {
    if (sent || !latest) return;
    sent = latest;
    const body = JSON.stringify({ revision, board: sent });
    try {
      if (body.length > boardLimit) {
        report('Board too large to autosave. Save a photo before clearing.');
        return;
      }
      const response = await fetch(whiteboardEndpoint, {
        method: 'PUT', headers: { 'Content-Type': 'application/json' }, body,
        signal: AbortSignal.timeout(10000),
      });
      if (response.status === 409) {
        report('Another screen changed the board. Save a photo before reloading.');
        return;
      }
      if (!response.ok) throw new Error();
      revision++;
      if (latest === sent) latest = undefined;
      report('');
    } catch {
      report('Board not saved. Check the connection and retry.');
      return;
    } finally {
      sent = undefined;
    }
    if (latest) void flush();
  }

  return {
    save(board: Board) {
      latest = board;
      void flush();
    },
    retry: flush,
    // A reload can interrupt a PUT. Keep only the unconfirmed edit in this tab.
    onPageHide() {
      try {
        if (latest) sessionStorage.setItem(draftKey, JSON.stringify({ revision, board: latest, sent: sent === latest ? undefined : sent }));
        else sessionStorage.removeItem(draftKey);
      } catch { /* SQLite remains the primary store. */ }
    },
  };
}
