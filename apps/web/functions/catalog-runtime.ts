import { readBoundedJson } from '../src/lib/catalog/document';

export interface CatalogBindings {
  CATALOG_SUPABASE_URL?: string;
  CATALOG_PUBLISHABLE_KEY?: string;
  CONSENT_HASH_SECRET?: string;
  CATALOG_PAUSE_UPLOADS?: string;
}

export interface CatalogContext {
  request: Request;
  env: CatalogBindings;
  waitUntil(promise: Promise<unknown>): void;
}

export function upstream(env: CatalogBindings): string | null {
  const url = env.CATALOG_SUPABASE_URL;
  return url === 'https://clvxfpvkufuixfraqwil.supabase.co' ||
    url === 'http://127.0.0.1:54321' ||
    url === 'http://localhost:54321'
    ? url
    : null;
}

export function edgeCache(): Cache | undefined {
  if (typeof caches === 'undefined') return undefined;
  return (caches as CacheStorage & { default?: Cache }).default;
}

export async function cached(
  cache: Cache | undefined,
  key: Request,
): Promise<Response | undefined> {
  return cache?.match(key).catch(() => undefined);
}

export async function remember(
  cache: Cache | undefined,
  key: Request,
  response: Response,
) {
  await cache?.put(key, response).catch(() => undefined);
}

export async function readPublicSnapshot(env: CatalogBindings) {
  const base = upstream(env);
  const apiKey = env.CATALOG_PUBLISHABLE_KEY;
  if (
    !base ||
    !apiKey ||
    (!apiKey.startsWith('sb_publishable_') &&
      !(base.startsWith('http:') && apiKey.startsWith('ey')))
  )
    return null;
  const response = await fetch(
    base + '/rest/v1/rpc/get_public_storefront_snapshot_v1',
    {
      headers: { apikey: apiKey, Accept: 'application/json' },
      redirect: 'manual',
      signal: AbortSignal.timeout(2_500),
    },
  );
  if (!response.ok) throw new Error('Origen de catálogo no disponible.');
  return { base, data: await readBoundedJson(response) };
}
