import { guestbookEntry, partyPhotoName, type PartyPhoto } from '../../domain/photos';
import type { Sheet } from './contactSheet';

export async function contactSheetZip(pages: PartyPhoto[][], includePhotos: boolean, load: (index: number) => Promise<Sheet>) {
  const { Zip, ZipPassThrough } = await import('fflate');
  // Store already-compressed JPEGs as Blob parts so only one page needs to be decoded at a time.
  const parts: Blob[] = [];
  let size = 0;
  const zip = new Zip((error, bytes) => {
    if (error) throw error;
    size += bytes.length;
    if (size >= 2 ** 32) throw new RangeError('ZIP too large');
    parts.push(new Blob([bytes]));
  });
  function add(name: string, bytes: Uint8Array<ArrayBuffer>) {
    const file = new ZipPassThrough(name);
    zip.add(file);
    file.push(bytes, true);
  }
  const count = pages.length + (includePhotos ? pages.flat().length + 1 : 0);
  if (count >= 65535) throw new RangeError('Too many ZIP files');
  for (let i = 0; i < pages.length; i++) {
    const sheet = await load(i);
    add('Contact sheets/' + sheet.name, new Uint8Array(await sheet.jpeg.arrayBuffer()));
    if (includePhotos) {
      for (const { photo, bytes } of sheet.prints) add(partyPhotoName(photo), bytes);
    }
  }
  if (includePhotos) add('Guestbook.txt', new TextEncoder().encode(pages.flat().map(guestbookEntry).join('\n')));
  zip.end();
  return new Blob(parts, { type: 'application/zip' });
}
