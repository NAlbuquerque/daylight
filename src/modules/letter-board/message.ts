export type BoardStyle = 'felt' | 'tan' | 'warm-gray' | 'chalkboard';
export const boardFonts = ['sans', 'typewriter', 'skinny', 'handwritten'] as const;
export type BoardFont = typeof boardFonts[number];
export const boardFinishes = ['original', 'natural', 'rustic', 'dark', 'black', 'candy-cane', 'evergreen', 'walnut'] as const;
export const boardThemes = [
  { value: 'christmas', label: 'Christmas' },
  { value: 'new-year', label: "New Year’s" },
  { value: 'valentines', label: "Valentine’s Day" },
] as const;
export const christmasLights = ['christmas-lights', 'warm-white-lights', 'multicolor-leds', 'warm-white-leds'] as const;
export type BoardFinish = typeof boardFinishes[number];

export type BoardDesign = {
  message: string;
  style?: BoardStyle;
  font?: BoardFont;
  fontColor?: 'white' | 'black';
  fontSize?: number;
  borderWidth?: number;
  borderFinish?: BoardFinish;
  theme?: typeof boardThemes[number]['value'];
  lights?: typeof christmasLights[number];
};

export const boardFontSize = { min: 65, max: 140, defaultValue: 100 } as const;
export const boardBorderWidth = { min: 0, max: 200, defaultValue: 100 } as const;

export function isBoardAppearance(value: Record<string, unknown>) {
  const validRange = (setting: unknown, { min, max }: { min: number; max: number }) => setting === undefined
    || (typeof setting === 'number' && Number.isInteger(setting) && setting >= min && setting <= max);
  return (value.style === undefined || value.style === 'felt' || value.style === 'tan' || value.style === 'warm-gray' || value.style === 'chalkboard')
    && (value.fontColor === undefined || value.fontColor === 'white' || value.fontColor === 'black')
    && (value.font === undefined || boardFonts.some((font) => font === value.font))
    && validRange(value.fontSize, boardFontSize) && validRange(value.borderWidth, boardBorderWidth)
    && (value.theme === undefined || boardThemes.some((theme) => theme.value === value.theme))
    && (value.lights === undefined || christmasLights.some((lights) => lights === value.lights))
    && (value.borderFinish === undefined || boardFinishes.some((finish) => finish === value.borderFinish));
}

export const defaultBoardMessage = 'MAKE\nTODAY\nWEIRD!';
export const boardGraphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
export const boardLineLength = 20;
// Bound the amount of text rendered per preset independently of line breaks.
const maxMessageLength = 512;

export function boardMessageError(message: string) {
  if (message.length > maxMessageLength * 2 || Array.from(message).length > maxMessageLength) {
    return `Use up to ${maxMessageLength} characters including line breaks.`;
  }
  const long = message.split('\n').findIndex((line) => Array.from(line).length > boardLineLength);
  if (long >= 0) return `Line ${long + 1} is too long. Use up to ${boardLineLength} characters per line.`;
  for (const character of message) {
    const code = character.charCodeAt(0);
    if (code !== 10 && (code < 32 || code === 127)) return 'Remove tabs or other control characters.';
  }
  return '';
}

export function isBoardMessage(value: unknown): value is string {
  return typeof value === 'string' && !boardMessageError(value);
}

export type BoardPreset = { id: string; name: string; board: BoardDesign };
export type BoardSettings = BoardDesign & { presets?: BoardPreset[] };
export const maxBoardPresets = 24;
export const presetNameLength = 40;

export function isPresetId(value: unknown): value is string {
  return typeof value === 'string' && /^[a-f0-9]{16}$/.test(value);
}

function isBoardDesign(value: unknown): value is BoardDesign {
  return !!value && typeof value === 'object' && 'message' in value
    && isBoardMessage(value.message) && isBoardAppearance(value);
}

export function isBoardSettings(value: unknown): value is BoardSettings {
  if (!isBoardDesign(value)) return false;
  if (!('presets' in value) || value.presets === undefined) return true;
  const presets = value.presets;
  return Array.isArray(presets) && presets.length <= maxBoardPresets
    && presets.every((preset) => preset && isPresetId(preset.id)
      && typeof preset.name === 'string' && preset.name.trim() && preset.name.length <= presetNameLength
      && isBoardDesign(preset.board) && !('presets' in preset.board))
    && new Set(presets.map(({ id }) => id)).size === presets.length;
}

export function sameBoard(a: BoardDesign, b: BoardDesign) {
  return a.message === b.message && a.style === b.style && a.font === b.font
    && a.fontColor === b.fontColor && a.fontSize === b.fontSize
    && a.borderWidth === b.borderWidth && a.borderFinish === b.borderFinish
    && a.theme === b.theme && a.lights === b.lights;
}

export function samePresets(a: BoardPreset[] = [], b: BoardPreset[] = []) {
  return a === b || (a.length === b.length && a.every(({ id, name, board }, i) =>
    id === b[i].id && name === b[i].name && sameBoard(board, b[i].board)));
}

export function suggestBoardName({ message, presets = [] }: BoardSettings) {
  const title = Array.from(message.trim().replace(/\s+/g, ' ')).slice(0, 24).join('') || 'Blank board';
  const names = new Set(presets.map(({ name }) => name.toLowerCase()));
  let suggestion = title;
  for (let n = 2; names.has(suggestion.toLowerCase()); n++) suggestion = title + ' (' + n + ')';
  return suggestion;
}

// Older boards stored a light string and its matching wood color as one finish.
export function upgradeBoardFinishes(value: unknown): unknown {
  function upgrade(board: unknown) {
    if (!board || typeof board !== 'object' || !('borderFinish' in board)) return board;
    const lights = christmasLights.find((option) => option === board.borderFinish);
    if (!lights || 'theme' in board || 'lights' in board) return board;
    return { ...board, borderFinish: lights.startsWith('warm-white') ? 'walnut' : 'evergreen', theme: 'christmas', lights };
  }
  const board = upgrade(value);
  if (!board || typeof board !== 'object' || !('presets' in board) || !Array.isArray(board.presets)) return board;
  return {
    ...board,
    presets: board.presets.map((preset: unknown) => preset && typeof preset === 'object' && 'board' in preset
      ? { ...preset, board: upgrade(preset.board) } : preset),
  };
}
