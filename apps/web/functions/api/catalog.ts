import {
  catalogFreshnessHeader,
  catalogLifetime,
  maximumCatalogBytes,
  readBoundedJson,
} from '../../src/lib/catalog/document';
import { projectCatalog } from '../../src/lib/catalog/project';
import {
  cached,
  edgeCache,
  remember,
  upstream,
  type CatalogContext,
} from '../catalog-runtime';

const retention = 86_400;
const staleRetry = 10_000;
interface FreshCatalog {
  payload: string;
  etag: string;
}
const recoveries = new Map<string, Promise<FreshCatalog | null>>();
const recentFailures = new Map<string, number>();

function unavailable() {
  return new Response(null, {
    status: 503,
    headers: { 'Cache-Control': 'no-store', 'Retry-After': '10' },
  });
}

function cacheKey(request: Request): Request {
  return new Request(new URL('/api/catalog?edge=v2', request.url));
}

function reply(
  body: BodyInit | null,
  etag: string,
  request: Request,
  source: 'miss' | 'hit' | 'stale',
  freshFor: number,
) {
  const match = request.headers
    .get('If-None-Match')
    ?.split(',')
    .some((token) => {
      const value = token.trim().replace(/^W\//u, '');
      return value === '*' || value === etag;
    });
  const headers = new Headers({
    'Content-Type': 'application/json; charset=utf-8',
    'X-Content-Type-Options': 'nosniff',
    'Cache-Control':
      source === 'stale'
        ? 'no-store'
        : 'public, max-age=0, must-revalidate, stale-while-revalidate=60',
    'X-Catalog-Cache': source,
    [catalogFreshnessHeader]: String(freshFor),
    ETag: etag,
  });
  return new Response(match ? null : body, {
    status: match ? 304 : 200,
    headers,
  });
}

function refresh(
  context: CatalogContext,
  cache: Cache | undefined,
  key: Request,
): Promise<FreshCatalog | null> {
  const active = recoveries.get(key.url);
  if (active) return active;
  if ((recentFailures.get(key.url) ?? 0) > Date.now())
    return Promise.resolve(null);
  recentFailures.delete(key.url);
  const pending = (async () => {
    const base = upstream(context.env);
    const apiKey = context.env.CATALOG_PUBLISHABLE_KEY;
    if (
      !base ||
      !apiKey ||
      (!apiKey.startsWith('sb_publishable_') &&
        !(base.startsWith('http:') && apiKey.startsWith('ey')))
    ) {
      return null;
    }
    const response = await fetch(
      base + '/rest/v1/rpc/get_public_storefront_snapshot_v1',
      {
        headers: { apikey: apiKey, Accept: 'application/json' },
        redirect: 'manual',
        signal: AbortSignal.timeout(2_500),
      },
    );
    if (!response.ok) throw new Error('Origen de catálogo no disponible.');
    const catalog = projectCatalog(await readBoundedJson(response), base);
    const payload = JSON.stringify(catalog);
    if (new TextEncoder().encode(payload).byteLength > maximumCatalogBytes)
      throw new RangeError('Catálogo proyectado demasiado grande.');
    const etag = `"catalog-v2-${catalog.version}"`;
    const result = new Response(payload, {
      headers: {
        ETag: etag,
        'Cache-Control': `public, max-age=${retention}`,
        'X-Catalog-Validated-At': String(Date.now()),
      },
    });
    await remember(cache, key, result);
    return { payload, etag };
  })()
    .catch(() => {
      recentFailures.set(key.url, Date.now() + staleRetry);
      return null;
    })
    .finally(() => {
      recoveries.delete(key.url);
    });
  recoveries.set(key.url, pending);
  return pending;
}

export async function onRequestGet(context: CatalogContext) {
  const key = cacheKey(context.request);
  const cache = edgeCache();
  const stored = await cached(cache, key);
  if (stored) {
    const etag = stored.headers.get('ETag')!;
    const age =
      Date.now() - Number(stored.headers.get('X-Catalog-Validated-At'));
    const freshFor = catalogLifetime - Math.max(0, age);
    if (freshFor > 0)
      return reply(stored.body, etag, context.request, 'hit', freshFor);
    context.waitUntil(refresh(context, cache, key));
    return reply(stored.body, etag, context.request, 'stale', 0);
  }
  const fresh = await refresh(context, cache, key);
  return fresh
    ? reply(fresh.payload, fresh.etag, context.request, 'miss', catalogLifetime)
    : unavailable();
}
