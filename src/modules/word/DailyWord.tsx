import { useEffect, useRef, useState } from 'react';
import { Temporal } from 'temporal-polyfill';
import { Image, SkipForward } from 'lucide-react';
import { useWallPageActive } from '../../lib/wallPageActivity';
import { useCalendarDate } from '../today/useCalendar';
import { Button, DialogCloseButton } from '../../ui/Controls';
import { DialogPanel, Panel } from '../../ui/Panel';
import { readDeck, saveDeck, skip, type Word } from './deck';
import { meanings } from './words';
import { pictures } from './pictures';
import { Cartoon } from './Cartoon';
import './word.css';

export function DailyWord({ timeZone, sample }: { timeZone: string; sample?: Word }) {
  const active = useWallPageActive();
  const date = Temporal.PlainDate.from(useCalendarDate(timeZone, active && !sample));
  return <WordDeck key={sample ?? date.year} year={date.year} index={sample ? 0 : date.dayOfYear - 1} sample={sample} />;
}

function WordDeck({ year, index, sample }: { year: number; index: number; sample?: Word }) {
  const [deck, setDeck] = useState<Word[]>(() => sample ? [sample, 'skedaddle', 'guffaw'] : readDeck(year, index));
  useEffect(() => {
    if (!sample) saveDeck(year, deck);
  }, [deck, sample, year]);
  return <WordCard word={deck[index]} onSkip={() => setDeck(current => skip(current, index))} />;
}

export function WordCard({ word, onSkip }: { word: Word; onSkip: () => void }) {
  const [revealedWord, setRevealedWord] = useState<Word | null>(null);
  const revealed = revealedWord === word;
  const trigger = useRef<HTMLButtonElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const picture = pictures[word];
  return <Panel as="article" className="module daily-word" aria-label="Word of the Day">
    <span>Word of the Day</span>
    <div aria-live="polite" aria-atomic="true">
      <h2 style={{ fontSize: `min(calc(2.6 * var(--type-body)), ${Math.min(14, 145 / word.length)}cqi)` }}>{word}</h2>
      <p>{meanings[word]}</p>
    </div>
    <Button ref={trigger} className="ui-module-trigger" variant="quiet" aria-expanded={revealed}
      aria-label={revealed ? 'Hide skip button' : 'Show skip button'}
      onClick={() => setRevealedWord(revealed ? null : word)} />
    <div className="word-actions">
      {revealed && <Button variant="quiet" shape="circle" aria-label="Skip word" onClick={() => {
        setRevealedWord(null);
        trigger.current?.focus({ preventScroll: true });
        onSkip();
      }}><SkipForward size={20} aria-hidden="true" /></Button>}
      {picture && <Button variant="soft" aria-label={`Picture of ${word}`} aria-haspopup="dialog"
        onClick={() => dialog.current?.showModal()}><Image size={19} /><span>Picture</span></Button>}
    </div>
    {picture && <DialogPanel key={word} ref={dialog} className="word-picture" aria-label={word}>
      <form method="dialog"><strong>{word}</strong><DialogCloseButton /></form>
      <Cartoon picture={picture} />
    </DialogPanel>}
  </Panel>;
}
