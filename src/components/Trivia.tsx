import { useEffect, useState, type CSSProperties } from 'react';
import { defaultTriviaTopics, type TriviaTopic } from '../domain/screenSaver';
import { popCulture, worldEvents } from './triviaDeck';
import { advanceRotation, readHistory, saveHistory, startRotation } from './triviaRotation';
import './trivia.css';

const guessSeconds = 15;
const answerSeconds = 8;

const decks = { 'pop-culture': popCulture, 'world-events': worldEvents };

type Props = { topics?: TriviaTopic[]; preview?: boolean };

export function Trivia({ topics = defaultTriviaTopics, preview = false }: Props) {
  const historyKey = preview ? 'daylight.trivia-preview' : 'daylight.trivia';
  return <TriviaRounds key={historyKey + topics.join()} topics={topics} historyKey={historyKey} />;
}

function TriviaRounds({ topics, historyKey }: { topics: TriviaTopic[]; historyKey: string }) {
  const [deck] = useState(() => topics.flatMap((topic) => decks[topic]));
  const [rotation, setRotation] = useState(() => startRotation(deck, readHistory(historyKey)));
  const [revealed, setRevealed] = useState(false);
  const card = rotation.order[rotation.index];

  useEffect(() => saveHistory(historyKey, rotation.seen), [historyKey, rotation]);
  useEffect(() => {
    const timer = window.setTimeout(() => {
      if (revealed) setRotation(advanceRotation(deck, rotation));
      setRevealed(!revealed);
    }, (revealed ? answerSeconds : guessSeconds) * 1000);
    return () => window.clearTimeout(timer);
  }, [deck, rotation, revealed]);

  return <section className="trivia" aria-label="Trivia" data-tone={rotation.index % 5}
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
