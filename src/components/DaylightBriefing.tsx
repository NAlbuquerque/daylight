import { Bell, CalendarDays, CloudSun, PartyPopper, TriangleAlert, Umbrella, Utensils } from 'lucide-react';
import { useLayoutEffect, useRef, useState } from 'react';
import type { BriefingTip } from '../agent/tips';
import { DialogPanel } from '../ui/Panel';
import { Button, DialogCloseButton } from '../ui/Controls';

const icons = { plan: CalendarDays, meal: Utensils, rain: Umbrella, weather: CloudSun,
  reminder: Bell, celebration: PartyPopper, alert: TriangleAlert };

interface Props {
  bubble: HTMLButtonElement;
  lines: string[];
  hourly: string[];
  summary?: BriefingTip[];
  preparedAt?: string;
  preparing: boolean;
  onOpenCalendar?: () => void;
  onOpenWeather?: () => void;
  onClose: () => void;
}

function animateBubble(panel: HTMLDialogElement, closing = false) {
  if (!window.matchMedia?.('(prefers-reduced-motion: no-preference)').matches) return;
  return panel.animate?.([
    { clipPath: 'inset(calc(100% - var(--bubble-height)) 0 0 calc(100% - var(--bubble-width)) round 22px 22px 4px 22px)' },
    { clipPath: 'inset(0 0 0 0 round 22px 22px 4px 22px)' },
  ], { duration: closing ? 150 : 230, direction: closing ? 'reverse' : 'normal', easing: 'cubic-bezier(.2,.8,.25,1)' });
}

export function DaylightBriefing({ bubble, lines, hourly, summary, preparedAt, preparing, onOpenCalendar, onOpenWeather, onClose }: Props) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [view, setView] = useState<'summary' | 'details' | 'hours'>('summary');

  useLayoutEffect(() => {
    const panel = dialog.current!;
    function position() {
      const rect = bubble.getBoundingClientRect();
      panel.style.setProperty('--bubble-right', (window.innerWidth - rect.right) + 'px');
      panel.style.setProperty('--bubble-bottom', (window.innerHeight - rect.bottom) + 'px');
      panel.style.setProperty('--bubble-width', rect.width + 'px');
      panel.style.setProperty('--bubble-height', rect.height + 'px');
    }
    position();
    panel.showModal();
    const animation = animateBubble(panel);
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(position);
    observer?.observe(bubble);
    window.addEventListener('resize', position);
    return () => {
      animation?.cancel();
      observer?.disconnect();
      window.removeEventListener('resize', position);
    };
  }, [bubble]);

  function collapse() {
    const panel = dialog.current!;
    if (panel.dataset.closing) return;
    panel.dataset.closing = 'true';
    const animation = animateBubble(panel, true);
    if (animation) animation.onfinish = () => panel.close();
    else panel.close();
  }

  function followUp(open: () => void) {
    onClose();
    open();
  }

  const hours = view === 'hours' && hourly.length > 0;
  const tips = !hours && view !== 'details' ? summary : undefined;
  return (
    <DialogPanel ref={dialog} className="pet-briefing" aria-label="Today’s briefing" onClose={onClose}
      onCancel={event => { event.preventDefault(); collapse(); }}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) collapse();
      }}>
      <form method="dialog" onSubmit={event => { event.preventDefault(); collapse(); }}>
        <div>
          <h2>{hours ? 'Hourly weather' : 'Today'}</h2>
          {tips && preparedAt && <small>Updated {preparedAt}</small>}
        </div>
        <DialogCloseButton />
      </form>
      <div className="briefing-body" aria-live="polite" key={view}>
        {preparing && !hours && <p>Preparing your summary…</p>}
        {tips ? <ul className="briefing-tips">{tips.map(({ topic, title, text }, index) => {
          const Icon = icons[topic];
          return <li key={index} data-topic={topic}>
            <span aria-hidden="true"><Icon size={24} /></span>
            <div><strong>{title}</strong><p>{text}</p></div>
          </li>;
        })}</ul> : lines.length > 1 ? <ul>{(hours ? hourly : lines.slice(1)).map((line, index) => <li key={index}>{line}</li>)}</ul>
          : <p>No updates yet today.</p>}
      </div>
      <div className="briefing-actions">
        {hourly.length > 0 && <Button onClick={() => setView(hours ? 'summary' : 'hours')}>
          {hours ? 'Back to today' : 'Hourly weather'}
        </Button>}
        {onOpenWeather && (hours || !hourly.length) && <Button onClick={() => followUp(onOpenWeather)}>Weather</Button>}
        {onOpenCalendar && <Button onClick={() => followUp(onOpenCalendar)}>Calendar</Button>}
        {summary && !hours && <Button onClick={() => setView(tips ? 'details' : 'summary')}>{tips ? 'Details' : 'Summary'}</Button>}
      </div>
    </DialogPanel>
  );
}
