import type { APIRoute } from 'astro';
import { seoCatalog } from '../lib/catalog/seo-snapshot';
import { sitemap } from '../lib/sitemap';

export const GET: APIRoute = ({ site }) =>
  new Response(
    sitemap(
      site!,
      seoCatalog.items.map(({ id }) => id),
    ),
    { headers: { 'Content-Type': 'application/xml; charset=utf-8' } },
  );
