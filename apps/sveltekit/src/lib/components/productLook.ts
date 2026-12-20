/**
 * Aspecto de un producto sin foto en la tienda: emoji y fondo pastel estables por producto.
 * Misma paleta y regla que el panel (copiada aquí: la tienda no importa código del panel).
 */
export const palettes: readonly (readonly [string, string])[] = [
	['#f9e1e3', '#f4ccd4'],
	['#f8e9d9', '#efd4b8'],
	['#eaf0dc', '#d4e1bd'],
	['#f1e8f6', '#e3d3ef'],
	['#faefd9', '#f6deaa'],
	['#e4edf5', '#cbdfee'],
	['#f9e8e1', '#f3cdbb']
];
const moduleEmoji: Record<string, string> = { materials: '🌷', korean_paper: '💌', crowns: '👑' };

export interface ProductLook {
	emoji: string;
	tone: number;
}

function toneFor(key: string): number {
	let hash = 0;
	for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
	return hash % palettes.length;
}

/** Emoji y tono: los elegidos en el panel (`attributes`) o los del módulo e identificador. */
export function productLook(product: { id: string; category: string; attributes: Record<string, string> }): ProductLook {
	const tone = product.attributes.tone;
	return {
		emoji: product.attributes.emoji || (moduleEmoji[product.category] ?? '🌷'),
		tone: tone !== undefined && tone !== '' && Number.isInteger(Number(tone)) ? Number(tone) % palettes.length : toneFor(product.id)
	};
}
