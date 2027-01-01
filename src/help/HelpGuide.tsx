import { useLayoutEffect, useRef, useState } from 'react';
import { Button } from '../ui/Controls';
import { FeatureTour } from './FeatureTour';
import { guideTopics } from './guide';
import { Reader, ReaderPages } from './Reader';

const chapters = [
  { id: 'start', title: 'Getting started', topics: ['wall-dock', 'dashboard-shortcut', 'scroll-panels', 'wall-startup', 'wall-notifications', 'app-tray-order', 'phone-console'] },
  { id: 'dashboard', title: 'Dashboard & display', topics: ['arrange', 'dashboard-pet', 'hidden-modules', 'appearance', 'display-orientation', 'auto-rotate-display', 'regional-settings', 'clock', 'time-weather', 'word'] },
  { id: 'calendar', title: 'Calendar & meals', topics: ['calendar-app', 'today-settings', 'family-profiles', 'today-look-ahead', 'next-up', 'today-travel', 'meals'] },
  { id: 'boards', title: 'Boards & photos', topics: ['letter-board', 'whiteboard', 'photos', 'screen-saver'] },
  { id: 'home', title: 'Home & weather', topics: ['indoor-home', 'front-door', 'weather-app', 'presence-display'] },
  { id: 'media', title: 'Music, video & games', topics: ['wall-audio', 'sonos', 'send-youtube', 'tic-tac-toe', 'quick-turn', 'four-in-a-row', 'shuffleboard', 'plinko', 'boxing', 'trivia', 'one-second', 'remote-play', 'batocera'] },
  { id: 'admin', title: 'Updates & maintenance', topics: ['administration', 'update-troubleshooting', 'pi-shutdown', 'kiosk-mode', 'wall-recovery', 'activity', 'server-setup', 'demo-modules'] },
];

function Manual({ topic: initialTopic }: { topic?: string }) {
  const [index, setIndex] = useState(() => initialTopic ? chapters.findIndex(chapter => chapter.topics.includes(initialTopic)) : 0);
  const target = useRef<HTMLHeadingElement>(null);
  const chapter = chapters[index];
  useLayoutEffect(() => {
    target.current?.focus();
    target.current?.scrollIntoView({ block: 'start' });
  }, []);
  return <ReaderPages label="Contents" pages={chapters} selected={chapter.id}
    onSelect={(id) => setIndex(chapters.findIndex((item) => item.id === id))}>
    <small>Chapter {index + 1} of {chapters.length}</small>
    <h2>{chapter.title}</h2>
    {chapter.topics.map((id) => {
      const topic = guideTopics.find((topic) => topic.id === id)!;
      return <section key={id}>
        <h3 tabIndex={-1} ref={id === initialTopic ? target : undefined}>{topic.title}</h3>
        {topic.summary.split('\n').map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
      </section>;
    })}
    <footer>
      {index > 0 && <Button onClick={() => setIndex(index - 1)}>Previous chapter</Button>}
      {index < chapters.length - 1 && <Button variant="soft" onClick={() => setIndex(index + 1)}>Next chapter</Button>}
    </footer>
  </ReaderPages>;
}

export function HelpGuide({ tour = false }: { tour?: boolean }) {
  const [manual, setManual] = useState<{ topic?: string }>();
  if (!tour) return <Reader><Manual /></Reader>;

  return <Reader onClose={() => setManual(undefined)} navigation={
    <nav aria-label="Daylight sections" className="tour-navigation">
      <Button variant="quiet" aria-pressed={!manual} onClick={() => setManual(undefined)}>Feature tour</Button>
      <Button variant="quiet" aria-pressed={!!manual} onClick={() => setManual({})}>Help manual</Button>
    </nav>
  }>
    <FeatureTour hidden={!!manual} onRead={topic => setManual({ topic })} />
    {manual && <Manual topic={manual.topic} />}
  </Reader>;
}
