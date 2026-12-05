import encode from '@jsquash/webp/encode.js';

export async function encodeWebp(canvas: HTMLCanvasElement, quality: number) {
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) throw new Error('El navegador no pudo preparar el WebP.');
  const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
  const bytes = await encode(pixels, { quality: quality * 100 });
  return new Blob([bytes], { type: 'image/webp' });
}
