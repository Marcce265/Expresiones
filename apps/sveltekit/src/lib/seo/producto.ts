import { frase, nombre } from '#lib/catalog/texto.ts';
import type { CatalogProduct } from '#lib/catalog/types.ts';
import { cardPrice, isSoldOut, priceOptions } from '#lib/catalog/view.ts';
import { familyCoverImage, formatSoles } from '#lib/catalog/visual.ts';
import { canonicalUrl, siteUrl } from '#lib/config/site.ts';
import type { StockStatus } from '#lib/domain/pricing.ts';
import { brand } from './negocio.ts';

export const productPath = (slug: string): string => `/producto/${encodeURIComponent(slug)}`;

export function productTitle(product: CatalogProduct, variant = ''): string {
	return `${nombre(product.name)}${variant ? `, ${variant.toLowerCase()}` : ''} · Precio en Huancayo, Perú · Expresiones`;
}

/** Lo que Google y WhatsApp muestran bajo el título: qué es, desde cuánto y cómo llega. */
export function productDescription(product: CatalogProduct): string {
	const what = frase(product.description) || `${nombre(product.name)}.`;
	const price = cardPrice(product);
	const cost = price.cents > 0 ? ` ${price.from ? 'Desde ' : ''}${formatSoles(price.cents)} por ${price.unit}.` : '';
	return `${what.length > 110 ? `${what.slice(0, 109).replace(/[\s,.;:(]+\S*$/, '')}…` : what}${cost} Recojo en Huancayo y envíos a todo el Perú.`;
}

const availability: Partial<Record<StockStatus, string>> = {
	in_stock: 'InStock',
	low_stock: 'LimitedAvailability',
	out_of_stock: 'OutOfStock',
	made_to_order: 'MadeToOrder'
};
const absolute = (url: string): string => new URL(url, siteUrl).href;
const amount = (cents: number): string => (cents / 100).toFixed(2);

export function productImage(product: CatalogProduct): string | null {
	const photo = product.detailUrl ?? familyCoverImage(product);
	return photo ? absolute(photo) : null;
}

/** El producto y su lugar en la tienda, con los mismos precios que ve el cliente. */
export function productData(product: CatalogProduct): unknown[] {
	const url = canonicalUrl(productPath(product.id));
	const image = productImage(product);
	const prices = priceOptions(product).map((option) => option.cents).filter((cents) => cents > 0);
	const low = Math.min(...prices);
	const high = Math.max(...prices);
	const state = isSoldOut(product) ? 'OutOfStock' : availability[product.stockStatus ?? 'check_availability'];
	const common = { priceCurrency: 'PEN', url, ...(state ? { availability: `https://schema.org/${state}` } : {}) };
	const crumbs = [
		['Inicio', '/'],
		['Catálogo', '/catalogo'],
		[nombre(product.name), productPath(product.id)]
	];
	return [
		{
			'@context': 'https://schema.org',
			'@type': 'Product',
			name: nombre(product.name),
			description: frase(product.description) || nombre(product.name),
			url,
			...(image ? { image: [image] } : {}),
			...(prices.length > 0
				? {
						offers:
							low === high
								? { '@type': 'Offer', price: amount(low), seller: { '@type': 'Organization', name: brand }, ...common }
								: { '@type': 'AggregateOffer', lowPrice: amount(low), highPrice: amount(high), offerCount: prices.length, ...common }
					}
				: {})
		},
		{
			'@context': 'https://schema.org',
			'@type': 'BreadcrumbList',
			itemListElement: crumbs.map(([name, path], index) => ({ '@type': 'ListItem', position: index + 1, name, item: canonicalUrl(path!) }))
		}
	];
}
