import { randomUUID } from 'node:crypto';
import type { DatabaseSync } from 'node:sqlite';
import { displayIssues, isRotation, type OrientationStatus, type Rotation } from '../src/domain/orientation.ts';

type Display = { output: string; rotation: Rotation };

export function openOrientation(database: DatabaseSync) {
  database.exec(`CREATE TABLE IF NOT EXISTS display_orientation (
    id INTEGER PRIMARY KEY CHECK (id = 1), revision INTEGER NOT NULL, output TEXT, rotation TEXT
  );
  INSERT OR IGNORE INTO display_orientation VALUES (1, 0, NULL, NULL)`);
  const read = database.prepare('SELECT revision, output, rotation FROM display_orientation WHERE id = 1');
  const save = database.prepare('UPDATE display_orientation SET revision = revision + 1, output = ?, rotation = ? WHERE id = 1 AND revision = ?');
  let lastSeen = 0;
  let probeUntil = 0;
  let display: Display | undefined;
  let issue: OrientationStatus['issue'];
  let preview: { id: string; before: Display; rotation: Rotation; expires: number } | undefined;
  let restore: Display | undefined;

  function snapshot(): OrientationStatus {
    const now = Date.now();
    if (preview && now >= preview.expires) {
      restore = preview.before;
      preview = undefined;
    }
    const { revision, output, rotation } = read.get()!;
    const online = now - lastSeen < 9000;
    return {
      revision: Number(revision),
      lock: typeof output === 'string' && isRotation(rotation) ? { output, rotation } : undefined,
      display: online && !restore ? display : undefined,
      issue: !online ? 'offline' : issue ?? (restore ? 'restoring' : undefined),
      preview: preview && { id: preview.id, rotation: preview.rotation, seconds: Math.ceil((preview.expires - now) / 1000) },
    };
  }

  // Only the local kiosk heartbeat can report the compositor's actual transform.
  function report(params: URLSearchParams) {
    lastSeen = Date.now();
    const output = params.get('output');
    const rotation = params.get('rotation');
    const problem = params.get('display');
    display = output && /^[A-Za-z0-9_.-]{1,64}$/.test(output) && isRotation(rotation) ? { output, rotation } : undefined;
    issue = display ? undefined : problem && Object.hasOwn(displayIssues, problem)
      ? problem as keyof typeof displayIssues : 'failed';
    const { lock, preview: trial } = snapshot();
    if (restore && (lock || (display && (display.output !== restore.output || display.rotation === restore.rotation)))) {
      restore = undefined;
    }
    if (trial && preview) return `${preview.before.output} ${trial.rotation} ${trial.seconds} ${preview.before.rotation}`;
    const desired = lock ?? restore;
    return desired ? `${desired.output} ${desired.rotation}` : lastSeen < probeUntil ? 'probe' : 'auto';
  }

  function status() {
    probeUntil = Date.now() + 10000;
    return snapshot();
  }

  function change({ revision, orientation, previewId }: { revision?: unknown; orientation?: unknown; previewId?: unknown }) {
    const current = status();
    const fail = (code: number, error: string) => ({ code, body: { error, latest: current } });
    if (revision !== current.revision || previewId !== preview?.id) {
      return fail(409, 'Display settings changed. Review the current orientation.');
    }
    const active = current.display;
    if (orientation === 'cancel' && preview) {
      restore = preview.before;
      preview = undefined;
    } else if (orientation === 'auto') {
      save.run(null, null, current.revision);
      restore = preview?.before;
      preview = undefined;
    } else {
      if (!isRotation(orientation)) return fail(400, 'Invalid display orientation.');
      if (!active) return fail(409, 'Wait for the wall display to reconnect.');
      if (preview && (preview.rotation !== orientation || active.output !== preview.before.output || active.rotation !== orientation)) {
        return fail(409, 'Wait for the requested rotation before confirming.');
      }
      restore = undefined;
      if (active.rotation === orientation) {
        save.run(active.output, orientation, current.revision);
        preview = undefined;
      } else {
        // Never persist an untested rotation. A misaligned touch panel must recover without input.
        preview = { id: randomUUID(), before: active, rotation: orientation, expires: Date.now() + 30000 };
      }
    }
    return { code: 200, body: status() };
  }

  return { status, change, report };
}
