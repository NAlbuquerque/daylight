export type Crop = { x: number; y: number; zoom: number };

export function photoCrop(image: { width: number; height: number }, crop: Crop) {
  const size = Math.min(image.width, image.height) / crop.zoom;
  const clamp = (center: number, length: number) => Math.max(size / 2, Math.min(center, length - size / 2));
  return { x: clamp(crop.x, image.width), y: clamp(crop.y, image.height), size };
}
