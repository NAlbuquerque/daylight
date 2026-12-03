export type BoardStyle = 'felt' | 'chalkboard';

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
