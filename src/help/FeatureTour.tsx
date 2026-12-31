import {
  ArrowDown, ArrowRight, BellRing, Gamepad2, Target, Zap, CalendarDays, CloudSun, Cpu, Disc3, HardDrive, House,
  LayoutGrid, MessageSquareText, Monitor, Smartphone,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { hardware, introduction, previews, tour, tourGroups } from '../../website/src/tour';
import { Button } from '../ui/Controls';
import './tour.css';

const moreFeatures = [
  ['meals', 'Meals'], ['photos', 'Photos'], ['whiteboard', 'Whiteboard'],
  ['front-door', 'Front door'], ['send-youtube', 'Wall video'], ['trivia', 'Trivia'], ['remote-play', 'PS5 Remote Play'], ['batocera', 'Retro games'],
  ['dashboard-pet', 'Daily briefing'], ['next-up', 'Countdown'], ['screen-saver', 'Screen saver'],
];

const icons = { BellRing, Gamepad2, Target, Zap, LayoutGrid, CalendarDays, CloudSun, Disc3, MessageSquareText, House, Cpu, Monitor, Smartphone, HardDrive };

function TourGroup({ title, features, onRead }: typeof tourGroups[number] & { onRead: (topic: string) => void }) {
  const [selected, setSelected] = useState<typeof tour[number]>(features[0]);
  return (
    <section className="tour-features" aria-label={title}>
      <div>
        <h2>{title}</h2>
        {features.map(feature => {
          const Icon = icons[feature.icon];
          return <div key={feature.id} className="tour-feature">
            <Button variant="quiet" aria-expanded={selected === feature} onClick={() => setSelected(feature)}>
              <Icon aria-hidden="true" />{feature.name}
            </Button>
            {selected === feature && <div aria-live="polite">
              <p>{feature.text}</p>
              <Button variant="soft" aria-label={`Read the guide for ${feature.name}`} onClick={() => onRead(feature.id)}>
                Read the guide <ArrowRight size={18} aria-hidden="true" />
              </Button>
            </div>}
          </div>;
        })}
      </div>
      <img className="tour-screen" loading="lazy" width="1080" height="1920" src={selected.image} alt={selected.alt} />
    </section>
  );
}

export function FeatureTour({ hidden, onRead }: { hidden: boolean; onRead: (topic: string) => void }) {
  const features = useRef<HTMLDivElement>(null);
  return <div className="feature-tour" hidden={hidden}>
    <section className="tour-sky">
      <div>
        <h2>Your family’s day,<br /> at a glance.</h2>
        <p>{introduction}</p>
        <Button variant="primary" onClick={() => {
          features.current?.focus({ preventScroll: true });
          features.current?.scrollIntoView();
        }}>
          Explore features <ArrowDown size={20} aria-hidden="true" />
        </Button>
      </div>
      <img className="tour-hero-screen" src={previews.dashboard.image} alt={previews.dashboard.alt} />
    </section>
    <div className="tour-groups" ref={features} tabIndex={-1}>
      {tourGroups.map(group => <TourGroup key={group.title} {...group} onRead={onRead} />)}
    </div>
    <section className="tour-more">
      <h2>More to explore</h2>
      <div>
        {moreFeatures.map(([id, title]) => <Button key={id} onClick={() => onRead(id)}>
          {title} <ArrowRight size={18} aria-hidden="true" />
        </Button>)}
      </div>
    </section>
    <section className="tour-kit">
      <h2>What you’ll need</h2>
      <p>Daylight runs on your own hardware. Connected services like Sonos and Home Assistant are optional.</p>
      <div>
        {hardware.map(([icon, title, text]) => {
          const Icon = icons[icon];
          return <article key={title}>
            <Icon size={30} aria-hidden="true" />
            <h3>{title}</h3>
            <p>{text}</p>
          </article>;
        })}
      </div>
    </section>
  </div>;
}
