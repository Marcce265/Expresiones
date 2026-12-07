import { z } from 'zod';
import type { CatalogContext } from '../../catalog-runtime';
import { authorizeAdmin } from './session';
import { alert, catalogLink, escape, page } from '../../admin/catalog-view';
import { slug } from '../../admin/catalog-fields';
import {
  ImageError,
  pruneImages,
  readImagePair,
  replaceImages,
  type ImageTarget,
} from '../../admin/image-upload';

const route = '/api/admin/images';
const unavailable =
  'El administrador de imágenes está temporalmente indisponible.';
const storedImage = z.object({
  version: z.number().int().nonnegative(),
  family: slug,
  variant: slug.nullable(),
  name: z.string(),
  detail: z.string().nullable(),
  thumbnail: z.string().nullable(),
});
type StoredImage = z.output<typeof storedImage>;

function params(target: ImageTarget, version: number) {
  return (
    route +
    '?' +
    new URLSearchParams({
      family: target.family,
      ...(target.variant ? { variant: target.variant } : {}),
      version: String(version),
    }).toString()
  );
}

function publicPath(path: string | null) {
  if (
    !path ||
    path.length > 512 ||
    !/^(?:[\p{L}\p{N}_][\p{L}\p{N}_. -]*\/)*[\p{L}\p{N}_][\p{L}\p{N}_. -]*\.(?:webp|png|jpe?g)$/iu.test(
      path,
    )
  )
    return null;
  const encoded = path.split('/').map(encodeURIComponent).join('/');
  return (
    (path.startsWith('assets/images/') ? '/' : '/media/catalog/') + encoded
  );
}

function uploadForm(target: ImageTarget, current: StoredImage, saved: boolean) {
  const detail = publicPath(current.detail);
  const back = catalogLink({ edit: current.family });
  return `<p><a href="${escape(back)}">Volver al producto</a></p>
<h1>${target.variant ? 'Imagen de variante' : 'Imagen principal'}</h1><p>${escape(current.name)}</p>
${saved ? alert('Imagen guardada.') : ''}
${detail ? `<p><img class="admin-image-preview" src="${escape(detail)}" width="320" height="320" alt="Imagen guardada de ${escape(current.name)}"></p>` : '<p>Este producto aún no tiene imagen.</p>'}
<form class="image-form" action="${escape(params(target, current.version))}" method="post" data-image-upload>
<label>Seleccionar imagen<input type="file" name="image" accept="image/jpeg,image/png,image/webp" required aria-describedby="image-limits"></label>
<p class="note" id="image-limits">JPEG, PNG o WebP estático de hasta 8 MiB. Se guardan dos tamaños ajustados para el catálogo.</p>
<button class="primary" disabled>Guardar imagen</button><p role="status" aria-live="polite"></p>
<noscript>Activa JavaScript para preparar los derivados WebP.</noscript></form>`;
}

function cleanForm(count?: number) {
  return `<p><a href="${catalogLink()}">Volver al catálogo</a></p><h1>Mantenimiento de imágenes</h1>
${count === undefined ? '' : alert(count === 1 ? 'Se retiró 1 archivo.' : 'Se retiraron ' + count + ' archivos.')}
<p>La limpieza marca las subidas sin referencias. Solo retira archivos de este editor que lleven al menos siete días sin uso.</p>
<form action="${route}?operation=clean" method="post">
<label class="checks"><input type="checkbox" name="confirm" value="limpiar" required>Confirmo la limpieza de archivos sin referencias</label>
<button class="primary">Ejecutar limpieza</button></form>`;
}

function json(body: unknown, status: number, cookies: string[] = []) {
  const headers = new Headers({
    'Cache-Control': 'no-store, private',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return Response.json(body, { status, headers });
}

async function handle(context: CatalogContext, post: boolean) {
  const { request } = context;
  const url = new URL(request.url);
  const isCleanup = post && url.searchParams.get('operation') === 'clean';
  const binary = post && !isCleanup;
  let cookies: string[] = [];
  const failure = (message: string, status: number) =>
    binary
      ? json({ message }, status, cookies)
      : page(
          '<h1>Imágenes del catálogo</h1>' + alert(message),
          status,
          cookies,
        );
  if (
    (post && request.headers.get('origin') !== url.origin) ||
    request.headers.get('sec-fetch-site') === 'cross-site'
  )
    return failure('Origen no autorizado.', 403);
  try {
    const auth = await authorizeAdmin(context);
    cookies = auth.cookies;
    if (!auth.rpc || !auth.storage)
      return failure(
        auth.status === 503
          ? unavailable
          : 'Entra al panel y verifica tu identidad.',
        auth.status ?? 403,
      );
    if (binary && context.env.CATALOG_PAUSE_UPLOADS === '1')
      return failure(
        'Las subidas están pausadas para proteger el espacio del catálogo.',
        503,
      );
    const { rpc, storage } = auth;
    if (isCleanup) {
      if (
        request.headers.get('content-type') !==
          'application/x-www-form-urlencoded' ||
        Number(request.headers.get('content-length')) > 256
      )
        return failure('Confirma la limpieza.', 400);
      // The only accepted payload is this checkbox, sent by a native form.
      const reader = request.body?.getReader();
      if (!reader) return failure('Confirma la limpieza.', 400);
      const decoder = new TextDecoder('utf-8', { fatal: true });
      let body = '';
      try {
        for (;;) {
          const part = await reader.read();
          if (part.done) {
            body += decoder.decode();
            break;
          }
          body += decoder.decode(part.value, { stream: true });
          if (body.length > 256) {
            await reader.cancel();
            return failure('Confirma la limpieza.', 400);
          }
        }
      } finally {
        reader.releaseLock();
      }
      if (body !== 'confirm=limpiar')
        return failure('Confirma la limpieza.', 400);
      const count = await pruneImages(rpc, storage);
      return page(cleanForm(count), 200, cookies);
    }
    if (!post && !url.searchParams.has('family'))
      return page(cleanForm(), 200, cookies);
    const valid = z
      .object({ family: slug, variant: slug.nullable() })
      .safeParse({
        family: url.searchParams.get('family'),
        variant: url.searchParams.get('variant'),
      });
    if (!valid.success)
      return failure('El producto o variante no es válido.', 400);
    const target: ImageTarget = {
      family: valid.data.family,
      ...(valid.data.variant ? { variant: valid.data.variant } : {}),
    };
    if (post) {
      const raw = url.searchParams.get('version') ?? '';
      const version = Number(raw);
      if (!/^\d+$/u.test(raw) || !Number.isSafeInteger(version))
        return failure('Recarga la versión del catálogo.', 400);
      const pair = await readImagePair(request);
      const result = await replaceImages(
        rpc,
        storage,
        { ...target, version },
        pair,
      );
      return json(result, 200, cookies);
    }
    const image = await rpc('admin_get_catalog_image_v1', {
      family_slug: target.family,
      variant_slug: target.variant ?? null,
    });
    if (!image.ok) return failure(unavailable, 503);
    const value: unknown = await image.json();
    if (value === null)
      return failure('El producto o variante ya no existe.', 404);
    return page(
      uploadForm(
        target,
        storedImage.parse(value),
        url.searchParams.get('saved') === '1',
      ),
      200,
      cookies,
      false,
      true,
    );
  } catch (error) {
    return error instanceof ImageError
      ? failure(error.message, error.status)
      : failure(unavailable, 503);
  }
}

export const onRequestGet = (context: CatalogContext) => handle(context, false);
export const onRequestPost = (context: CatalogContext) => handle(context, true);
