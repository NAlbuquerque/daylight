export type BoardStyle = 'felt' | 'chalkboard';
export const boardFinishes = ['original', 'natural', 'dark', 'black', 'candy-cane', 'christmas-lights'] as const;
export type BoardFinish = typeof boardFinishes[number];

export type BoardSettings = {
  message: string;
  style?: BoardStyle;
  fontSize?: number;
  borderWidth?: number;
  borderFinish?: BoardFinish;
};

export const boardFontSize = { min: 65, max: 140, defaultValue: 100 } as const;
export const boardBorderWidth = { min: 0, max: 150, defaultValue: 100 } as const;

export function isBoardAppearance(value: Record<string, unknown>) {
  const validRange = (setting: unknown, { min, max }: { min: number; max: number }) => setting === undefined
    || (typeof setting === 'number' && Number.isInteger(setting) && setting >= min && setting <= max);
  return (value.style === undefined || value.style === 'felt' || value.style === 'chalkboard')
    && validRange(value.fontSize, boardFontSize) && validRange(value.borderWidth, boardBorderWidth)
    && (value.borderFinish === undefined || boardFinishes.some((finish) => finish === value.borderFinish));
}

export const defaultBoardMessage = 'MAKE\nTODAY\nWEIRD!';
export const boardLineLimit = 4;
export const boardLineLength = 20;

export function isBoardMessage(value: unknown): value is string {
  return typeof value === 'string'
    && value.length <= (boardLineLength * 2 + 1) * boardLineLimit
    && Array.from(value).every((character) => {
      const code = character.charCodeAt(0);
      return code === 10 || (code >= 32 && code !== 127);
    })
    && value.split('\n').length <= boardLineLimit
    && value.split('\n').every((line) => Array.from(line).length <= boardLineLength);
}
