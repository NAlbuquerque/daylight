import { useState } from 'react';
import { Button } from '../ui/Controls';
import { guideTopics } from './guide';
import { Reader, ReaderPages } from './Reader';

const chapters = [
  { id: 'start', title: 'Getting started', topics: ['wall-dock', 'dashboard-shortcut', 'scroll-panels', 'wall-notifications', 'app-tray-order', 'phone-console'] },
  { id: 'dashboard', title: 'Dashboard & display', topics: ['arrange', 'dashboard-pet', 'hidden-modules', 'appearance', 'display-orientation', 'auto-rotate-display', 'regional-settings', 'clock', 'time-weather', 'word'] },
  { id: 'calendar', title: 'Calendar & meals', topics: ['calendar-app', 'today-settings', 'family-profiles', 'today-look-ahead', 'next-up', 'today-travel', 'meals'] },
  { id: 'boards', title: 'Boards & photos', topics: ['letter-board', 'whiteboard', 'photos', 'screen-saver'] },
  { id: 'home', title: 'Home & weather', topics: ['indoor-home', 'front-door', 'weather-app', 'presence-display'] },
  { id: 'media', title: 'Music, video & games', topics: ['wall-audio', 'sonos', 'send-youtube', 'tic-tac-toe', 'quick-turn', 'four-in-a-row', 'shuffleboard', 'plinko', 'boxing', 'trivia', 'remote-play', 'batocera'] },
  { id: 'admin', title: 'Updates & maintenance', topics: ['administration', 'update-troubleshooting', 'pi-shutdown', 'kiosk-mode', 'wall-recovery', 'activity', 'server-setup', 'demo-modules'] },
];

function Manual() {
  const [index, setIndex] = useState(0);
  const chapter = chapters[index];
  return <ReaderPages label="Contents" pages={chapters} selected={chapter.id}
    onSelect={(id) => setIndex(chapters.findIndex((item) => item.id === id))}>
    <small>Chapter {index + 1} of {chapters.length}</small>
    <h2>{chapter.title}</h2>
    {chapter.topics.map((id) => {
      const topic = guideTopics.find((topic) => topic.id === id)!;
      return <section key={id}>
        <h3>{topic.title}</h3>
        {topic.summary.split('\n').map((paragraph) => <p key={paragraph}>{paragraph}</p>)}
      </section>;
    })}
    <footer>
      {index > 0 && <Button onClick={() => setIndex(index - 1)}>Previous chapter</Button>}
      {index < chapters.length - 1 && <Button variant="soft" onClick={() => setIndex(index + 1)}>Next chapter</Button>}
    </footer>
  </ReaderPages>;
}

export function HelpGuide() {
  return <Reader><Manual /></Reader>;
}
