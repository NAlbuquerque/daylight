export const acceptedPhotos = 'image/jpeg,image/png,image/webp,image/heic,image/heif,.heic,.heif';

export async function decodePhoto(file: File) {
  if (file.size > 30 * 1024 * 1024) throw new Error('Choose photos under 30 MB.');
  return createImageBitmap(file).catch(async (error: unknown) => {
    if (!/^image\/hei[cf](?:-sequence)?$/i.test(file.type) && !/\.hei[cf]$/i.test(file.name)) throw error;
    const { heicTo } = await import('heic-to/csp');
    return heicTo({ blob: file, type: 'bitmap' });
  });
}

export async function preparePhoto(file: File, maxEdge: number, maxBytes: number) {
  const image = await decodePhoto(file);
  const canvas = document.createElement('canvas');
  try {
    const scale = Math.min(1, maxEdge / Math.max(image.width, image.height));
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) throw new Error('Photo processing is unavailable.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const jpeg = await canvasJpeg(canvas, maxBytes);
    const name = file.name.replace(/\.[^.]+$/, '') + '.jpg';
    return new File([jpeg], name, { type: 'image/jpeg' });
  } finally {
    image.close();
  }
}

export async function canvasJpeg(canvas: HTMLCanvasElement, maxBytes: number) {
  for (const quality of [0.85, 0.65]) {
    const jpeg = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
    if (jpeg && jpeg.size <= maxBytes) {
      return jpeg;
    }
  }
  throw new Error('A photo could not be resized.');
}
