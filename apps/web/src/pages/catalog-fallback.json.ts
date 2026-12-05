import { seoCatalog } from '../lib/catalog/seo-snapshot';

export const prerender = true;

export function GET() {
  return Response.json(seoCatalog);
}
