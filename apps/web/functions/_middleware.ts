import { onRequestGet as readCatalog } from './api/catalog';
import type { CatalogContext } from './catalog-runtime';
import { contactUrl } from '../src/lib/routes';
import { readCatalog as parseCatalog } from '../src/lib/catalog/document';
import { publicCards } from './storefront-cards';
import { withSecurityHeaders } from './security-headers';
import { escape } from './admin/admin-shell';
import { homeTitleParts } from '../src/lib/catalog/home-title';
import { emptyCartCopy } from '../src/lib/cart/presentation';

const editedPages = new Set([
  '/',
  '/ayuda/',
  '/privacidad/',
  '/carrito/',
  '/cotizacion/',
  '/coordinar/',
  '/revisar/',
]);
const aliases: Record<string, string> = {
  'home.title': 'title',
  'home.subtitle': 'subtitle',
  'home.searchHint': 'searchHint',
  'home.featuredTitle': 'featuredTitle',
  'catalog.searchHint': 'catalogHint',
};
type Element = {
  getAttribute(name: string): string | null;
  setAttribute(name: string, value: string): void;
  removeAttribute(name: string): void;
  setInnerContent(text: string, options?: { html: boolean }): void;
};
declare class HTMLRewriter {
  on(selector: string, handler: { element(element: Element): void }): this;
  transform(response: Response): Response;
}
type PageContext = CatalogContext & {
  next(request?: Request): Promise<Response>;
};

function applySnapshot(
  response: Response,
  catalog: ReturnType<typeof parseCatalog>,
  url: URL,
) {
  const copy = catalog.home ?? {};
  const value = (key: string | null) => {
    const text = key && copy[aliases[key] ?? key];
    return typeof text === 'string' ? text.trim() : '';
  };
  const rewriter = new HTMLRewriter()
    .on('[data-store-copy]', {
      element(element) {
        const key = element.getAttribute('data-store-copy');
        const text = value(key);
        if (key === 'home.title' && text) {
          const [start, accent, end] = homeTitleParts(text);
          element.setInnerContent(
            accent
              ? escape(start) + '<em>' + escape(accent) + '</em>' + escape(end)
              : escape(start),
            { html: true },
          );
        } else if (
          text &&
          (key !== 'home.featuredTitle' || text !== 'Más consultados')
        ) {
          element.setInnerContent(text);
        }
        if (text && element.getAttribute('data-store-optional') !== null)
          element.removeAttribute('hidden');
      },
    })
    .on('[data-order-copy]', {
      element(element) {
        const cartCopy = Object.fromEntries(
          Object.entries(copy).filter(
            ([key, text]) =>
              key.startsWith('quote.') && typeof text === 'string',
          ),
        );
        element.setAttribute(
          'data-order-copy',
          JSON.stringify(
            url.pathname === '/carrito/'
              ? { ...emptyCartCopy, ...cartCopy }
              : cartCopy,
          ),
        );
      },
    })
    .on('[data-store-brand]', {
      element(element) {
        const brand = value('brand.name');
        if (brand) element.setAttribute('alt', brand);
      },
    })
    .on('[data-store-placeholder]', {
      element(element) {
        const text = value(element.getAttribute('data-store-placeholder'));
        if (text) element.setAttribute('placeholder', text);
      },
    })
    .on(`a[href="${contactUrl}"]`, {
      element(element) {
        const phone = value('phone');
        if (/^\d{9,15}$/u.test(phone))
          element.setAttribute('href', 'https://wa.me/' + phone);
      },
    });
  if (url.pathname === '/') {
    const hero = value('hero');
    const configured = hero.startsWith('/media/catalog/') ? hero : '';
    for (const [tag, attribute] of [
      ['source', 'srcset'],
      ['img', 'src'],
    ] as const) {
      rewriter.on('.intro-photo ' + tag, {
        element(element) {
          const path = configured || element.getAttribute('data-fallback');
          if (path) element.setAttribute(attribute, path);
        },
      });
    }
  }
  const cards = publicCards(
    catalog,
    url.pathname,
    url.searchParams.get('q')?.slice(0, 80) ?? '',
  );
  if (cards) {
    rewriter.on(cards.selector, {
      element(element) {
        element.setInnerContent(cards.html, { html: true });
      },
    });
    const empty = (element: Element) => {
      if (cards.html) element.setAttribute('hidden', '');
      else element.removeAttribute('hidden');
    };
    if (url.pathname === '/')
      rewriter.on('.featured .empty-state', { element: empty });
    else {
      rewriter
        .on('[data-catalog-empty]', { element: empty })
        .on('[data-catalog-more]', {
          element(element) {
            if (cards.more) element.removeAttribute('hidden');
            else element.setAttribute('hidden', '');
          },
        });
    }
  }
  const headers = new Headers(response.headers);
  for (const header of [
    'ETag',
    'Last-Modified',
    'Content-Length',
    'Content-Encoding',
  ])
    headers.delete(header);
  headers.set('Cache-Control', 'public, max-age=0, must-revalidate');
  return rewriter.transform(
    new Response(response.body, {
      headers,
      status: response.status,
      statusText: response.statusText,
    }),
  );
}

export async function onRequest(context: PageContext) {
  const response = await storefront(context);
  return withSecurityHeaders(response, new URL(context.request.url));
}

async function storefront(context: PageContext) {
  const { request } = context;
  const url = new URL(request.url);
  const { pathname } = url;
  if (
    request.method !== 'GET' ||
    (!editedPages.has(pathname) && !pathname.startsWith('/catalogo/'))
  )
    return context.next();
  const headers = new Headers(request.headers);
  headers.delete('If-None-Match');
  headers.delete('If-Modified-Since');
  const response = await context.next(new Request(request, { headers }));
  if (
    response.status !== 200 ||
    !response.headers.get('content-type')?.includes('text/html')
  )
    return response;
  try {
    const catalog = await readCatalog({
      env: context.env,
      waitUntil: (promise) => context.waitUntil(promise),
      request: new Request(new URL('/api/catalog', request.url)),
    });
    if (!catalog.ok) return response;
    return applySnapshot(response, parseCatalog(await catalog.json()), url);
  } catch {
    return response;
  }
}
