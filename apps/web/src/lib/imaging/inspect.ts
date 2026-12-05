export const maxImageBytes = 8 * 1024 * 1024;
export const maxSourceEdge = 8_000;
export const maxSourcePixels = 24_000_000;
export const detailEdge = 1200;
export const thumbnailEdge = 480;

type ImageMime = 'image/jpeg' | 'image/png' | 'image/webp';
type ImageSize = { width: number; height: number };

function fourCC(view: DataView, offset: number) {
  return view.getUint32(offset) >>> 0;
}

const four = (text: string) =>
  [...text].reduce((value, char) => (value << 8) | char.charCodeAt(0), 0) >>> 0;

function png(view: DataView): ImageSize | undefined {
  if (
    view.byteLength < 45 ||
    fourCC(view, 0) !== 0x89504e47 ||
    fourCC(view, 4) !== 0x0d0a1a0a ||
    view.getUint32(8) !== 13 ||
    fourCC(view, 12) !== four('IHDR')
  )
    return;
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  let hasData = false;
  for (let offset = 33; offset + 12 <= view.byteLength;) {
    const length = view.getUint32(offset);
    const kind = fourCC(view, offset + 4);
    const next = offset + length + 12;
    if (next > view.byteLength || kind === four('acTL')) return;
    if (kind === four('IDAT')) hasData = true;
    if (kind === four('IEND'))
      return hasData && length === 0 && next === view.byteLength
        ? { width, height }
        : undefined;
    offset = next;
  }
  return undefined;
}

function jpeg(view: DataView): ImageSize | undefined {
  if (
    view.byteLength < 20 ||
    view.getUint16(0) !== 0xffd8 ||
    view.getUint16(view.byteLength - 2) !== 0xffd9
  )
    return;
  let size: ImageSize | undefined;
  for (let offset = 2; offset + 4 <= view.byteLength;) {
    if (view.getUint8(offset++) !== 0xff) return;
    while (offset + 3 <= view.byteLength && view.getUint8(offset) === 0xff)
      offset++;
    if (offset + 3 > view.byteLength) return;
    const marker = view.getUint8(offset++);
    const length = view.getUint16(offset);
    if (length < 2 || offset + length > view.byteLength) return;
    if (marker === 0xda)
      return length >= 6 && offset + length < view.byteLength - 2
        ? size
        : undefined;
    const isFrame =
      marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker);
    if (isFrame) {
      if (length < 8 || size) return;
      size = {
        height: view.getUint16(offset + 3),
        width: view.getUint16(offset + 5),
      };
    }
    offset += length;
  }
  return undefined;
}

function webp(view: DataView): ImageSize | undefined {
  if (
    view.byteLength < 26 ||
    fourCC(view, 0) !== four('RIFF') ||
    view.getUint32(4, true) + 8 !== view.byteLength ||
    fourCC(view, 8) !== four('WEBP')
  )
    return;
  let declared: ImageSize | undefined;
  let image: ImageSize | undefined;
  let offset = 12;
  for (
    let chunks = 0;
    offset + 8 <= view.byteLength && chunks < 128;
    chunks++
  ) {
    const kind = fourCC(view, offset);
    const length = view.getUint32(offset + 4, true);
    const start = offset + 8;
    const next = start + length + (length % 2);
    if (
      next > view.byteLength ||
      kind === four('ANIM') ||
      kind === four('ANMF')
    )
      return;
    if (kind === four('VP8X')) {
      if (offset !== 12 || length !== 10 || view.getUint8(start) & 0x02) return;
      const dimension = (at: number) =>
        1 + view.getUint16(at, true) + 65536 * view.getUint8(at + 2);
      declared = { width: dimension(start + 4), height: dimension(start + 7) };
    }
    if (kind === four('VP8 ')) {
      if (
        image ||
        length < 11 ||
        view.getUint8(start) & 1 ||
        view.getUint8(start + 3) !== 0x9d ||
        view.getUint16(start + 4) !== 0x012a
      )
        return;
      image = {
        width: view.getUint16(start + 6, true) & 0x3fff,
        height: view.getUint16(start + 8, true) & 0x3fff,
      };
    }
    if (kind === four('VP8L')) {
      if (image || length < 6 || view.getUint8(start) !== 0x2f) return;
      const bits = view.getUint32(start + 1, true);
      if (bits >>> 29) return;
      image = {
        width: (bits & 0x3fff) + 1,
        height: ((bits >>> 14) & 0x3fff) + 1,
      };
    }
    offset = next;
  }
  if (
    !image ||
    offset !== view.byteLength ||
    (declared &&
      (declared.width !== image.width || declared.height !== image.height))
  )
    return;
  return image;
}

const signatures: Record<ImageMime, (view: DataView) => ImageSize | undefined> =
  {
    'image/jpeg': jpeg,
    'image/png': png,
    'image/webp': webp,
  };

export function inspectImage(
  buffer: Uint8Array,
  mime: string,
  edge = maxSourceEdge,
): ImageSize {
  if (!buffer.byteLength || buffer.byteLength > maxImageBytes)
    throw new Error('La imagen debe pesar más de 0 bytes y hasta 8 MiB.');
  if (!Object.hasOwn(signatures, mime))
    throw new Error('Usa una imagen JPEG, PNG o WebP.');
  const parse = signatures[mime as ImageMime];
  const size = parse(
    new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength),
  );
  if (!size || !size.width || !size.height)
    throw new Error('El archivo está dañado o no coincide con su formato.');
  if (
    Math.max(size.width, size.height) > edge ||
    size.width * size.height > maxSourcePixels
  )
    throw new Error('La imagen supera el límite de dimensiones.');
  return size;
}

export function fitImage(
  { width, height }: ImageSize,
  bound: number,
): ImageSize {
  const scale = Math.min(1, bound / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}
