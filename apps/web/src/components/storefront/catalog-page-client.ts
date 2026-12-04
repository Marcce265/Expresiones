import { createCatalogClient } from '../../lib/catalog/browser';
import type { CatalogDocument } from '../../lib/catalog/document';
import { availableTiles, tileCard, tileHref } from '../../lib/catalog/tiles';
import { catalogSearchDefaults } from '../../lib/domain/search';

const page = document.querySelector<HTMLElement>('[data-catalog-browser]');
const grid = page?.querySelector('[data-catalog-grid]');
const form = page?.querySelector('form');
const search = form?.querySelector('input');
const notice = page?.querySelector<HTMLElement>('[data-catalog-status]');
const empty = page?.querySelector<HTMLElement>('[data-catalog-empty]');
const next = page?.querySelector<HTMLButtonElement>('[data-catalog-more]');
const template = page?.querySelector('template')?.content.firstElementChild;
let data: CatalogDocument | undefined;
let shown = 1;
let query = new URLSearchParams(location.search).get('q')?.slice(0, 80) ?? '';
let timer: ReturnType<typeof setTimeout>;

function paint() {
  if (!grid || !template || !data?.products) return;
  const matches = availableTiles(data.products, query, page?.dataset['module']);
  const limit = catalogSearchDefaults.pageSize * shown;
  const cards = matches.slice(0, limit).map((tile) => {
    const card = tileCard(tile);
    const element = template.cloneNode(true) as HTMLElement;
    if (card.thumbnail) {
      const image = document.createElement('img');
      image.width = image.height = 480;
      image.alt = '';
      image.loading = 'lazy';
      image.decoding = 'async';
      image.src = card.thumbnail;
      image.addEventListener('error', () => image.remove(), { once: true });
      element.querySelector('[data-card-media]')!.append(image);
    }
    const link = element.querySelector('a')!;
    link.href = tileHref(tile);
    link.textContent = tile.variant ? card.label : card.caption;
    element.querySelector('[data-card-caption]')!.textContent = tile.variant
      ? card.caption
      : `Por ${card.unit}`;
    element.querySelector('.product-price')!.textContent =
      `S/ ${(card.priceCents / 100).toFixed(2)}`;
    return element;
  });
  grid.replaceChildren(...cards);
  if (empty) {
    empty.hidden = matches.length > 0;
    empty.textContent = query
      ? 'No encontramos resultados'
      : 'Por el momento no hay productos publicados en este módulo.';
  }
  if (next) next.hidden = matches.length <= limit;
}

const client = createCatalogClient(
  (catalog) => {
    data = catalog;
    if (search && catalog.home?.catalogHint)
      search.placeholder = catalog.home.catalogHint;
    if (
      query ||
      shown > 1 ||
      catalog.version !== Number(page?.dataset['version'])
    )
      paint();
  },
  (status) => {
    if (!notice) return;
    notice.hidden = status === 'ready';
    notice.textContent = {
      loading: 'Cargando catálogo…',
      ready: '',
      offline: 'Sin conexión. Se muestra la última copia disponible.',
      error:
        'El catálogo no pudo actualizarse. Se muestra la copia disponible.',
    }[status];
  },
);

function apply(mutate: boolean) {
  query = mutate
    ? (search?.value.trim() ?? '')
    : (new URLSearchParams(location.search).get('q')?.slice(0, 80) ?? '');
  shown = 1;
  if (mutate) {
    const url = new URL(location.href);
    if (query) url.searchParams.set('q', query);
    else url.searchParams.delete('q');
    if (url.href !== location.href) history.pushState(null, '', url);
  }
  if (search) search.value = query;
  paint();
}

if (search) search.value = query;
form?.addEventListener('submit', (event) => {
  event.preventDefault();
  clearTimeout(timer);
  apply(true);
});
search?.addEventListener('input', () => {
  clearTimeout(timer);
  timer = setTimeout(
    () => apply(true),
    catalogSearchDefaults.inputFilterDebounceMs,
  );
});
next?.addEventListener('click', () => {
  shown++;
  paint();
});
window.addEventListener('popstate', () => apply(false));
window.addEventListener('online', () => void client.refresh());
window.addEventListener('focus', () => void client.refresh());
window.setInterval(() => {
  if (!document.hidden) void client.refresh();
}, 5000);
void client.refresh();
