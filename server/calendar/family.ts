import type { TodayEvent } from '../../src/modules/today/events.ts';
import { familyLimit, type FamilyProfile } from '../../src/modules/today/settings.ts';

// Keep invitees out of serialized events, including Meals and travel responses.
const invitees = new WeakMap<TodayEvent, Set<string>>();

export function rememberInvitees(event: TodayEvent, attendee: unknown) {
  if (!attendee) return;
  const emails = new Set<string>();
  for (const entry of Array.isArray(attendee) ? attendee : [attendee]) {
    const address = typeof entry === 'string' ? entry : entry?.params?.EMAIL ?? entry?.val;
    if (typeof address === 'string') {
      emails.add(address.trim().replace(/^mailto:/i, '').toLowerCase());
    }
  }
  invitees.set(event, emails);
}

export function familyMatches(events: readonly TodayEvent[], profiles: FamilyProfile[]) {
  const matches = profiles.flatMap(({ name, photo, email }) => {
    const ids = events.filter(event => invitees.get(event)?.has(email)).map(event => event.id);
    return ids.length ? [{ name, photo, ids }] : [];
  });
  return matches.length ? matches : undefined;
}

export function parseProfiles(input: unknown): FamilyProfile[] | undefined {
  if (!Array.isArray(input) || input.length > familyLimit) return;
  const result: FamilyProfile[] = [];
  for (const item of input) {
    if (typeof item?.name !== 'string' || typeof item.email !== 'string') return;
    const name = item.name.trim();
    const email = item.email.trim().toLowerCase();
    const photo = item.photo;
    if (!name || name.length > 48 || email.length > 254 || !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email)
      || result.some(person => person.email === email)) return;
    if (photo !== undefined && (typeof photo !== 'string' || photo.length > 16384
      || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(photo))) return;
    result.push({ name, email, photo });
  }
  return result;
}
