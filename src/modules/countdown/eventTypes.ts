const countdownTypes = [
  ['birthday', 'Birthday'],
  ['christmas', 'Christmas'],
  ['new year', 'New Year’s'],
  ['halloween', 'Halloween'],
  ['valentine', 'Valentine’s Day'],
] as const;

export type CountdownEventType = (typeof countdownTypes)[number][1];

export function classifyCountdownEvent(title: string, dedicated: boolean) {
  const marker = /^\s*\[countdown\]\s*|\s*\[countdown\]\s*$/gi;
  const unmarkedTitle = title.replace(marker, '');
  const displayTitle = unmarkedTitle.trim();
  const normalized = displayTitle.toLowerCase();
  const eventType = countdownTypes.find(([pattern]) => normalized.includes(pattern))?.[1];
  if (!dedicated && !eventType && title === unmarkedTitle) return undefined;
  return { title: displayTitle || 'Untitled event', eventType };
}
