import { fallbackCatalog } from '../lib/catalog/build-snapshot';

export const prerender = true;

export function GET() {
  return Response.json(fallbackCatalog);
}
