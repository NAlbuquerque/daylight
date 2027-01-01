import { unzipSync } from 'fflate';
import { expect, it, vi } from 'vitest';
import { sheetPages, wrapCaption } from './contactSheet';
import { contactSheetZip } from './contactSheetZip';

const photos = [1, 3, 4, 10, 101].map(number => ({
  number, id: String(number), message: number === 3 ? 'À nossa! 🥂' : '', awards: number === 3 ? ['Best group'] : [],
}));

it('keeps voting numbers and order across partial pages for every layout', () => {
  for (const size of [1, 2, 3, 4]) {
    const pages = sheetPages(photos, size);
    expect(pages.flat()).toEqual(photos);
    expect(pages).toHaveLength(Math.ceil(photos.length / size));
    expect(pages.every(page => page.length > 0 && page.length <= size)).toBe(true);
  }
  expect(sheetPages(photos, 4)[1]).toEqual([photos[4]]);
  expect(sheetPages([], 4)).toEqual([]);
});

it('wraps messages without truncating words, splitting emoji, or inventing blank captions', () => {
  const fits = (s: string) => [...new Intl.Segmenter().segment(s)].length <= 5;
  expect(wrapCaption('Happy 2027! 🥂', fits)).toEqual(['Happy', '2027!', '🥂']);
  expect(wrapCaption('abcd👨‍👩‍👧‍👦éfg', fits)).toEqual(['abcd👨‍👩‍👧‍👦', 'éfg']);
  expect(wrapCaption('W'.repeat(80), fits).join('')).toBe('W'.repeat(80));
  expect(wrapCaption('', fits)).toEqual([]);
});

it('packages numbered JPEGs with the matching guestbook or just the contact sheets', async () => {
  const pages = sheetPages(photos, 4);
  const load = vi.fn(async (index: number) => ({
    name: 'Sheet-00' + (index + 1) + '.jpg',
    jpeg: new Blob([String(index)]),
    prints: pages[index].map(photo => ({ photo, bytes: new Uint8Array([photo.number]), ratio: 1 })),
  }));
  const archive = async (full: boolean) =>
    unzipSync(new Uint8Array(await (await contactSheetZip(pages, full, load)).arrayBuffer()));
  const all = await archive(true);
  expect(load.mock.calls).toEqual([[0], [1]]);
  expect(all['003.jpg']).toEqual(new Uint8Array([3]));
  expect(all['101.jpg']).toEqual(new Uint8Array([101]));
  expect(all['002.jpg']).toBeUndefined();
  expect(new TextDecoder().decode(all['Guestbook.txt'])).toBe('001.jpg\n003.jpg · Best group · À nossa! 🥂\n004.jpg\n010.jpg\n101.jpg');
  const sheets = await archive(false);
  expect(Object.keys(sheets)).toEqual(['Contact sheets/Sheet-001.jpg', 'Contact sheets/Sheet-002.jpg']);
  expect(new TextDecoder().decode(sheets['Contact sheets/Sheet-002.jpg'])).toBe('1');
});

it('fails the export instead of silently skipping an unavailable photo', async () => {
  const pages = sheetPages(photos, 2);
  await expect(contactSheetZip(pages, true, async () => { throw new Error('Photo unavailable'); }))
    .rejects.toThrow('Photo unavailable');
});
