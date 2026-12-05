import type { CatalogCard } from '../../lib/catalog/document';
import { productPath } from '../../lib/routes';

export function renderCatalogCard(
  cardTemplate: Node | null | undefined,
  item: CatalogCard,
  href = productPath(item.id),
) {
  const element = cardTemplate?.cloneNode(true);
  if (!(element instanceof HTMLElement)) return null;
  element.dataset['category'] = item.category;
  element.dataset['terms'] = item.terms;
  element.dataset['detail'] = item.detail ?? '';
  element.dataset['href'] = href;
  const fields = {
    h3: item.label,
    '.product-caption': item.caption,
    '.product-unit': 'Por ' + item.unit,
    '.product-price span': 'S/ ' + (item.priceCents / 100).toFixed(2),
  };
  for (const [selector, text] of Object.entries(fields)) {
    const field = element.querySelector(selector);
    if (field) field.textContent = text;
  }
  element
    .querySelector('button')
    ?.setAttribute('aria-label', 'Ver ' + item.label);
  const template = element.querySelector('template');
  const image = template?.content.querySelector('img');
  element.querySelector('noscript')?.remove();
  if (image && item.thumbnail) {
    image.src = item.thumbnail;
    image.width = 480;
    image.height = 480;
    if (item.detail && item.detail !== item.thumbnail)
      image.srcset = item.thumbnail + ' 1x, ' + item.detail + ' 2x';
  } else {
    template?.remove();
    element.querySelector('.product-skeleton')?.classList.remove('skeleton');
  }
  return element;
}
