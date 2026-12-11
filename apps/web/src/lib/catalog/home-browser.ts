import { renderCatalogCard } from '../../components/storefront/catalog-card';
import { catalogSearchDefaults } from '../domain/search';
import type { CatalogDocument } from './document';
import { homeTitleParts } from './home-title';
import {
  availableTiles,
  featuredTiles,
  homeProducts,
  tileCard,
  tileHref,
} from './tiles';

export function renderHomeCards(
  template: Node | null | undefined,
  catalog: CatalogDocument,
  query: string,
  category: string,
  pages: number,
) {
  if (!catalog.products) {
    return {
      cards: catalog.items.map((card) => renderCatalogCard(template, card)),
      count: null,
    };
  }
  const products = homeProducts(catalog.products);
  const initial = !query.trim() && category === 'all';
  const matches = initial
    ? featuredTiles(products)
    : availableTiles(
        products,
        query,
        category === 'all' ? undefined : category,
        true,
      );
  return {
    cards: matches
      .slice(0, pages * catalogSearchDefaults.pageSize)
      .map((tile) =>
        renderCatalogCard(template, tileCard(tile), tileHref(tile)),
      ),
    count: matches.length,
  };
}

export function updateHomeContent(home: CatalogDocument['home']) {
  if (!home) return;
  for (const [selector, text] of [
    ['#home-heading', home.title],
    ['.intro-copy > p', home.subtitle],
    ['#featured-heading', home.featuredTitle],
  ] as const) {
    const target = document.querySelector(selector);
    if (
      target &&
      text &&
      target.textContent?.replace(/\s+/gu, ' ').trim() !== text
    ) {
      if (selector === '#home-heading') {
        const [start, accent, end] = homeTitleParts(text);
        const emphasis = document.createElement('em');
        emphasis.textContent = accent;
        target.replaceChildren(start, emphasis, end);
      } else target.textContent = text;
    }
  }
  const search = document.querySelector<HTMLInputElement>('#buscar');
  if (search && home.searchHint) search.placeholder = home.searchHint;
  const hero = document.querySelector<HTMLPictureElement>(
    '.intro-photo picture',
  );
  const current = hero?.querySelector('img');
  if (
    hero &&
    current &&
    home.hero &&
    ![current.getAttribute('src'), '/assets/images/catalog_hero.webp'].includes(
      home.hero,
    )
  ) {
    const candidate = new Image();
    candidate.src = home.hero;
    hero.dataset['nextHero'] = candidate.src;
    void candidate
      .decode()
      .then(() => {
        if (hero.dataset['nextHero'] !== candidate.src) return;
        for (const source of hero.querySelectorAll('source'))
          source.srcset = candidate.src;
        current.src = candidate.src;
      })
      .catch(() => undefined);
  }
}
