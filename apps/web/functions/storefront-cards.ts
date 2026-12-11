import { escape } from './admin/catalog-view';
import type { CatalogCard, CatalogDocument } from '../src/lib/catalog/document';
import { priceText } from '../src/lib/catalog/product-view';
import {
  availableTiles,
  featuredTiles,
  tileCard,
  tileHref,
} from '../src/lib/catalog/tiles';
import { catalogSearchDefaults } from '../src/lib/domain/search';
import { modules } from '../src/lib/routes';

function photo(card: CatalogCard, lazy: boolean) {
  return card.thumbnail
    ? `<img width="480" height="480" src="${escape(card.thumbnail)}" alt="" decoding="async"${lazy ? ' loading="lazy"' : ''}>`
    : '';
}

function homeCard(card: CatalogCard, href: string) {
  return `<article class="product-card" data-product data-category="${escape(card.category)}">
    <div class="product-media">${card.thumbnail ? `<div class="skeleton product-skeleton" aria-hidden="true"></div><template>${photo(card, false)}</template><noscript>${photo(card, true)}</noscript>` : ''}</div>
    <div class="product-copy">
      <p class="product-caption">${escape(card.caption)}</p><h3>${escape(card.label)}</h3>
      <p class="product-unit">Por ${escape(card.unit)}</p>
      <div class="product-price"><span>${priceText(card.priceCents)}</span>
        <a href="${escape(href)}" class="icon-button product-open" aria-label="Ver ${escape(card.label)}"><span aria-hidden="true">→</span></a>
      </div>
    </div></article>`;
}

function catalogCard(card: CatalogCard, href: string) {
  return `<article class="product-card" data-quick-product="${escape(card.id)}">
    ${card.thumbnail ? `<div class="product-media">${photo(card, true)}</div>` : ''}
    <div class="product-copy"><h2><a class="catalog-link" href="${escape(href)}">${escape(card.caption)}</a></h2>
    <p>${escape(card.label === card.caption ? 'Por ' + card.unit : card.label)}</p>
    <p class="product-price">${priceText(card.priceCents)}</p>
    <button class="quick-chip" data-quick-add type="button" hidden>Añadir</button></div></article>`;
}

export function publicCards(
  catalog: CatalogDocument,
  pathname: string,
  query: string,
) {
  if (!catalog.products) return null;
  if (pathname === '/') {
    return {
      selector: '[data-home-grid]',
      html: featuredTiles(catalog.products)
        .map((tile) => homeCard(tileCard(tile), tileHref(tile)))
        .join(''),
      more: false,
    };
  }
  if (!pathname.startsWith('/catalogo/')) return null;
  const module = pathname.split('/')[2];
  const section = modules[module as keyof typeof modules];
  const tiles = availableTiles(catalog.products, query, section?.category);
  return {
    selector: '[data-catalog-grid]',
    html: tiles
      .slice(0, catalogSearchDefaults.pageSize)
      .map((tile) => catalogCard(tileCard(tile), tileHref(tile)))
      .join(''),
    more: tiles.length > catalogSearchDefaults.pageSize,
  };
}
