import { ArrowLeft, ArrowRight, BookOpen, Brain, Check, ChevronRight, Clapperboard, Earth, Gamepad2, Music, Palette, Shuffle, Sparkles, Tv, X } from 'lucide-react';
import { useCallback, useEffect, useRef, useState, type CSSProperties } from 'react';
import { defaultTriviaTopics, type TriviaTopic } from '../domain/screenSaver';
import { useWallPageActive } from '../lib/wallPageActivity';
import { Button } from '../ui/Controls';
import { popCulture, worldEvents, type Card } from './triviaDeck';
import { advanceRotation, readHistory, saveHistory, shuffle, startRotation } from './triviaRotation';
import './trivia.css';

const guessSeconds = 15;
const answerSeconds = 8;

const decks = { 'pop-culture': popCulture, 'world-events': worldEvents };
const gameDecks = [
  { label: 'All topics', Icon: Shuffle, cards: [...popCulture, ...worldEvents] },
  { label: 'Pop culture', Icon: Sparkles, cards: popCulture },
  { label: 'World events', Icon: Earth, cards: worldEvents },
  ...Object.entries({
    Movies: Clapperboard, Music, Television: Tv, Games: Gamepad2, Animation: Palette, 'Books & comics': BookOpen,
  }).map(([label, Icon]) => ({ label, Icon, cards: popCulture.filter(card => card.category === label) })),
];

export function TriviaGame() {
  const [deck, setDeck] = useState<Card[]>();
  return <section className="trivia-game" aria-label="Trivia game">
    {deck ? <>
      <Button className="trivia-back" onClick={() => setDeck(undefined)}><ArrowLeft /> Topics</Button>
      <TriviaRounds deck={deck} historyKey="daylight.trivia-game" interactive />
    </> : <div className="trivia trivia-launch">
      <div className="trivia-art" aria-hidden="true"><Brain /></div>
      <h1>Trivia</h1>
      <p>Pick a topic. You have {guessSeconds} seconds per question.</p>
      <div className="trivia-topics">
        {gameDecks.map(({ label, Icon, cards }) =>
          <Button key={label} onClick={() => setDeck(cards)}>
            <Icon aria-hidden="true" />{label}<ChevronRight aria-hidden="true" />
          </Button>)}
      </div>
    </div>}
  </section>;
}

type Props = { topics?: TriviaTopic[]; preview?: boolean };

export function Trivia({ topics = defaultTriviaTopics, preview = false }: Props) {
  const historyKey = preview ? 'daylight.trivia-preview' : 'daylight.trivia';
  return <TriviaRounds key={historyKey + topics.join()} deck={topics.flatMap(topic => decks[topic])} historyKey={historyKey} />;
}

function TriviaRounds({ deck, historyKey, interactive = false }: { deck: Card[]; historyKey: string; interactive?: boolean }) {
  const [rotation, setRotation] = useState(() => startRotation(deck, readHistory(historyKey)));
  const card = rotation.order[rotation.index];
  useEffect(() => saveHistory(historyKey, rotation.seen), [historyKey, rotation]);
  const next = useCallback(() => setRotation(current => advanceRotation(deck, current)), [deck]);
  return <TriviaCard key={card.question} card={card} tone={rotation.index % 5} interactive={interactive} next={next} />;
}

function TriviaCard({ card, tone, interactive, next }: {
  card: Card; tone: number; interactive: boolean; next: () => void;
}) {
  const active = useWallPageActive();
  const [choices] = useState(() => interactive ? shuffle([card.answer, ...card.alternatives]) : []);
  // An unanswered question is undefined until the timer expires (null) or a player chooses.
  const [selection, select] = useState<string | null>();
  const revealed = selection !== undefined;
  const [seconds, setSeconds] = useState(answerSeconds);
  const remaining = useRef({ guess: guessSeconds * 1000, answer: answerSeconds * 1000 });

  useEffect(() => {
    if (!active) return;
    const phase = revealed ? 'answer' : 'guess';
    const times = remaining.current;
    const start = performance.now();
    const deadline = start + times[phase];
    let timer: number;
    function tick() {
      const left = deadline - performance.now();
      if (left <= 0) {
        if (revealed) next();
        else select(null);
        return;
      }
      if (interactive && revealed) {
        const count = Math.ceil(left / 1000);
        setSeconds(count);
        timer = window.setTimeout(tick, left - (count - 1) * 1000);
      } else {
        timer = window.setTimeout(tick, left);
      }
    }
    tick();
    return () => {
      window.clearTimeout(timer);
      times[phase] -= performance.now() - start;
    };
  }, [active, interactive, next, revealed]);

  return <section className="trivia" aria-label="Trivia" data-tone={tone} data-paused={!active}
    data-revealed={revealed} style={{ '--answer-duration': `${answerSeconds}s` } as CSSProperties}>
    <div className="trivia-art" aria-hidden="true">
      <card.icon strokeWidth={1.65} />
    </div>
    <div className="trivia-category">{card.category}</div>
    <div aria-live="polite" aria-atomic="true">
      <p className="trivia-question">{card.question}</p>
      <div className="trivia-result">
        {revealed ? <strong>{interactive
          ? selection === null ? 'Time’s up!' : selection === card.answer ? 'Correct!' : 'Not quite!'
          : card.answer}</strong> :
          <div className="trivia-track" aria-label={`Answer in ${guessSeconds} seconds`} role="timer">
            <div style={{ animationDuration: `${guessSeconds}s` }} />
          </div>}
      </div>
      {interactive && revealed && <span className="trivia-announcement">Answer: {card.answer}</span>}
    </div>
    {interactive && <div className="trivia-choices">
      {choices.map((choice, index) => {
        const correct = revealed && choice === card.answer;
        const wrong = !correct && choice === selection;
        return <Button key={choice} data-correct={correct} data-wrong={wrong} disabled={revealed || !active}
          onClick={() => select(choice)}>
          <span aria-hidden="true">{correct ? <Check /> : wrong ? <X /> : 'ABC'[index]}</span>
          {choice}
        </Button>;
      })}
    </div>}
    {interactive && <div className="trivia-advance">
      {revealed && <>
        <Button disabled={!active} onClick={next}>Next question <ArrowRight aria-hidden="true" /></Button>
        <span role="timer">Advances automatically in {seconds}s</span>
      </>}
    </div>}
  </section>;
}
