import type { APIContext } from 'astro';
import {
  fallbackAssetPaths,
  readFallbackAsset,
} from '../../../lib/catalog/build-snapshot';

export const prerender = true;

export function getStaticPaths() {
  return fallbackAssetPaths().map((asset) => ({ params: { asset } }));
}

export function GET({ params }: APIContext) {
  return new Response(readFallbackAsset(params['asset']!));
}
