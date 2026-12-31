import { Circle, Timer, X } from 'lucide-react';
import { useId, useLayoutEffect, useRef } from 'react';
import { Button } from '../ui/Controls';
import { DialogPanel } from '../ui/Panel';
import './game-guide.css';

function Piece({ x, y, o = false }: { x: number; y: number; o?: boolean }) {
  const Mark = o ? Circle : X;
  return (
    <g transform={`translate(${x} ${y})`}>
      <circle r="13" stroke="none" fill={o ? 'var(--pink)' : 'var(--accent)'} />
      <Mark x="-9" y="-9" size={18} strokeWidth={3} color="var(--accent-on)" />
    </g>
  );
}

function Grid({ win = false }: { win?: boolean }) {
  return <>
    <path d="M62 8v96M98 8v96M30 38h100M30 74h100" stroke="var(--text-muted)" strokeWidth="3" />
    <Piece x={44} y={20} /><Piece x={80} y={56} />
    <Piece x={80} y={20} o /><Piece x={44} y={92} o />
    {win ? <>
      <Piece x={116} y={92} />
      <rect x="-2" y="-17" width="136" height="34" rx="17" transform="translate(33 9) rotate(45)" />
    </> : <circle cx="116" cy="92" r="13" strokeDasharray="4 5" />}
  </>;
}

function Rack({ win = false }: { win?: boolean }) {
  return <>
    {Array.from({ length: 15 }, (_, i) => (
      <circle key={i} cx={20 + i % 5 * 30} cy={30 + Math.floor(i / 5) * 30} r="13" fill="var(--surface-strong)" stroke="none" />
    ))}
    <Piece x={20} y={90} /><Piece x={50} y={90} /><Piece x={80} y={90} />
    <Piece x={50} y={60} o /><Piece x={80} y={60} o /><Piece x={140} y={90} o />
    {win ? <>
      <Piece x={110} y={90} />
      <rect x="3" y="73" width="124" height="34" rx="17" />
    </> : <>
      <Piece x={110} y={17} />
      <path d="M110 37v31m-8-8 8 8 8-8" />
    </>}
  </>;
}

const guides = {
  'tic-tac-toe': {
    title: 'Tic Tac Toe',
    steps: [
      ['Take turns', 'Blue X goes first. Tap an empty square to claim it. Pink O plays next.', <Grid />],
      ['Make a line of three', 'Win across, down or diagonally. A full board with no line is a draw.', <Grid win />],
      ['Try Quick Turn', 'Start with 15 seconds per move. Draws shorten the clock to 10, then 5 seconds. Run out of time and you lose.', <>
        <Timer x="34" y="8" size={92} strokeWidth={1.5} />
        <circle cx="114" cy="78" r="27" fill="var(--surface-muted)" stroke="none" />
        <text x="114" y="86">15s</text>
      </>],
    ],
  },
  'four-in-a-row': {
    title: 'Four in a Row',
    steps: [
      ['Drop a disc', 'X starts. Tap a column and your disc falls to the lowest open spot. Then O plays.', <Rack />],
      ['Connect four', 'Line up four of your discs across, down or diagonally. Block the other player before they do the same.', <Rack win />],
      ['Play together or solo', 'Take turns on the same screen, or tap Solo to play as X against the computer.', <>
        <Piece x={27} y={57} />
        <path d="M51 51h22l-6-6M73 64H51l6 6" />
        <g stroke="var(--pink)">
          <rect x="86" y="32" width="63" height="51" rx="14" />
          <path d="M117 32V17h-9M86 58h-6m69 0h6M105 49v6m25-6v6m-21 12q8 6 17 0" />
        </g>
      </>],
    ],
  },
  'one-second': {
    title: 'One Second',
    steps: [
      ['Start the clock', 'Tap the button. The time stays hidden while you count.', <Timer x={48} y={20} size={64} />],
      ['Stop at one second', 'Tap again when you think one second has passed. With a keyboard, focus the button and press Space twice.', <text x="80" y="70">1.000</text>],
      ['Beat your best', 'See how early or late you were. Get within 50 milliseconds to enter your name for the top five. Tap the button again to try for a closer time.', <path d="M40 60l25 25 55-60" />],
    ],
  },
  boxing: {
    title: 'Boxing',
    steps: [
      ['Punch on the sides', 'Tap the ring or press Space to start. Swipe up, sideways or down for high, mid or low. Use one finger for light punches or two together for slower, heavier ones. Two up on one side throws an uppercut. Use Q/A/Z or P/L/M and hold Shift for heavy.', <path d="M30 80V30l-12 12m12-12 12 12M60 56h40L88 44m12 12L88 68M130 30v50l-12-12m12 12 12-12" />],
      ['Defend in the middle', 'Swipe with two fingers sideways to sway past jabs and uppercuts, or down to duck hooks. To block, hold one finger in the middle third and drag to match the side and height. Green means covered. A block costs 2 health, a dodge costs none. Use arrows to dodge or Space + arrows to guard.', <path d="M80 18l34 14q0 46-34 62Q46 78 46 32Z" />],
      ['Read Pulse', 'Pulse guards recent targets. Mix heights. Two blocks in a row turn your gloves amber and halve punch power. Rest briefly or dodge to recover. Counter after a dodge or block. Hit the gold opening for stars and 6 extra damage.', <path d="M80 12l14 28 31 5-23 22 6 31-28-15-28 15 6-31-23-22 31-5Z" />],
      ['Chain a Super', 'Gain a notch for each hit and lose one when Pulse blocks. At eight, swipe up on both sides together or press Q and P. Land the Super and keep punching while the gold line lasts. The meter clears on use, knockdowns and at the bell.', <path d="M90 10L48 63h25l-6 39 46-56H85Z" />],
      ['Beat the count', 'Tap or press Space repeatedly to get up before ten. Drop Pulse with a Super or heavy counter for a KO. Three knockdowns in one round mean a TKO. After three 60-second rounds, most damage dealt wins on points.', <text x="80" y="74">10</text>],
    ],
  },
  plinko: {
    title: 'Plinko',
    steps: [
      ['Choose a mode', 'Choose 2–4 players and a target of 10, 15, 20 or 25 points. Points uses the numbers on the board. Party adds optional prompts. Restart clears scores and reopens setup.', <>
        <Piece x={23} y={56} /><Piece x={61} y={56} o />
        <path d="M99 41l15 28H84Z M137 41l15 15-15 15-15-15Z" />
      </>],
      ['Aim and release', 'Drag along the top. Flick sideways or pause for a straight drop. Or use the arrow keys and press Enter. Tap Next player after each drop. From round 4, the Joker moves each round and can give 2 or 4 points or cost 2.', <>
        <Piece x={80} y={21} /><path d="M52 21H16l8-8m-8 8 8 8M108 21h36l-8-8m8 8-8 8" />
        <path d="M80 39v13l24 22-18 26" strokeDasharray="3 6" />
        {[20, 60, 100, 140].map(x => <circle key={x} cx={x} cy="54" r="4" />)}
      </>],
      ['Reach the target to win', 'In Party, Cheers and Shield earn 1 point. A shield blocks one loss. Mystery gives 2 or costs 1. King earns 3. Scores never go below zero.', <>
        <path d="M42 28l18 15 20-24 20 24 18-15-9 36H51Z" />
        <text x="80" y="94">+3</text>
      </>],
    ],
  },
  shuffleboard: {
    title: 'Shuffleboard',
    steps: [
      ['Pull back and release', 'Pull down for power. Pull left to shoot right, or right to shoot left. Return to center to cancel.', <>
        <circle cx="80" cy="54" r="18" opacity=".5" />
        <path d="M80 54 42 92" opacity=".5" />
        <Piece x={42} y={92} />
        <path d="M80 54 122 12" strokeDasharray="1 8" />
        <path d="M109 12h13v13" />
      </>],
      ['Slide past the dashed line', 'Take turns with four pucks each. Clear the dashed line and stay on the table. You can knock other pucks off.', <>
        <path d="M22 6v100M138 6v100" stroke="var(--text-muted)" />
        <path d="M22 76h116" strokeDasharray="5 7" stroke="var(--text-muted)" />
        <path d="M70 103V72M108 33l20-19m-13 0h13v13" />
        <Piece x={70} y={54} /><Piece x={94} y={35} o />
      </>],
      ['First to 15 wins', 'Count only pucks ahead of your rival’s best puck. Each must fully cross a scoring line. Here X gets 5 points and O gets 0.', <>
        <path d="M18 37h124M18 75h124" stroke="var(--text-muted)" strokeWidth="2" />
        <text x="33" y="26">3</text><text x="33" y="64">2</text><text x="33" y="102">1</text>
        <Piece x={86} y={18} /><Piece x={115} y={56} /><Piece x={68} y={94} o />
      </>],
    ],
  },
} as const;

export type GameId = keyof typeof guides;

export function GameGuide({ game, onClose }: { game: GameId; onClose: () => void }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { title, steps } = guides[game];
  useLayoutEffect(() => { dialog.current?.showModal(); }, []);
  return (
    <DialogPanel ref={dialog} className="game-guide" aria-labelledby={titleId} onClose={onClose}>
      <h2 id={titleId}>How to play {title}</h2>
      {steps.map(([heading, body, art]) => (
        <section key={heading}>
          <svg viewBox="0 0 160 112" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
            {art}
          </svg>
          <div><h3>{heading}</h3><p>{body}</p></div>
        </section>
      ))}
      <form method="dialog"><Button type="submit" variant="primary">Back to game</Button></form>
    </DialogPanel>
  );
}
