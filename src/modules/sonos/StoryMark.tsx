import { AudioLines, ChartNoAxesColumnIncreasing, UsersRound } from 'lucide-react';
import type { SleeveFact } from './types';

export const storyTitles = {
  Artist: 'About the artist', Charts: 'Chart history', 'Behind the music': 'Behind the music',
};

export function StoryMark({ fact }: { fact: SleeveFact }) {
  const Icon = fact.topic === 'Artist' ? UsersRound : fact.topic === 'Charts' ? ChartNoAxesColumnIncreasing : AudioLines;
  // Highlight only explicit rankings or total runs. Weeks at a position are different.
  const peak = fact.topic === 'Charts' && fact.text.match(/\b(?:peaked at|peak of)\s+(?:number\s+|no\.\s*|#)([1-9]\d{0,2})\b/i);
  const run = fact.topic === 'Charts' && fact.text.match(/\b(?:charted for|spent) (\d{1,3}) weeks(?: on (?:the )?[^.,;]*chart\b|[.!]|$)/i);
  return <span className="story-mark" aria-hidden="true">
    {peak ? <><b>#{peak[1]}</b>Peak</> : run ? <><b>{run[1]}</b>Weeks</> : <Icon size="48%" />}
  </span>;
}
