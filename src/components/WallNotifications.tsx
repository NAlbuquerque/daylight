import { createPortal } from 'react-dom';
import { deliveryImage } from '../modules/home/camera';
import type { Delivery } from '../modules/home/types';
import { type PointerEvent, useEffect, useMemo, useReducer, useRef, useState } from 'react';
import { CalendarDays, Car, Music2, Package, X, type LucideIcon } from 'lucide-react';
import { Temporal } from 'temporal-polyfill';
import type { RegionalPreferences } from '../domain/dashboard';
import { formatTime } from '../lib/format';
import type { SonosState } from '../modules/sonos/types';
import type { CalendarSnapshot } from '../modules/today/events';
import type { TravelEstimate } from '../modules/today/travel';
import { Button } from '../ui/Controls';
import './wall-notifications.css';

interface Notice {
  id: string;
  icon: LucideIcon;
  label: string;
  title: string;
  detail: string;
  artwork?: string;
  open?: () => void;
  at: number;
  until: number;
}

interface Sources {
  overlayHost?: HTMLDialogElement | null;
  durationMs?: number;
  persist?: boolean;
  delivery?: Delivery | null;
  onCamera?: () => void;
  preferences: RegionalPreferences;
  calendar?: CalendarSnapshot;
  travel?: TravelEstimate | null;
  travelEnabled: boolean;
  sonos?: SonosState;
}

// Keep only occurrence IDs and deadlines on the wall, never event text or artwork.
type History = Record<string, { until: number; dismissed: boolean }>;
const historyKey = 'daylight.wall.notifications.v1';

function readHistory(): History {
  try {
    const stored = JSON.parse(localStorage.getItem(historyKey) ?? '{}');
    return Object.fromEntries(Object.entries<History[string]>(stored)
      .filter(([, entry]) => Number.isFinite(entry?.until) && entry.until > Date.now()));
  } catch { return {}; }
}

function calendarNotices({ calendar, preferences, travel, travelEnabled }: Omit<Sources, 'sonos'>, history: History) {
  const notices: Notice[] = [];
  if (calendar?.data.status !== 'ready') return notices;
  const { timeZone, locale } = preferences;
  for (const event of [...calendar.data.events, ...(calendar.week?.events ?? [])]) {
    const leaveId = 'leave-' + event.id;
    const leaveAt = history[leaveId] ? 0 : travel?.eventId === event.id ? Date.parse(travel.leaveBy) : undefined;
    const leave = travelEnabled && calendar.travelCalendars?.includes(event.calendar) && leaveAt !== undefined;
    if (!event.alertAt && !leave) continue;
    const start = event.allDay ? Temporal.PlainDate.from(event.startsAt).toZonedDateTime(timeZone).epochMilliseconds
      : Date.parse(event.startsAt);
    const until = event.allDay
      ? (event.endsAt ? Temporal.PlainDate.from(event.endsAt) : Temporal.PlainDate.from(event.startsAt).add({ days: 1 }))
        .toZonedDateTime(timeZone).epochMilliseconds
      : Math.max(Date.parse(event.endsAt ?? event.startsAt), start + 60_000);
    const date = new Date(start);
    const day = date.toLocaleDateString(locale, { timeZone, weekday: 'short', month: 'short', day: 'numeric' });
    const stale = calendar.refreshFailed || calendar.data.unavailable?.includes(event.calendar);
    const detail = [day, event.allDay ? 'All day' : formatTime(date, preferences), stale && 'Last known'].filter(Boolean).join(' · ');
    const common = { title: event.title, detail, until };
    if (event.alertAt) notices.push({ ...common, id: 'alarm-' + event.id, icon: CalendarDays,
      label: 'Calendar', at: Date.parse(event.alertAt) });
    // Once triggered, keep the departure visible through the event, even when
    // the route query advances to another destination.
    if (leave) notices.push({ ...common, id: leaveId, icon: Car, label: 'Time to leave',
      at: leaveAt });
  }
  return notices;
}

function useTrackNotice(state: SonosState | undefined, durationMs = 6000) {
  const previous = useRef<{ room: string; key: string } | undefined>(undefined);
  const [notice, setNotice] = useState<Notice>();
  useEffect(() => {
    if (state?.status !== 'ready') {
      previous.current = undefined;
      setNotice(undefined);
      return;
    }
    if (state.transport !== 'PLAYING' || !state.title) return;
    const key = JSON.stringify([state.trackKey, state.title, state.artist]);
    const room = JSON.stringify(state.rooms);
    const last = previous.current;
    previous.current = { room, key };
    if (!last || last.room !== room) {
      setNotice(undefined);
      return;
    }
    if (last.key === key) return;
    const at = Date.now();
    setNotice({ id: 'track-' + at, label: 'Sonos · Now playing', title: state.title, icon: Music2,
      artwork: state.artwork, detail: state.artist || state.rooms.join(', '), at, until: at + durationMs });
  }, [state, durationMs]);
  return state?.status === 'ready' && state.transport === 'PLAYING' ? notice : undefined;
}

function NoticeCard({ notice, exiting, dismiss, remove }: {
  notice: Notice;
  exiting: boolean;
  dismiss: () => void;
  remove: () => void;
}) {
  const { icon: Icon, artwork, label, title, detail } = notice;
  const drag = useRef<{ pointer: number; x: number; y: number; horizontal: boolean } | null>(null);

  function move(event: PointerEvent<HTMLElement>) {
    const start = drag.current;
    if (!start || start.pointer !== event.pointerId || exiting) return;
    const dx = event.clientX - start.x;
    const dy = event.clientY - start.y;
    if (!start.horizontal) {
      if (Math.max(Math.abs(dx), Math.abs(dy)) < 8) return;
      if (Math.abs(dx) <= Math.abs(dy)) {
        drag.current = null;
        return;
      }
      start.horizontal = true;
    }
    const card = event.currentTarget;
    card.dataset.dragging = 'true';
    card.style.setProperty('--drag-x', dx + 'px');
    card.style.setProperty('--exit-x', dx < 0 ? '-110%' : '110%');
    return dx;
  }

  function finish(event: PointerEvent<HTMLElement>) {
    if (drag.current?.pointer !== event.pointerId) return;
    const dx = event.type === 'pointerup' ? move(event) : undefined;
    drag.current = null;
    const card = event.currentTarget;
    delete card.dataset.dragging;
    if (dx !== undefined && Math.abs(dx) >= Math.min(96, Math.max(48, card.offsetWidth * 0.25))) {
      dismiss();
    } else {
      card.style.removeProperty('--drag-x');
      card.style.removeProperty('--exit-x');
    }
  }

  return <div className="notice-row" data-exiting={exiting} inert={exiting}
    onAnimationEnd={(event) => { if (exiting && event.animationName === 'notice-collapse') remove(); }}>
    <div className="notice-slot">
      <article onPointerDown={(event) => {
        if (!event.isPrimary || event.button !== 0 || (event.target as Element).closest('button')) return;
        event.currentTarget.setPointerCapture(event.pointerId);
        drag.current = { pointer: event.pointerId, x: event.clientX, y: event.clientY, horizontal: false };
      }} onPointerMove={move} onPointerUp={finish} onPointerCancel={finish} onLostPointerCapture={finish}>
        <span className="notice-icon"><Icon size={27} aria-hidden="true" />
          {artwork && <img src={artwork} draggable={false} alt="" referrerPolicy="no-referrer" onError={(e) => { e.currentTarget.hidden = true; }} />}
        </span>
        <div><strong>{label}</strong><b>{title}</b><span>{detail}</span></div>
        {notice.open && <Button variant="quiet" className="notice-open" aria-label="Open front-door camera"
          onClick={() => { dismiss(); notice.open?.(); }} />}
        <Button shape="circle" variant="quiet" aria-label={`Dismiss ${label}: ${title}`} onClick={dismiss}>
          <X size={20} aria-hidden="true" />
        </Button>
      </article>
    </div>
  </div>;
}

export function WallNotifications(props: Sources) {
  const track = useTrackNotice(props.sonos, props.durationMs);
  const [history, setHistory] = useState<History>(() => props.persist === false ? {} : readHistory());
  const [, tick] = useReducer((n) => n + 1, 0);
  const now = Date.now();
  const { calendar, preferences, travel, travelEnabled } = props;
  const reminders = useMemo(() => calendarNotices({ calendar, preferences, travel, travelEnabled }, history),
    [calendar, preferences, travel, travelEnabled, history]);
  const { delivery, onCamera } = props;
  const parcel = useMemo<Notice | undefined>(() => delivery?.notice ? {
    id: 'package-' + delivery.at, icon: Package, label: 'Front door', title: 'Package delivered',
    detail: formatTime(new Date(delivery.at), preferences) + ' · View camera',
    at: delivery.notice, until: delivery.notice + (props.durationMs ?? 10_000), open: onCamera,
    artwork: delivery.image ? deliveryImage(delivery.at) : undefined,
  } : undefined, [delivery, onCamera, preferences, props.durationMs]);
  const notices = [...(parcel ? [parcel] : []), ...(track ? [track] : []), ...reminders];
  const active = notices.filter(({ id, at, until }) => !history[id]?.dismissed && at <= now && now < until);
  const next = notices.reduce((time, { at, until }) => Math.min(time,
    at > now ? at : Infinity, until > now ? until : Infinity), Infinity);

  useEffect(() => {
    if (!Number.isFinite(next)) return;
    const timer = setTimeout(tick, Math.min(2_147_483_647, Math.max(0, next - Date.now())));
    return () => clearTimeout(timer);
  }, [next]);

  function remember(id: string, until: number, dismissed: boolean) {
    setHistory((old) => {
      const live = Object.entries(old).filter(([, entry]) => entry.until > Date.now());
      return { ...Object.fromEntries(live), [id]: { until, dismissed } };
    });
  }

  const departure = active.find(({ id }) => id.startsWith('leave-') && !history[id]);
  useEffect(() => {
    if (departure) remember(departure.id, departure.until, false);
  }, [departure]);
  useEffect(() => {
    if (props.persist === false) return;
    try {
      const live = Object.entries(history).filter(([id, entry]) => !id.startsWith('track-') && entry.until > Date.now());
      localStorage.setItem(historyKey, JSON.stringify(Object.fromEntries(live)));
    } catch { /* Dismissals still work in memory. */ }
  }, [history, props.persist]);

  // Keep departing cards in their original slots while the stack closes up.
  const [retained, setRetained] = useState(active);
  const rows = [...active];
  const exiting = new Set<string>();
  if (window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) {
    retained.forEach((notice, index) => {
      if (!props.sonos && notice.id.startsWith('track-')) return;
      if (!active.some(({ id }) => notice.id === id)) {
        exiting.add(notice.id);
        rows.splice(index, 0, notice);
      }
    });
  }
  if (rows.length !== retained.length || rows.some((notice, i) => notice !== retained[i])) {
    setRetained(rows);
  }

  const stack = <aside className="wall-notifications" aria-label="Notifications" aria-live="polite" aria-relevant="additions">
    {rows.map((notice) => <NoticeCard key={notice.id} notice={notice} exiting={exiting.has(notice.id)}
      dismiss={() => remember(notice.id, notice.until, true)}
      remove={() => setRetained((current) => current.filter(({ id }) => id !== notice.id))} />)}
  </aside>;
  return props.overlayHost ? createPortal(stack, props.overlayHost) : stack;
}
