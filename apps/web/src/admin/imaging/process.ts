import {
  detailEdge,
  fitImage,
  inspectImage,
  maxImageBytes,
  thumbnailEdge,
} from '../../lib/imaging/inspect';

async function decode(source: Blob) {
  if (typeof createImageBitmap === 'function') {
    try {
      const bitmap = await createImageBitmap(source, {
        imageOrientation: 'from-image',
      });
      return { image: bitmap, close: () => bitmap.close() };
    } catch {
      // Some browsers decode more image formats with an HTML image element.
    }
  }
  return decodeWithImage(source);
}

async function decodeWithImage(source: Blob) {
  const url = URL.createObjectURL(source);
  const image = new Image();
  image.src = url;
  try {
    await image.decode();
    return { image, close: () => URL.revokeObjectURL(url) };
  } catch {
    URL.revokeObjectURL(url);
    throw new Error('El navegador no pudo decodificar esta imagen.');
  }
}

type Encoder = (canvas: HTMLCanvasElement, quality: number) => Promise<Blob>;
let wasm: Promise<Encoder> | undefined;

async function compatibleEncoder(canvas: HTMLCanvasElement, quality: number) {
  const native = await new Promise<Blob | null>((resolve) =>
    canvas.toBlob(resolve, 'image/webp', quality),
  );
  if (native?.type === 'image/webp') return native;
  wasm ??= import('./codec')
    .then(({ encodeWebp }) => encodeWebp)
    .catch((error: unknown) => {
      wasm = undefined;
      throw error;
    });
  return (await wasm)(canvas, quality);
}

export async function prepareImages(
  file: File,
  encode: Encoder = compatibleEncoder,
) {
  return withDerivatives(file, encode, async (derivative) => ({
    detail: await derivative(detailEdge, 0.88),
    thumbnail: await derivative(thumbnailEdge, 0.82),
  }));
}

export async function prepareCoverImage(file: File) {
  return withDerivatives(file, compatibleEncoder, (derivative) =>
    derivative(detailEdge, 0.88),
  );
}

async function withDerivatives<Result>(
  file: File,
  encode: Encoder,
  create: (
    derivative: (edge: number, quality: number) => Promise<Blob>,
  ) => Promise<Result>,
): Promise<Result> {
  if (!file.size || file.size > maxImageBytes)
    throw new Error('Selecciona una imagen no vacía de hasta 8 MiB.');
  inspectImage(new Uint8Array(await file.arrayBuffer()), file.type);
  const { image, close } = await decode(file);
  const source =
    image instanceof HTMLImageElement
      ? { width: image.naturalWidth, height: image.naturalHeight }
      : image;
  const canvas = document.createElement('canvas');
  const context = canvas.getContext('2d', { willReadFrequently: true });
  try {
    if (!context) throw new Error('El navegador no pudo preparar la imagen.');
    async function derivative(edge: number, quality: number) {
      const { width, height } = fitImage(source, edge);
      canvas.width = width;
      canvas.height = height;
      context!.imageSmoothingEnabled = true;
      context!.imageSmoothingQuality = 'high';
      let input: CanvasImageSource = image;
      let inputWidth = source.width;
      let inputHeight = source.height;
      try {
        while (inputWidth > width * 2 && inputHeight > height * 2) {
          const half = document.createElement('canvas');
          half.width = Math.round(inputWidth / 2);
          half.height = Math.round(inputHeight / 2);
          const halfContext = half.getContext('2d');
          if (!halfContext)
            throw new Error('El navegador no pudo preparar la imagen.');
          halfContext.imageSmoothingEnabled = true;
          halfContext.imageSmoothingQuality = 'high';
          halfContext.drawImage(input, 0, 0, half.width, half.height);
          if (input instanceof HTMLCanvasElement)
            input.width = input.height = 1;
          input = half;
          inputWidth = half.width;
          inputHeight = half.height;
        }
        context!.drawImage(input, 0, 0, width, height);
      } finally {
        if (input instanceof HTMLCanvasElement) input.width = input.height = 1;
      }
      const blob = await encode(canvas, quality);
      if (blob.type !== 'image/webp')
        throw new Error('El navegador no generó una imagen WebP.');
      inspectImage(new Uint8Array(await blob.arrayBuffer()), blob.type, edge);
      return blob;
    }
    return await create(derivative);
  } finally {
    canvas.width = canvas.height = 1;
    close();
  }
}
