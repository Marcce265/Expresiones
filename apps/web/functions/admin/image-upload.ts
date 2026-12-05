import {
  detailEdge,
  fitImage,
  inspectImage,
  maxImageBytes,
  thumbnailEdge,
} from '../../src/lib/imaging/inspect';

const looseLimit = 2 * maxImageBytes + 4;
export const imageNamespace = 'admin-images/v1/';
export const objectPattern =
  /^admin-images\/v1\/\d{13}-[0-9a-f-]{36}\/(?:detail|thumb)\.webp$/u;
type ImagePair = { thumbnail: Blob; detail: Blob };

export class ImageError extends Error {
  constructor(
    message: string,
    readonly status: number,
  ) {
    super(message);
  }
}

export async function readImagePair(request: Request): Promise<ImagePair> {
  if (
    request.headers.get('content-type') !== 'application/octet-stream' ||
    !request.body
  )
    throw new ImageError('Envía los dos derivados WebP.', 415);
  const size = request.headers.get('content-length');
  const limit = size === null ? looseLimit : Number(size);
  if (!Number.isSafeInteger(limit) || limit <= 4 || limit > looseLimit)
    throw new ImageError('Uno de los archivos supera 8 MiB.', 413);
  const chunks: Uint8Array[] = [];
  const reader = request.body.getReader();
  let offset = 0;
  try {
    for (;;) {
      const part = await reader.read();
      if (part.done) break;
      if (part.value.byteLength + offset > limit) {
        await reader.cancel();
        throw new ImageError('Uno de los archivos supera 8 MiB.', 413);
      }
      chunks.push(part.value);
      offset += part.value.byteLength;
    }
  } finally {
    reader.releaseLock();
  }
  if (offset <= 4 || (size !== null && offset !== limit))
    throw new ImageError('La carga llegó incompleta.', 400);
  const buffers = new Uint8Array(offset);
  let cursor = 0;
  for (const chunk of chunks) {
    buffers.set(chunk, cursor);
    cursor += chunk.byteLength;
  }
  const thumbBytes = new DataView(buffers.buffer).getUint32(0);
  const rest = offset - 4 - thumbBytes;
  if (
    !thumbBytes ||
    thumbBytes > maxImageBytes ||
    rest <= 0 ||
    rest > maxImageBytes
  )
    throw new ImageError('Cada derivado debe pesar entre 1 byte y 8 MiB.', 413);
  const thumb = buffers.subarray(4, 4 + thumbBytes);
  const detail = buffers.subarray(4 + thumbBytes, offset);
  try {
    const small = inspectImage(thumb, 'image/webp', thumbnailEdge);
    const large = inspectImage(detail, 'image/webp', detailEdge);
    const expected = fitImage(large, thumbnailEdge);
    if (
      Math.abs(expected.width - small.width) > 1 ||
      Math.abs(expected.height - small.height) > 1
    )
      throw new Error('Los derivados tienen proporciones distintas.');
  } catch (error) {
    throw new ImageError(
      error instanceof Error ? error.message : 'Derivados inválidos.',
      422,
    );
  }
  return {
    thumbnail: new Blob([thumb], { type: 'image/webp' }),
    detail: new Blob([detail], { type: 'image/webp' }),
  };
}

type Rpc = (method: string, body: Record<string, unknown>) => Promise<Response>;
type Storage = {
  upload(path: string, blob: Blob): Promise<Response>;
  remove(paths: string[]): Promise<Response>;
};
export type ImageTarget = { family: string; variant?: string };
type RequestTarget = ImageTarget & { version: number };

function capacity(status: number) {
  return status === 413 || status === 507;
}

export async function replaceImages(
  rpc: Rpc,
  storage: Storage,
  target: RequestTarget,
  pair: ImagePair,
) {
  const batch = Date.now() + '-' + crypto.randomUUID();
  const prefix = imageNamespace + batch + '/';
  const detail = prefix + 'detail.webp';
  const thumb = prefix + 'thumb.webp';
  const reservation = { batch_id: batch };
  const start = await rpc('admin_catalog_image_batch_v1', {
    ...reservation,
    operation: 'start',
  });
  if (!start.ok || (await start.json()) !== true)
    throw new ImageError(
      'No se pudo reservar la carga. Inténtalo otra vez.',
      503,
    );

  let finalizing = false;
  try {
    const derivatives = [
      [detail, pair.detail],
      [thumb, pair.thumbnail],
    ] as const;
    for (const [path, blob] of derivatives) {
      const result = await storage.upload(path, blob);
      if (!result.ok)
        throw capacity(result.status)
          ? new ImageError('Storage no tiene espacio para esta imagen.', 507)
          : new ImageError('No pudieron guardarse los dos WebP.', 502);
    }
    finalizing = true;
    const saved = await rpc('admin_set_catalog_images_v1', {
      expected_version: target.version,
      family_slug: target.family,
      variant_slug: target.variant ?? null,
      ...reservation,
    });
    if (!saved.ok) {
      const problem = (await saved.json().catch(() => null)) as {
        code?: unknown;
      } | null;
      if (problem?.code === '40001')
        throw new ImageError(
          'Otra sesión cambió el catálogo. Recarga antes de reemplazar la imagen.',
          409,
        );
      throw new ImageError('Supabase no confirmó el reemplazo.', 502);
    }
    return { detail, thumbnail: thumb };
  } catch (error) {
    // Cancel is serialized with commit. An ambiguous success must never delete live objects.
    const cancelled = await rpc('admin_catalog_image_batch_v1', {
      ...reservation,
      operation: 'cancel',
    })
      .then(async (response) => response.ok && (await response.json()) === true)
      .catch(() => false);
    if (cancelled) {
      await storage.remove([detail, thumb]).catch(() => undefined);
    } else if (finalizing) {
      const current = await rpc('admin_get_catalog_image_v1', {
        family_slug: target.family,
        variant_slug: target.variant ?? null,
      })
        .then(async (response) =>
          response.ok
            ? ((await response.json()) as {
                detail?: unknown;
                thumbnail?: unknown;
              } | null)
            : null,
        )
        .catch(() => null);
      if (current?.detail === detail && current.thumbnail === thumb)
        return { detail, thumbnail: thumb };
    }
    throw error;
  }
}

export async function pruneImages(rpc: Rpc, storage: Storage) {
  const candidates = await rpc('admin_prune_catalog_images_v1', {});
  if (!candidates.ok)
    throw new ImageError('No se pudo consultar la limpieza.', 503);
  const list: unknown = await candidates.json();
  if (
    !Array.isArray(list) ||
    list.length > 100 ||
    list.some(
      (item: unknown) => typeof item !== 'string' || !objectPattern.test(item),
    )
  )
    throw new ImageError('La limpieza devolvió rutas inesperadas.', 503);
  if (!list.length) return 0;
  const result = await storage.remove(list);
  if (!result.ok) throw new ImageError('Storage no confirmó la limpieza.', 502);
  const removed: unknown = await result.json();
  if (!Array.isArray(removed))
    throw new ImageError('Storage no confirmó los objetos retirados.', 502);
  return removed.length;
}
