export const tipTopics = ['plan', 'meal', 'rain', 'weather', 'reminder', 'celebration', 'alert'] as const;

export interface BriefingTip {
  topic: typeof tipTopics[number];
  title: string;
  text: string;
}

export function isBriefing(value: unknown): value is BriefingTip[] {
  return Array.isArray(value) && value.length >= 1 && value.length <= 4 && value.every(tip =>
    tip && tipTopics.includes(tip.topic)
    && typeof tip.title === 'string' && tip.title.trim() && tip.title.length <= 48
    && typeof tip.text === 'string' && tip.text.trim() && tip.text.length <= 160);
}
