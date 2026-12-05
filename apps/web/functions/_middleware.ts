import { onRequestGet as readCatalog } from './api/catalog';
import type { CatalogContext } from './catalog-runtime';
import { contactUrl } from '../src/lib/routes';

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
  setInnerContent(text: string): void;
};
declare class HTMLRewriter {
  on(selector: string, handler: { element(element: Element): void }): this;
  transform(response: Response): Response;
}
type PageContext = CatalogContext & {
  next(request?: Request): Promise<Response>;
};

function applyCopy(response: Response, copy: Record<string, unknown>) {
  const value = (key: string | null) => {
    const text = key && copy[aliases[key] ?? key];
    return typeof text === 'string' ? text.trim() : '';
  };
  const rewriter = new HTMLRewriter()
    .on('[data-store-copy]', {
      element(element) {
        const text = value(element.getAttribute('data-store-copy'));
        if (
          text &&
          ![
            'Encuentra lo que necesitas para crear y expresar más.',
            'Más consultados',
          ].includes(text)
        )
          element.setInnerContent(text);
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
        element.setAttribute('data-order-copy', JSON.stringify(cartCopy));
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
  const hero = value('hero');
  if (/^\/media\/catalog\//u.test(hero)) {
    rewriter.on('.intro-photo source', {
      element(element) {
        element.setAttribute('srcset', hero);
      },
    });
    rewriter.on('.intro-photo img', {
      element(element) {
        element.setAttribute('src', hero);
      },
    });
  }
  const headers = new Headers(response.headers);
  for (const header of ['ETag', 'Last-Modified', 'Content-Length'])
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
  const { request } = context;
  const pathname = new URL(request.url).pathname;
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
    const { home } = (await catalog.json()) as {
      home?: Record<string, unknown>;
    };
    return home ? applyCopy(response, home) : response;
  } catch {
    return response;
  }
}
