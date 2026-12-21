// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { expect, it, vi } from 'vitest';
import { FamilyProfiles } from './FamilyProfiles';

it('saves only the thumbnail from the preview after zooming and repositioning', async () => {
  vi.stubGlobal('IS_REACT_ACT_ENVIRONMENT', true);
  const member = { name: 'Alex', email: 'alex@example.test' };
  const photo = 'data:image/jpeg;base64,/9j/AAAA';
  const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(Response.json({ revision: 2, profiles: [member] }))
    .mockResolvedValueOnce(Response.json({ revision: 3, profiles: [{ ...member, photo }] }));
  vi.stubGlobal('fetch', fetcher);
  const bitmap = { width: 800, height: 400, close: vi.fn() };
  vi.stubGlobal('createImageBitmap', async () => bitmap);
  const drawImage = vi.fn();
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({ drawImage } as unknown as CanvasRenderingContext2D);
  vi.spyOn(HTMLCanvasElement.prototype, 'toDataURL').mockReturnValue(photo);
  Reflect.set(HTMLDialogElement.prototype, 'showModal', function (this: HTMLDialogElement) { this.open = true; });
  const host = document.createElement('div');
  const root = createRoot(host);
  const button = (label: string) => [...host.querySelectorAll('button')].find(b => b.textContent === label)!;
  try {
    await act(async () => root.render(<FamilyProfiles setUnlocked={vi.fn()} />));
    expect(host.querySelector('input[type=file]')).toBeNull();
    await act(async () => host.querySelector<HTMLButtonElement>('button[aria-expanded="false"]')!.click());
    const file = host.querySelector('input[type=file]')!;
    Object.defineProperty(file, 'files', { value: [new File(['test'], 'face.jpg')] });
    await act(async () => { file.dispatchEvent(new Event('change', { bubbles: true })); });
    const zoom = host.querySelector('input[type=range]')!;
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value')!.set!.call(zoom, '2');
      zoom.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => {
      host.querySelector('canvas')!.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true }));
    });
    expect(drawImage).toHaveBeenLastCalledWith(bitmap, 305, 100, 200, 200, 0, 0, 512, 512);
    await act(async () => button('Use photo').click());
    expect(drawImage).toHaveBeenLastCalledWith(bitmap, 305, 100, 200, 200, 0, 0, 96, 96);
    expect(bitmap.close).toHaveBeenCalledOnce();
    expect(fetcher).toHaveBeenCalledTimes(1);
    await act(async () => button('Apply').click());
    expect(fetcher).toHaveBeenLastCalledWith('/api/family', expect.objectContaining({
      method: 'PUT', body: JSON.stringify({ revision: 2, profiles: [{ ...member, photo }] }),
    }));
  } finally {
    act(() => root.unmount());
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
