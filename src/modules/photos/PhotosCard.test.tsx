// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { defaultConfiguration } from '../../domain/dashboard';
import { Dashboard } from '../../components/Dashboard';
import { WallPageActivity } from '../../lib/wallPageActivity';
import { PhotosCard, type PhotosCardData } from './PhotosCard';
import { usePhotos } from './usePhotos';
import { PartyWall } from './PartyWall';
import { PhoneConsoleAccess } from '../../components/PhoneConsoleAccess';

let host: HTMLDivElement;
let root: ReturnType<typeof createRoot>;
const open = vi.fn();
const regular = { ids: ['a', 'b'] };
function party(...numbers: number[]) {
  return { theme: 'nye-2027' as const, started: 1, photos: numbers.map(number => ({
    number, message: 'Guest ' + number, id: String(number), awards: [],
  })) };
}
function render(data: PhotosCardData, active = true) {
  act(() => root.render(<WallPageActivity value={active}><PhotosCard data={data} onOpen={open} /></WallPageActivity>));
}
function image() { return host.querySelector('img[data-loaded]')?.getAttribute('src'); }
function tick(ms: number) { act(() => vi.advanceTimersByTime(ms)); }

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date('2026-12-31T21:00:00Z'));
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  open.mockClear();
  host = document.createElement('div');
  root = createRoot(host);
});
afterEach(() => {
  act(() => root.unmount());
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it('rotates without immediate repeats, stops offscreen and skips removed photos', () => {
  render(regular);
  const first = image();
  expect(['/api/photos/a', '/api/photos/b']).toContain(first);
  tick(119999);
  expect(image()).toBe(first);
  tick(1);
  const second = image();
  expect(second).not.toBe(first);
  act(() => { host.querySelector('img')!.dispatchEvent(new Event('load')); });
  render(regular, false);
  tick(120000);
  expect(image()).toBe(second);
  render({ ids: ['c'] });
  expect(image()).toBe('/api/photos/c');
  expect(host.querySelector('.party-confetti')).toBeNull();
  host.querySelector('button')!.click();
  expect(open).toHaveBeenCalledWith(undefined);
});

it('stops the upload queue offscreen and does not replay confetti when returning', () => {
  render({ party: party(1) });
  render({ party: party(1, 2) });
  expect(host.querySelector('.party-confetti')).toBeTruthy();
  render({ party: party(1, 2, 3) }, false);
  expect(host.querySelector('img')).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
  render({ party: party(1, 2, 3) });
  expect(host.querySelector('.party-confetti')).toBeNull();
  expect(image()).toBeTruthy();
});

it('isolates party photos, celebrates each new upload once and resumes the library after the party', () => {
  const show = (...numbers: number[]) => render({ ...regular, party: party(...numbers) });
  render(regular);
  show();
  expect(host.querySelector('img')).toBeNull();
  expect(host.textContent).toContain('Waiting for the first photo');
  show(1, 2);
  const confetti = host.querySelector('.photos-card .party-confetti');
  expect(confetti).toBeTruthy();
  expect(image()).toBe('/api/photos/1');
  expect(host.textContent).toContain('Guest 1');
  tick(3000);
  show(1, 2, 3);
  expect(host.querySelector('.party-confetti')).toBe(confetti);
  tick(3000);
  expect(image()).toBe('/api/photos/2');
  expect(host.querySelector('.party-confetti')).not.toBe(confetti);
  host.querySelector<HTMLButtonElement>('[aria-label="Open party wall"]')!.click();
  expect(open).toHaveBeenCalledWith('2');
  show(1, 2);
  tick(6000);
  expect(host.querySelector('.party-confetti')).toBeNull();
  tick(9000);
  expect(image()).toBe('/api/photos/1');
  expect(host.querySelector('.party-confetti')).toBeNull();
  render(regular);
  expect(host.textContent).not.toContain('Party Mode');
  expect(['/api/photos/a', '/api/photos/b']).toContain(image());
});

it('starts on the latest party shot without confetti and keeps the selected shot in front when opened', () => {
  const live = party(1, 2, 3, 4);
  render({ ...regular, party: live });
  expect(image()).toBe('/api/photos/4');
  expect(host.querySelector('.party-confetti')).toBeNull();
  tick(9000);
  expect(image()).toBe('/api/photos/1');
  host.querySelector('button')!.click();
  act(() => root.render(<PartyWall timeZone="UTC" firstPhoto={open.mock.calls[0][0]} onEnd={() => {}}
    library={{ photos: [], removed: [], removedRevision: '', uploadKey: '', party: { ...live, key: '' } }} />));
  expect(host.querySelector('.party-prints figure:last-of-type img')?.getAttribute('src')).toBe('/api/photos/1');
  expect(host.querySelector('.party-confetti')).toBeNull();
});

it('offers an on-demand direct party QR only on HTTP and keeps the same guest key', async () => {
  const origin = 'http://192.168.1.50:4173';
  const request = vi.fn(async () => Response.json({ partyOrigins: [origin] }));
  vi.stubGlobal('fetch', request);
  const key = 'party-example';
  const wall = (address: string) => <PartyWall timeZone="UTC" onEnd={() => {}} addresses={[address + '/?view=manage']}
    library={{ photos: [], removed: [], removedRevision: '', uploadKey: 'regular', party: { ...party(), key } }} />;
  act(() => root.render(wall('https://daylight.example.test')));
  expect(host.textContent).not.toContain('Try another code');
  act(() => root.render(wall('http://daylight.local:4173')));
  expect(request).not.toHaveBeenCalled();
  HTMLDialogElement.prototype.showModal = vi.fn();
  try {
    await act(async () => host.querySelector<HTMLButtonElement>('.party-code-actions button')!.click());
    expect(request).toHaveBeenCalledWith('/api/ui-config', expect.anything());
    const backup = document.querySelector('.party-backup svg path')?.getAttribute('d');
    expect(backup).toBeTruthy();
    expect(backup).not.toBe(host.querySelector('.party-scan svg path')?.getAttribute('d'));
    act(() => root.render(<PhoneConsoleAccess addresses={[origin]} view="upload" uploadKey={key} />));
    expect(backup).toBe(host.querySelector('svg path')?.getAttribute('d'));
    expect(document.querySelector('.party-backup')).toBeNull();
  } finally {
    Reflect.deleteProperty(HTMLDialogElement.prototype, 'showModal');
  }
});

it('only offers the two Photos sizes and sends changes through the layout draft', () => {
  const change = vi.fn();
  const modules = defaultConfiguration.modules.map(module => ({ ...module, enabled: module.id === 'photos' }));
  act(() => root.render(<Dashboard configuration={{ ...defaultConfiguration, modules }} photos={regular}
    layoutLocked={false} onChange={change} />));
  act(() => { host.querySelector('.module-content')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'F2', bubbles: true })); });
  const sizes = [...host.querySelectorAll<HTMLButtonElement>('[aria-label="Photos size"] button')];
  expect(sizes.map(button => button.textContent).sort()).toEqual(['Tall', 'Wide']);
  expect(sizes.find(button => button.textContent === 'Tall')?.getAttribute('aria-pressed')).toBe('true');
  act(() => sizes.find(button => button.textContent === 'Wide')!.click());
  expect(change.mock.calls[0][0].modules).toContainEqual({ id: 'photos', size: 'wide', enabled: true });
});

it('polls one conditional snapshot faster during a party, clears denied data and cancels offscreen', async () => {
  const request = vi.fn<typeof fetch>()
    .mockResolvedValueOnce(Response.json({ photos: [], party: party(1) }, { headers: { ETag: '"1"' } }))
    .mockResolvedValueOnce(new Response(null, { status: 304 }))
    .mockResolvedValueOnce(Response.json({ photos: ['a'] }))
    .mockResolvedValueOnce(new Response(null, { status: 403 }));
  vi.stubGlobal('fetch', request);
  function Feed({ active }: { active: boolean }) {
    const { library } = usePhotos(active ? 'dashboard' : undefined);
    return <span>{library?.photos[0]}</span>;
  }
  await act(async () => root.render(<Feed active />));
  await act(async () => vi.advanceTimersByTimeAsync(4000));
  expect(request).toHaveBeenCalledTimes(3);
  expect(request.mock.calls[1][1]?.headers).toEqual({ 'If-None-Match': '"1"' });
  expect(host.textContent).toBe('a');
  await act(async () => vi.advanceTimersByTimeAsync(29999));
  expect(request).toHaveBeenCalledTimes(3);
  await act(async () => vi.advanceTimersByTimeAsync(1));
  expect(host.textContent).toBe('');
  await act(async () => root.render(<Feed active={false} />));
  expect(request.mock.calls[3][1]?.signal?.aborted).toBe(true);
  tick(120000);
  expect(request).toHaveBeenCalledTimes(4);
});
