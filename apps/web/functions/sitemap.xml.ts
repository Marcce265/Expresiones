import { onRequestGet as catalog } from './api/catalog';
import type { CatalogContext } from './catalog-runtime';
import { readBoundedJson, readCatalog } from '../src/lib/catalog/document';
import { sitemap } from '../src/lib/sitemap';
import { siteOrigin } from '../site-origin.mjs';

interface SitemapContext extends CatalogContext {
  next(): Promise<Response>;
}

export async function onRequestGet(context: SitemapContext) {
  const initial = await context.next();
  if (!initial.ok) return initial;
  const url = new URL('/api/catalog', context.request.url);
  const response = await catalog({ ...context, request: new Request(url) });
  if (!response.ok) return initial;
  const snapshot = readCatalog(await readBoundedJson(response));
  const xml = await initial.text();
  const staticSlugs = [
    ...xml.matchAll(/\/producto\/([a-z0-9-]+)\/<\/loc>/gu),
  ].flatMap((match) => match[1] ?? []);
  const slugs = [
    ...new Set([...staticSlugs, ...snapshot.items.map(({ id }) => id)]),
  ];
  return new Response(sitemap(new URL(siteOrigin), slugs), {
    headers: {
      'Content-Type': 'application/xml; charset=utf-8',
      'Cache-Control': 'no-cache',
      'X-Robots-Tag': 'noindex, nofollow',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
