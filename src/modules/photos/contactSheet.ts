import '@fontsource/kalam/700.css';
import '@fontsource/courier-prime/400.css';
import { jpegAspectRatio } from '../../domain/photo-orientation';
import { photosEndpoint, type PartyPhoto, type PartyThemeId } from '../../domain/photos';
import { partyThemes } from './party';

const width = 1800;
const gap = 80;
const border = 28;
const ink = '#24202a';
const gold = '#edc580';
const handwriting = '700 54px Kalam, sans-serif';
const typewriter = '36px "Courier Prime", monospace';
type Context = CanvasRenderingContext2D;
type Print = { photo: PartyPhoto; bytes: Uint8Array<ArrayBuffer>; ratio: number };

export interface Sheet {
  name: string;
  jpeg: Blob;
  prints: Print[];
}

export function sheetPages(photos: PartyPhoto[], size: number) {
  return Array.from({ length: Math.ceil(photos.length / size) }, (_, i) => photos.slice(i * size, (i + 1) * size));
}

// Break long words only between whole characters, including joined emoji.
export function wrapCaption(text: string, fits: (line: string) => boolean) {
  const lines: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const next = line ? line + ' ' + word : word;
    if (fits(next)) {
      line = next;
      continue;
    }
    if (line) lines.push(line);
    line = '';
    for (const { segment } of new Intl.Segmenter().segment(word)) {
      if (line && !fits(line + segment)) {
        lines.push(line);
        line = '';
      }
      line += segment;
    }
  }
  if (line) lines.push(line);
  return lines;
}

function layoutRow(ctx: Context, prints: Print[], single: boolean) {
  const available = width - 2 * gap - (prints.length - 1) * gap - 2 * border * prints.length;
  const height = Math.min(single ? 1950 : 1120, available / prints.reduce((sum, print) => sum + print.ratio, 0));
  const cards = prints.map(print => {
    const w = height * print.ratio;
    ctx.font = handwriting;
    const message = wrapCaption(print.photo.message, line => ctx.measureText(line).width <= w);
    ctx.font = typewriter;
    const label = ['#' + print.photo.number, ...print.photo.awards.map(name => '★ ' + name)].join('  ');
    const details = wrapCaption(label, line => ctx.measureText(line).width <= w);
    const h = height + border * 2 + 20 + message.length * 66 + details.length * 42;
    return { print, w, h, message, details };
  });
  const rowWidth = cards.reduce((sum, card) => sum + card.w + 2 * border, 0) + (cards.length - 1) * gap;
  return { cards, left: (width - rowWidth) / 2, height: Math.max(...cards.map(card => card.h)) };
}

function decorate(ctx: Context, theme: PartyThemeId, page: number, total: number) {
  const height = ctx.canvas.height;
  const sky = ctx.createRadialGradient(900, 0, 0, 900, 0, height);
  sky.addColorStop(0, '#37283b');
  sky.addColorStop(0.6, '#181725');
  sky.addColorStop(1, '#100f19');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillStyle = gold;
  for (let i = 0; i < 220; i++) {
    const x = i * 733 % width;
    const y = i * i * 37 % height;
    if (x > 300 && x < width - 300 && (y < 220 || y > height - 140)) continue;
    ctx.globalAlpha = 0.25 + (i % 5) * 0.16;
    ctx.beginPath();
    ctx.arc(x, y, i % 4 + 1, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.globalAlpha = 1;
  for (const x of [135, width - 135]) {
    ctx.save();
    ctx.translate(x, 115);
    ctx.strokeStyle = gold;
    ctx.lineWidth = 3;
    for (let i = 0; i < 36; i++) {
      ctx.rotate(Math.PI / 18);
      const length = 60 + (i * 37 % 55);
      ctx.beginPath();
      ctx.moveTo(0, 20);
      ctx.lineTo(0, length);
      ctx.moveTo(0, length + 9);
      ctx.lineTo(0, length + 14);
      ctx.stroke();
    }
    ctx.restore();
  }
  const { heading, title } = partyThemes[theme];
  ctx.font = 'italic 112px Georgia, serif';
  ctx.fillText(heading + ' ' + title, width / 2, 124, width - 550);
  ctx.font = '40px "Courier Prime", monospace';
  ctx.fillText('✦   ' + String(page).padStart(2, '0') + '  /  ' + String(total).padStart(2, '0') + '   ✦', width / 2, height - 73);
}

async function drawCard(ctx: Context, card: ReturnType<typeof layoutRow>['cards'][number], x: number, y: number, angle: number) {
  const { print, w, h, message, details } = card;
  const bitmap = await createImageBitmap(new Blob([print.bytes], { type: 'image/jpeg' }));
  ctx.save();
  try {
    ctx.translate(x, y);
    ctx.rotate(angle);
    ctx.translate(-w / 2, -h / 2 + border);
    ctx.shadowColor = '#0009';
    ctx.shadowOffsetY = 16;
    ctx.shadowBlur = 30;
    ctx.fillStyle = '#fffaf0';
    ctx.fillRect(-border, -border, w + border * 2, h);
    ctx.shadowColor = 'transparent';
    // Fit unusually wide or tall images inside the print without cutting off faces.
    const height = w / print.ratio;
    const scale = Math.min(w / bitmap.width, height / bitmap.height);
    const dw = bitmap.width * scale;
    const dh = bitmap.height * scale;
    ctx.drawImage(bitmap, (w - dw) / 2, (height - dh) / 2, dw, dh);
    ctx.fillStyle = ink;
    ctx.font = handwriting;
    message.forEach((line, i) => ctx.fillText(line, w / 2, height + 59 + i * 66, w));
    ctx.fillStyle = print.photo.awards.length ? '#865517' : '#76675e';
    ctx.font = typewriter;
    details.forEach((line, i) => ctx.fillText(line, w / 2, height + 44 + message.length * 66 + i * 42, w));
  } finally {
    bitmap.close();
    ctx.restore();
  }
}

export async function renderSheet(album: number, theme: PartyThemeId, pages: PartyPhoto[][], index: number, signal: AbortSignal): Promise<Sheet> {
  const photos = pages[index];
  await Promise.all([document.fonts.load(handwriting, photos.map(p => p.message).join(' ') + 'a'), document.fonts.load(typewriter)]);
  const prints: Print[] = [];
  for (const photo of photos) {
    signal.throwIfAborted();
    const response = await fetch(photosEndpoint + '/albums/' + album + '/' + photo.id, {
      signal: AbortSignal.any([signal, AbortSignal.timeout(20000)]),
    });
    if (!response.ok) throw new Error('Photo unavailable');
    const bytes = new Uint8Array(await response.arrayBuffer());
    const ratio = jpegAspectRatio(bytes);
    if (!ratio) throw new Error('Invalid photo');
    prints.push({ photo, bytes, ratio: Math.max(0.56, Math.min(2, ratio)) });
  }
  // Use the full width for a lone print or a pair of landscapes. Portraits can sit together.
  const split = prints.length === 2 && prints.some(p => p.ratio > 1) ? 1
    : prints.length === 3 && prints[0].ratio >= prints[2].ratio ? 1 : 2;
  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { alpha: false });
  if (!ctx) throw new Error('Canvas unavailable');
  try {
    const rows = [prints.slice(0, split), prints.slice(split)].filter(row => row.length)
      .map(row => layoutRow(ctx, row, prints.length === 1));
    canvas.width = width;
    canvas.height = Math.ceil(240 + rows.reduce((sum, row) => sum + row.height + gap, 0) + 72);
    ctx.imageSmoothingQuality = 'high';
    decorate(ctx, theme, index + 1, pages.length);
    let y = 240;
    let i = 0;
    for (const row of rows) {
      let left = row.left;
      for (const card of row.cards) {
        signal.throwIfAborted();
        await drawCard(ctx, card, left + border + card.w / 2, y + row.height / 2, [-0.029, 0.023, 0.021, -0.025][i++]);
        left += card.w + 2 * border + gap;
      }
      y += row.height + gap;
    }
    const jpeg = await new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => blob ? resolve(blob) : reject(), 'image/jpeg', 0.93));
    const name = 'Sheet-' + String(index + 1).padStart(Math.max(3, String(pages.length).length), '0') + '.jpg';
    return { name, jpeg, prints };
  } finally {
    canvas.width = canvas.height = 0;
  }
}
