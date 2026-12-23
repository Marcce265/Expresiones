import { sitemapXml } from '#lib/config/site.ts';

export const prerender = true;

export function GET(): Response {
	return new Response(sitemapXml(), { headers: { 'content-type': 'application/xml; charset=utf-8' } });
}
