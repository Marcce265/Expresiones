import {
  cached,
  edgeCache,
  remember,
  upstream,
  type CatalogContext,
} from '../../catalog-runtime';

const mime = {
  webp: 'image/webp',
  png: 'image/png',
  jpg: 'image/jpeg',
  jpeg: 'image/jpeg',
} as const;
const objectPath =
  /^(?:[\p{L}\p{N}_][\p{L}\p{N}_. -]*\/)*[\p{L}\p{N}_][\p{L}\p{N}_. -]*\.(webp|png|jpe?g)$/iu;
const maximumImageBytes = 8 * 1024 * 1024;

function status(code: number) {
  return new Response(null, {
    status: code,
    headers: { 'Cache-Control': 'no-store' },
  });
}

export async function onRequestGet(context: CatalogContext) {
  const { pathname, origin } = new URL(context.request.url);
  let path: string;
  try {
    path = decodeURIComponent(pathname.slice('/media/catalog/'.length));
  } catch {
    return status(404);
  }
  const ext =
    path.length <= 512
      ? (objectPath.exec(path)?.[1]?.toLowerCase() as
          keyof typeof mime | undefined)
      : undefined;
  if (!ext || /%(?:2f|5c)/iu.test(pathname)) return status(404);
  const base = upstream(context.env);
  if (!base) return status(503);
  const object = path.split('/').map(encodeURIComponent).join('/');
  const key = new Request(origin + '/media/catalog/' + object);
  const cache = edgeCache();
  const hit = await cached(cache, key);
  if (hit) return hit;
  try {
    const remote = await fetch(
      base + '/storage/v1/object/public/catalog/' + object,
      {
        redirect: 'manual',
        signal: AbortSignal.timeout(4_000),
      },
    );
    if (!remote.ok) return status(remote.status === 404 ? 404 : 502);
    const length = Number(remote.headers.get('Content-Length'));
    if (
      !remote.body ||
      !length ||
      length > maximumImageBytes ||
      remote.headers.get('Content-Type') !== mime[ext]
    ) {
      return status(502);
    }
    const response = new Response(remote.body, {
      headers: {
        'Content-Type': mime[ext],
        'Content-Length': String(length),
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=31536000, immutable',
      },
    });
    context.waitUntil(remember(cache, key, response.clone()));
    return response;
  } catch {
    return status(502);
  }
}
