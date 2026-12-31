import { Trophy } from 'lucide-react';
import type { RegionalPreferences } from '../domain/dashboard';
import { ScoreDialog } from './ScoreDialog';
import { useEffect, useState } from 'react';
import { useWallPageActive } from '../lib/wallPageActivity';

import { Button } from '../ui/Controls';
import { GameActions } from './GameFrame';
import { useGameEffects } from './useGameEffects';
import './one-second.css';

const key = 'daylight.one-second';
const miss = (ms: number) => Math.abs(1000 - ms);
const seconds = (ms: number) => (ms / 1000).toFixed(3);

function readScore(): { attempts: number; best: number | null } {
  try {
    const score = JSON.parse(localStorage.getItem(key) ?? 'null');
    if (Number.isSafeInteger(score?.attempts) && score.attempts > 0 &&
        Number.isSafeInteger(score.best) && score.best >= 0) return score;
  } catch { /* Storage is optional. */ }
  return { attempts: 0, best: null };
}

export function OneSecond({ onHelp, preferences }: { onHelp: () => void; preferences?: RegionalPreferences }) {
  const active = useWallPageActive();
  const effects = useGameEffects(active);
  const [score, setScore] = useState(readScore);
  const [start, setStart] = useState<number | null>(null);
  const [result, setResult] = useState<number | null>(null);
  const [dialog, setDialog] = useState<'scores' | number | null>(null);
  const running = start !== null;

  useEffect(() => {
    if (!active) setStart(null);
    function hide() {
      if (document.hidden) setStart(null);
    }
    document.addEventListener('visibilitychange', hide);
    return () => document.removeEventListener('visibilitychange', hide);
  }, [active]);

  function restart() {
    setStart(null);
    setResult(null);
    effects.setCelebrating(false);
  }

  function tap(now: number) {
    if (!active) return;
    effects.sound(running ? 'O' : 'X');
    if (start === null) {
      effects.setCelebrating(false);
      setResult(null);
      setStart(now);
      return;
    }
    const ms = Math.round(now - start);
    const best = score.best === null || miss(ms) < miss(score.best) ? ms : score.best;
    const next = { attempts: score.attempts + 1, best };
    setStart(null);
    setResult(ms);
    setScore(next);
    effects.setCelebrating(miss(ms) <= 50);
    if (miss(ms) <= 50) setDialog(Date.now());
    try { localStorage.setItem(key, JSON.stringify(next)); } catch { /* Keep the session score. */ }
  }

  const cue = running ? 'Tap to stop' : result === null ? 'Tap to start' : 'Tap to try again';
  const feedback = result === null ? 'Tap twice, one second apart' : result === 1000
    ? 'Perfect!' : miss(result) + ' ms ' + (result < 1000 ? 'early' : 'late');
  return (
    <section className="game-frame one-second" aria-label="One Second">
      {effects.celebrating && <canvas ref={effects.confetti} aria-hidden="true" />}
      <h1>One Second</h1>
      <div className="second-reading" role="status" aria-atomic="true">
        <strong>{running ? '?.???' : seconds(result ?? 0)}<small> s</small></strong>
        {feedback}
      </div>
      <div className="second-dial">
        <button type="button" onPointerDown={event => {
          if (event.isPrimary && event.button === 0) tap(event.timeStamp);
        }} onClick={event => { if (event.detail === 0) tap(event.timeStamp); }}
          onKeyDown={event => {
            if (event.key === ' ' || event.key === 'Enter') {
              event.preventDefault();
              if (!event.repeat) tap(event.timeStamp);
            }
          }}>
          <svg viewBox="0 0 450 260" aria-hidden="true" stroke="#201d29" strokeWidth="5" strokeLinejoin="round" strokeLinecap="round">
          <ellipse cx="231" cy="197" rx="159" ry="58" stroke="none" fill="var(--line-subtle)"/>
          <path fill="#393544" d="M67 148a158 76 0 0 1 316 0v21a158 76 0 0 1-316 0Z"/>
          <ellipse cx="225" cy="148" rx="158" ry="76" fill="#686375"/>
          <ellipse cx="225" cy="144" rx="137" ry="65" fill="#201d29"/>
          <g className="second-cap">
          <path fill="#cf2d37" d="M98 95a127 72 0 0 1 254 0v39a127 65 0 0 1-254 0Z"/>
          <path stroke="#ff6358" strokeWidth="9" d="M120 132v28m15-20v32"/>
          <ellipse cx="225" cy="94" rx="127" ry="72" fill="#ff5148"/>
          <path d="M115 92C122 47 218 16 304 51" stroke="#ff8b75" strokeWidth="9" fill="none"/>
          <path d="M133 71q12-14 36-20m17-5 6-1" stroke="#ffe6cb" strokeWidth="9" fill="none"/>
          <g fill="#201d29" stroke="none" className="second-eyes"><ellipse cx="182" cy="95" rx="10" ry="15"/><ellipse cx="268" cy="95" rx="10" ry="15"/></g>
          <path d={running ? 'M218 113a7 9 0 1 0 14 0a7 9 0 1 0-14 0' :
            result !== null && miss(result) > 150 ? 'M211 118q14-15 28 0' : 'M209 107q16 23 32 0'} fill="none" strokeWidth="6"/>
          <g stroke="none" fill="#ff9b8c"><ellipse cx="161" cy="114" rx="13" ry="7"/><ellipse cx="289" cy="114" rx="13" ry="7"/></g>
          </g>
          <g strokeWidth="4" fill="#ffda48">
          <path d="M45 98q4 24 22 26-18 3-22 26-4-23-22-26 18-2 22-26Z"/>
          <path d="M389 22q4 24 23 27-19 4-23 26-4-22-23-26 19-3 23-27Z"/>
          <path d="M404 174q2 14 13 17-11 2-13 16-3-14-14-16 11-3 14-17Z"/>
          <path d="M83 68 57 55m42-6L84 25M380 101l20-10m-14 28 29 1"/>
          </g></svg>
          {cue}
        </button>
      </div>
      <dl>
        <div><dt>Attempts</dt><dd>{score.attempts}</dd></div>
        <div><dt>Best time</dt><dd>{score.best === null ? '—' : seconds(score.best) + ' s'}</dd></div>
        <div><dt>Off by</dt><dd>{score.best === null ? '—' : miss(score.best) + ' ms'}</dd></div>
      </dl>
      <GameActions effects={effects} finished={false} restart={restart} action={
        <Button variant="soft" onClick={() => { setStart(null); setDialog('scores'); }}><Trophy size={20} /> High scores</Button>
      } onHelp={onHelp} />
      {dialog !== null && <ScoreDialog preferences={preferences} result={result}
        date={dialog} close={() => setDialog(null)} />}
    </section>
  );
}
