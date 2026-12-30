import { BoardGarland } from './BoardGarland';
import type { CSSProperties, ReactNode } from 'react';
import { BoardLights } from './BoardLights';
import { boardBorderWidth, boardFontSize, type BoardDesign } from './message';

export function boardAppearance(board: BoardDesign) {
  const style = board.style ?? 'felt';
  return {
    style,
    font: board.font ?? (style === 'chalkboard' ? 'handwritten' : 'sans'),
    fontColor: board.fontColor ?? (style === 'warm-gray' ? 'black' : 'white'),
    fontSize: board.fontSize ?? boardFontSize.defaultValue,
    borderWidth: board.borderWidth ?? boardBorderWidth.defaultValue,
    borderFinish: board.borderFinish ?? 'original',
    theme: board.theme,
    lights: board.lights ?? 'christmas-lights',
  };
}

export function BoardFace({ appearance, children, wind = false }: {
  appearance: ReturnType<typeof boardAppearance>;
  children: ReactNode;
  wind?: boolean;
}) {
  const { style, font, fontColor, fontSize, borderFinish, borderWidth, theme, lights } = appearance;
  return <div className="letter-board-face" data-board-style={style} data-board-font={font}
    data-font-color={fontColor} data-board-finish={borderFinish} data-board-theme={theme}
    style={{ '--board-font-scale': fontSize / 100, '--board-frame-scale': borderWidth / 100 } as CSSProperties}>
    {['top', 'right', 'bottom', 'left'].map((side) =>
      <span key={side} className={'letter-board-rail rail-' + side} aria-hidden="true" />)}
    {borderWidth > 0 && theme === 'christmas' &&
      <BoardLights led={lights.endsWith('-leds')} warm={lights.startsWith('warm-white')} />}
    {borderWidth > 0 && (theme === 'new-year' || theme === 'valentines') &&
      <BoardGarland theme={theme} wind={wind} />}
    {children}
  </div>;
}
