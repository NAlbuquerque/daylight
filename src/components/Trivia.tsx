import { useEffect, useState, type CSSProperties } from 'react';
import { defaultTriviaTopics, type TriviaTopic } from '../domain/screenSaver';
import { popCulture, worldEvents, type Card } from './triviaDeck';
import './trivia.css';

const guessSeconds = 15;
const answerSeconds = 8;

const decks = { 'pop-culture': popCulture, 'world-events': worldEvents };

function draw(deck: Card[], remaining = deck, previous?: Card) {
  const pool = remaining.length ? [...remaining] : [...deck];
  let index = Math.floor(Math.random() * pool.length);
  if (pool[index] === previous) index = (index + 1) % pool.length;
  const [card] = pool.splice(index, 1);
  return { card, remaining: pool, revealed: false };
}

export function Trivia({ topics = defaultTriviaTopics }: { topics?: TriviaTopic[] }) {
  return <TriviaRounds key={topics.join()} topics={topics} />;
}

function TriviaRounds({ topics }: { topics: TriviaTopic[] }) {
  const [deck] = useState(() => topics.flatMap((topic) => decks[topic]));
  const [round, setRound] = useState(() => draw(deck));
  const { card, remaining, revealed } = round;
  useEffect(() => {
    const timer = window.setTimeout(() => {
      setRound(round.revealed ? draw(deck, round.remaining, round.card) : { ...round, revealed: true });
    }, (round.revealed ? answerSeconds : guessSeconds) * 1000);
    return () => window.clearTimeout(timer);
  }, [deck, round]);

  return <section className="trivia" aria-label="Trivia" data-tone={remaining.length % 5}
    data-revealed={revealed} style={{ '--answer-duration': `${answerSeconds}s` } as CSSProperties}>
    <div className="trivia-art" aria-hidden="true">
      <card.icon strokeWidth={1.65} />
    </div>
    <div className="trivia-category">{card.category}</div>
    <div aria-live="polite" aria-atomic="true">
      <p className="trivia-question">{card.question}</p>
      <div className="trivia-result">
        {revealed ? <strong>{card.answer}</strong> :
          <div className="trivia-track" aria-label={`Answer in ${guessSeconds} seconds`} role="timer">
            <div style={{ animationDuration: `${guessSeconds}s` }} />
          </div>}
      </div>
    </div>
  </section>;
}
