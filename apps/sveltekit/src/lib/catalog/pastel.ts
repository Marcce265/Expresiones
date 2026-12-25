import type { CatalogProduct } from './types';

/**
 * Fotos preparadas con fondo pastel (`static/images/pastel/<producto>.webp`): el producto conserva su color
 * real, solo cambia el fondo liso. Cada una vale mientras la portada siga siendo la misma; si la dueña sube
 * otra desde el panel, manda la suya.
 */
const prepared: Readonly<Record<string, { cover: string; tone: string }>> = {
	'coronitas-decorativas': { cover: '1794374693962000-source-fd553a94-6061-4bad-bd26-6a5649346281.webp', tone: '#fadde2' },
	'alambre-floral': { cover: 'alambre-floral.webp', tone: '#ddecdb' },
	'ganchos-para-foto': { cover: '1794374758262000-source-804a2255-9753-45fc-b696-2c7f0c2fb727.webp', tone: '#d9e9f5' },
	'papel-leche-cortado': { cover: 'papel-leche-cortado.webp', tone: '#fce4d1' },
	'cinta-tornasol-4cm-7m': { cover: 'cinta-organza-tornasol.webp', tone: '#eae0f6' },
	'cinta-organza-con-perlas': { cover: 'cinta-organza-con-perlas.webp', tone: '#fadde2' },
	'cinta-corazones-dorados': { cover: 'cinta-corazones-dorados.webp', tone: '#faecc4' },
	'cinta-eternal-love': { cover: 'cinta-eternal-love.webp', tone: '#eae0f6' },
	'perlas-decorativas': { cover: 'perlas-decorativas.webp', tone: '#fce4d1' },
	'floratape': { cover: 'floratape.webp', tone: '#faecc4' },
	'mariposas-decorativas': { cover: 'mariposas-decorativas.webp', tone: '#eae0f6' },
	'cautin': { cover: '1794374487073000-source-fbfa7d39-41e3-4ffb-b950-53a6e64a3718.webp', tone: '#ddecdb' },
	'papel-coreano-m-13': { cover: 'm-13.webp', tone: '#fce4d1' },
	'papel-coreano-m-17': { cover: 'm-17.webp', tone: '#d9e9f5' },
};
const tones = ['#fadde2', '#fce4d1', '#eae0f6', '#ddecdb', '#d9e9f5', '#faecc4'] as const;

type Product = Pick<CatalogProduct, 'id' | 'detailUrl' | 'thumbUrl'>;

/** Foto con fondo pastel del producto, o `null` si no tiene o su portada cambió. Las tarjetas usan la de 480 px: pesa la cuarta parte. */
export function pastelPhoto(product: Product, width?: 480 | 720): string | null {
	const own = prepared[product.id];
	const name = own?.cover.replace(/\.webp$/, '');
	const current = [product.detailUrl, product.thumbUrl].find((url) => url);
	return own && name && current?.includes(name) ? `/images/pastel/${width ? `${width}/` : ''}${product.id}.webp` : null;
}

/** Color del marco: el de su foto preparada o uno estable por producto. */
export function pastelTone(product: Product): string {
	if (pastelPhoto(product)) return prepared[product.id]!.tone;
	let hash = 0;
	for (const char of product.id) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	return tones[hash % tones.length]!;
}
