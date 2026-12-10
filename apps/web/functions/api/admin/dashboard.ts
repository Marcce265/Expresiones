import { z } from 'zod';
import type { CatalogContext } from '../../catalog-runtime';
import { ImageError, imageNamespace } from '../../admin/image-upload';
import { catalogImageResolver } from '../../../src/lib/domain/image-path';
import {
  detailEdge,
  inspectImage,
  maxImageBytes,
} from '../../../src/lib/imaging/inspect';
import { authorizeAdmin } from './session';
import { dashboardPage } from '../../admin/dashboard-view';

type Rpc = NonNullable<Awaited<ReturnType<typeof authorizeAdmin>>['rpc']>;
type Storage = NonNullable<
  Awaited<ReturnType<typeof authorizeAdmin>>['storage']
>;
const unavailable = 'No se pudo conectar con el panel. Inténtalo otra vez.';
const copy = z.object({
  description: z.string().trim().min(1).max(250),
  eyebrow: z.string().trim().min(1).max(250),
  title: z.string().trim().min(1).max(250),
  subtitle: z.string().trim().min(1).max(250),
});
const snapshot = z.object({
  version: z.int().positive(),
  productCount: z.int().nonnegative(),
  email: z.email().nullish(),
  cover: z.object({
    description: z.string().nullish(),
    eyebrow: z.string().nullish(),
    title: z.string().nullish(),
    subtitle: z.string().nullish(),
    image: z.string().nullish(),
  }),
});
const mediaOrigin = 'https://imagenes.example.invalid';
const maxBody = maxImageBytes + 16 * 1024;

function reply(body: unknown, status = 200, cookies: string[] = []) {
  const headers = new Headers({
    'Cache-Control': 'no-store, private',
    'X-Content-Type-Options': 'nosniff',
  });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return Response.json(body, { status, headers });
}

async function readDashboard(rpc: Rpc) {
  const response = await rpc('admin_get_dashboard_v1', {});
  if (!response.ok) throw new Error('El panel no está disponible.');
  return snapshot.parse(await response.json());
}

async function readCover(request: Request) {
  const type = request.headers.get('content-type');
  if (!type?.startsWith('multipart/form-data;') || !request.body)
    throw new ImageError('El formulario de portada no es válido.', 415);
  if (Number(request.headers.get('content-length')) > maxBody)
    throw new ImageError('La imagen supera 8 MiB.', 413);

  let received = 0;
  const stream = request.body.pipeThrough(
    new TransformStream<Uint8Array, Uint8Array>({
      transform(chunk, controller) {
        received += chunk.byteLength;
        if (received > maxBody)
          throw new ImageError('La imagen supera 8 MiB.', 413);
        controller.enqueue(chunk);
      },
    }),
  );
  const form = await new Response(stream, {
    headers: { 'Content-Type': type },
  })
    .formData()
    .catch((error: unknown) => {
      if (error instanceof ImageError) throw error;
      throw new ImageError('El formulario de portada no es válido.', 400);
    });
  const revision = form.get('version');
  const version = Number(revision);
  const validated = copy.safeParse(Object.fromEntries(form));
  if (
    typeof revision !== 'string' ||
    !/^\d+$/u.test(revision) ||
    !Number.isSafeInteger(version) ||
    version < 1 ||
    !validated.success
  )
    throw new ImageError('Revisa los campos de la portada.', 422);

  const image = form.get('image');
  if (image !== null) {
    if (!(image instanceof Blob) || image.type !== 'image/webp')
      throw new ImageError('La imagen debe estar en formato WebP.', 415);
    if (!image.size || image.size > maxImageBytes)
      throw new ImageError('La imagen debe pesar entre 1 byte y 8 MiB.', 413);
    try {
      inspectImage(
        new Uint8Array(await image.arrayBuffer()),
        image.type,
        detailEdge,
      );
    } catch {
      throw new ImageError('La imagen WebP no es válida.', 422);
    }
  }
  return { version, copy: validated.data, image };
}

async function saveCover(
  rpc: Rpc,
  storage: Storage,
  form: Awaited<ReturnType<typeof readCover>>,
) {
  const batch = form.image ? Date.now() + '-' + crypto.randomUUID() : null;
  const path = batch ? imageNamespace + batch + '/detail.webp' : null;
  if (batch) {
    const start = await rpc('admin_catalog_image_batch_v1', {
      batch_id: batch,
      operation: 'start',
    });
    if (!start.ok || (await start.json()) !== true)
      throw new ImageError(
        'No se pudo reservar la carga. Inténtalo otra vez.',
        503,
      );
  }

  try {
    if (form.image && path) {
      const upload = await storage.upload(path, form.image);
      if (!upload.ok)
        throw new ImageError(
          upload.status === 413 || upload.status === 507
            ? 'Storage no tiene espacio para la portada.'
            : 'No se pudo guardar la imagen de portada.',
          upload.status === 413 || upload.status === 507 ? 507 : 502,
        );
    }
    const saved = await rpc('admin_save_cover_v1', {
      expected_version: form.version,
      copy: form.copy,
      batch_id: batch,
    });
    if (saved.ok) return;
    const problem = (await saved.json().catch(() => null)) as {
      code?: unknown;
    } | null;
    if (problem?.code === '40001')
      throw new ImageError(
        'Otra sesión cambió el escaparate. Abre la versión actual antes de guardar.',
        409,
      );
    if (problem?.code === '42501')
      throw new ImageError('Vuelve a verificar tu identidad.', 403);
    if (problem?.code === '22023')
      throw new ImageError('Revisa la imagen y los campos de la portada.', 422);
    throw new ImageError(
      'No se pudo confirmar la publicación de la portada.',
      502,
    );
  } catch (error) {
    if (batch && path) {
      const cancelled = await rpc('admin_catalog_image_batch_v1', {
        batch_id: batch,
        operation: 'cancel',
      })
        .then(
          async (response) => response.ok && (await response.json()) === true,
        )
        .catch(() => false);
      if (cancelled) {
        await storage.remove([path]).catch(() => undefined);
      } else {
        const current = await readDashboard(rpc).catch(() => null);
        if (current?.cover.image === path) return;
      }
    }
    throw error;
  }
}

async function handle(context: CatalogContext, write: boolean) {
  const { request, env } = context;
  const search = new URL(request.url).searchParams;
  const panel = !write && search.get('view') === 'panel';
  if (
    request.headers.get('sec-fetch-site') === 'cross-site' ||
    (write && request.headers.get('origin') !== new URL(request.url).origin)
  )
    return reply({ message: 'Origen no autorizado.' }, 403);
  let cookies: string[] = [];
  try {
    const auth = await authorizeAdmin(context);
    cookies = auth.cookies;
    if (panel && (auth.status === 401 || auth.status === 403)) {
      const headers = new Headers({
        Location: '/admin/',
        'Cache-Control': 'no-store, private',
      });
      for (const cookie of cookies) headers.append('Set-Cookie', cookie);
      return new Response(null, { status: 303, headers });
    }
    if (!auth.rpc || !auth.storage)
      return reply(
        {
          message:
            auth.status === 503
              ? unavailable
              : 'Entra al panel y verifica tu identidad.',
        },
        auth.status ?? 403,
        cookies,
      );
    if (write) {
      const form = await readCover(request);
      if (form.image && env.CATALOG_PAUSE_UPLOADS === '1')
        throw new ImageError('Las subidas de imágenes están pausadas.', 503);
      await saveCover(auth.rpc, auth.storage, form);
    }
    const data = await readDashboard(auth.rpc);
    const resolve = catalogImageResolver({
      mediaOrigin,
      ...(env.CATALOG_SUPABASE_URL
        ? { supabaseOrigin: env.CATALOG_SUPABASE_URL }
        : {}),
    });
    const image = resolve(data.cover.image ?? null);
    const resolved = {
      ...data,
      cover: {
        ...data.cover,
        image: image?.startsWith(mediaOrigin)
          ? '/media' + image.slice(mediaOrigin.length)
          : image,
      },
    };
    return panel
      ? dashboardPage(resolved, cookies, {
          saved: search.get('saved') === '1',
          edit: search.get('edit') === 'cover',
        })
      : reply(resolved, 200, cookies);
  } catch (error) {
    return error instanceof ImageError
      ? reply({ message: error.message }, error.status, cookies)
      : reply({ message: unavailable }, 503, cookies);
  }
}

export const onRequestGet = (context: CatalogContext) => handle(context, false);
export const onRequestPost = (context: CatalogContext) => handle(context, true);
