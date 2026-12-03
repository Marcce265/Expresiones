export interface CatalogBindings {
  CATALOG_SUPABASE_URL?: string;
  CATALOG_PUBLISHABLE_KEY?: string;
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
