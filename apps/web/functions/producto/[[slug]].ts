import { onRequestGet as catalog } from '../api/catalog';
import type { CatalogContext } from '../catalog-runtime';
import { readBoundedJson, readCatalog } from '../../src/lib/catalog/document';
import {
  distinctProduct,
  productDescription,
  productModule,
  productSchema,
} from '../../src/lib/catalog/product-page';
import { productSlug } from '../../src/lib/routes';
import { familyDisplayName } from '../../src/lib/domain/search';
import { siteOrigin } from '../../site-origin.mjs';
import {
  productJson,
  productRenderKey,
  productView,
} from '../../src/lib/catalog/product-view';

interface ProductContext extends CatalogContext {
  next(request?: Request): Promise<Response>;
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
  const requested = url.searchParams.get('opcion');
  const head = context.request.method === 'HEAD';
  if (
    !slug ||
    !productSlug.test(slug) ||
    (!head && context.request.method !== 'GET')
  )
    return context.next();
  if (!url.pathname.endsWith('/')) {
    url.pathname += '/';
    return Response.redirect(url, 308);
  }
  const headers = new Headers(context.request.headers);
  for (const name of [
    'If-None-Match',
    'If-Modified-Since',
    'Range',
    'If-Range',
  ])
    headers.delete(name);
  const assetRequest = new Request(context.request, { headers, method: 'GET' });
  const [asset, catalogResponse] = await Promise.all([
    context.next(assetRequest),
    catalog({
      ...context,
      request: new Request(new URL('/api/catalog', url)),
    }),
  ]);
  if (!catalogResponse.ok) {
    if (asset.ok) return staticPage(asset, head, 'stale');
    if (head) await asset.body?.cancel();
    const offlineHeaders = new Headers(asset.headers);
    offlineHeaders.set('Content-Type', 'text/html; charset=utf-8');
    offlineHeaders.set('Cache-Control', 'no-store');
    offlineHeaders.set('Retry-After', '10');
    offlineHeaders.set('X-Robots-Tag', 'noindex, nofollow');
    return new Response(head ? null : asset.body, {
      status: 503,
      headers: offlineHeaders,
    });
  }
  const snapshot = readCatalog(await readBoundedJson(catalogResponse));
  if (asset.ok && !requested && snapshot.items.some(({ id }) => id === slug)) {
    const html = await asset.clone().text();
    const generated = html.match(/data-catalog-version="(\d+)"/u)?.[1];
    if (Number(generated) === snapshot.version)
      return staticPage(asset, head, 'static');
  }
  return renderDetail(context, asset, url, slug, requested, snapshot);
}

async function staticPage(
  asset: Response,
  head: boolean,
  source: 'static' | 'stale',
) {
  const headers = new Headers(asset.headers);
  headers.set('Cache-Control', 'no-store');
  headers.set('X-Storefront-HTML', source);
  if (head) await asset.body?.cancel();
  return new Response(head ? null : asset.body, {
    status: asset.status,
    headers,
  });
}

async function renderDetail(
  context: ProductContext,
  asset: Response,
  url: URL,
  slug: string,
  requested: string | null,
  snapshot: ReturnType<typeof readCatalog>,
) {
  const product = snapshot.items.find((item) => item.id === slug);
  const item = snapshot.products?.find((row) => row.id === slug);
  const view = item && productView(item, requested);
  const card =
    product &&
    distinctProduct(
      {
        ...product,
        ...(view
          ? {
              label: view.label,
              priceCents: view.cents,
              detail: view.photo,
              thumbnail: view.preview,
            }
          : {}),
      },
      snapshot.items,
    );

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
  headers.set('X-Storefront-HTML', 'snapshot');
  headers.set('X-Robots-Tag', 'noindex, nofollow');
  if (context.request.method === 'HEAD') {
    await template.body?.cancel();
    return new Response(null, { status: card ? 200 : 404, headers });
  }
  if (!card) return new Response(template.body, { status: 404, headers });
  const image = card.detail || card.thumbnail;
  const module = productModule(card.category);
  const fields: Record<string, string> = {
    'Consulta SEO_PRODUCT_NAME en el catálogo de Expresiones.': escapeHtml(
      productDescription(card),
    ),
    SEO_PRODUCT_NAME: escapeHtml(card.caption),
    SEO_PRODUCT_LABEL: escapeHtml(card.label),
    SEO_PRODUCT_FAMILY: escapeHtml(
      item ? familyDisplayName(item) : card.caption,
    ),
    SEO_PRODUCT_MODULE: escapeHtml(module.name),
    SEO_PRODUCT_UNIT: escapeHtml(card.unit),
    SEO_PRODUCT_OPTION: view?.variant?.id ?? '',
    SEO_PRODUCT_KEY: item ? productRenderKey(item, requested) : '',
    SEO_PRODUCT_VERSION: String(snapshot.version),
    SEO_PRODUCT_DESCRIPTION: escapeHtml(item?.description ?? ''),
    'ficha-del-catalogo': slug,
    '/catalogo/modulo-ficha-del-catalogo/': module.path,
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
      '<figure data-product-photo hidden></figure>',
    );
  if (!image)
    html = html.replace(
      /<meta\b[^>]*(?:"og:image"|"twitter:image")[^>]*>/gu,
      '',
    );
  html = html.replace(
    /Consulta SEO_PRODUCT_NAME en el catálogo de Expresiones\.|SEO_PRODUCT_(?:NAME|LABEL|UNIT|OPTION|DESCRIPTION|KEY|VERSION|FAMILY|MODULE)|\/catalogo\/modulo-ficha-del-catalogo\/|ficha-del-catalogo|9999999\.99/gu,
    (field) => fields[field]!,
  );
  if (!view?.variant)
    html = html.replace(
      '<li data-product-trail-family>',
      '<li data-product-trail-family hidden>',
    );
  html = html.replace(
    /(<script\b[^>]*data-product-schema[^>]*>).*?(<\/script>)/su,
    (_, open: string, close: string) =>
      open + productSchema(card, new URL(siteOrigin)) + close,
  );
  html = html.replace(
    /(<script\b[^>]*data-detail-data[^>]*>).*?(<\/script>)/su,
    (_, open: string, close: string) =>
      open + productJson(item ?? null) + close,
  );
  const related = snapshot.items
    .filter(({ id, category }) => id !== card.id && category === card.category)
    .slice(0, 4);
  if (related.length) {
    const links = related
      .map(
        ({ id, caption }) =>
          `<li><a href="/producto/${id}/">${escapeHtml(caption)}</a></li>`,
      )
      .join('');
    html = html.replace(
      /(<section[^>]*data-related-products) hidden([^>]*>.*?<ul>).*?(<\/ul>)/su,
      (_, before: string, after: string, close: string) =>
        before + after + links + close,
    );
  }
  return new Response(html, { status: 200, headers });
}
