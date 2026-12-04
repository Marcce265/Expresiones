import { onRequestGet as catalog } from '../api/catalog';
import type { CatalogContext } from '../catalog-runtime';
import { readBoundedJson, readCatalog } from '../../src/lib/catalog/document';
import {
  distinctProduct,
  productDescription,
  productSchema,
} from '../../src/lib/catalog/product-page';
import { productSlug } from '../../src/lib/routes';
import { siteOrigin } from '../../site-origin.mjs';

interface ProductContext extends CatalogContext {
  next(): Promise<Response>;
  env: CatalogContext['env'] & {
    ASSETS: { fetch(request: Request): Promise<Response> };
  };
}

const htmlEscapes: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/gu, (char) => htmlEscapes[char]!);
}

export async function onRequest(context: ProductContext) {
  const url = new URL(context.request.url);
  const slug = /^\/producto\/([a-z0-9-]{1,150})\/?$/u.exec(url.pathname)?.[1];
  const asset = await context.next();
  if (
    asset.status !== 404 ||
    !slug ||
    !productSlug.test(slug) ||
    !['GET', 'HEAD'].includes(context.request.method)
  )
    return asset;
  if (!url.pathname.endsWith('/')) {
    url.pathname += '/';
    return Response.redirect(url, 308);
  }
  const catalogResponse = await catalog({
    ...context,
    request: new Request(new URL('/api/catalog', url)),
  });
  if (!catalogResponse.ok) {
    return new Response(context.request.method === 'HEAD' ? null : asset.body, {
      status: 503,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
        'Retry-After': '10',
        'X-Robots-Tag': 'noindex, nofollow',
      },
    });
  }
  const snapshot = readCatalog(await readBoundedJson(catalogResponse));
  const product = snapshot.items.find((item) => item.id === slug);
  const card = product && distinctProduct(product, snapshot.items);

  const templateUrl = new URL(
    card ? '/plantilla-interna/producto/' : '/plantilla-interna/no-disponible/',
    url,
  );
  const template = await context.env.ASSETS.fetch(new Request(templateUrl));
  if (!template.ok) return template;
  await asset.body?.cancel();
  const headers = new Headers(template.headers);
  for (const header of [
    'Content-Length',
    'Content-Encoding',
    'ETag',
    'Last-Modified',
  ])
    headers.delete(header);
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  if (context.request.method === 'HEAD') {
    await template.body?.cancel();
    return new Response(null, { status: card ? 200 : 404, headers });
  }
  if (!card) return new Response(template.body, { status: 404, headers });
  const image = card.detail || card.thumbnail;
  const fields: Record<string, string> = {
    'Consulta SEO_PRODUCT_NAME en el catálogo de Expresiones.': escapeHtml(
      productDescription(card),
    ),
    SEO_PRODUCT_NAME: escapeHtml(card.caption),
    SEO_PRODUCT_LABEL: escapeHtml(card.label),
    SEO_PRODUCT_UNIT: escapeHtml(card.unit),
    'ficha-del-catalogo': slug,
    '9999999.99': (card.priceCents / 100).toFixed(2),
  };
  let html = await template.text();
  if (image)
    html = html.replaceAll(
      '/assets/images/seo-product-image.webp',
      escapeHtml(image),
    );
  if (!image)
    html = html.replace(
      /<figure\s+data-product-photo[^>]*>.*?<\/figure>/su,
      '',
    );
  if (!image)
    html = html.replace(
      /<meta\b[^>]*(?:"og:image"|"twitter:image")[^>]*>/gu,
      '',
    );
  html = html.replace(
    /Consulta SEO_PRODUCT_NAME en el catálogo de Expresiones\.|SEO_PRODUCT_(?:NAME|LABEL|UNIT)|ficha-del-catalogo|9999999\.99/gu,
    (field) => fields[field]!,
  );
  html = html.replace(
    /(<script\b[^>]*data-product-schema[^>]*>).*?(<\/script>)/su,
    (_, open: string, close: string) =>
      open + productSchema(card, new URL(siteOrigin)) + close,
  );
  return new Response(html, { status: 200, headers });
}
