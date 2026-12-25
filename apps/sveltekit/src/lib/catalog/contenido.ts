/**
 * Lo que trae cada paquete, rollo, set… de un producto: `attributes.contenido` («100 UNIDADES»,
 * «20 PLIEGOS POR PAQUETE»). Es informativo: no cambia el precio ni cómo se cuenta en el carrito.
 */
export interface Contenido {
	cantidad: string;
	/** Qué trae, en minúsculas y plural: «unidades», «pliegos», «metros». */
	de: string;
}

/** `null` si no hay dato o es un texto libre sin cantidad. */
export function parseContenido(text: string | null | undefined): Contenido | null {
	const match = /^([1-9]\d{0,5})\s+(\p{L}.*?)(?:\s+por\s+.+)?$/iu.exec((text ?? '').trim().replace(/\s+/g, ' '));
	return match ? { cantidad: match[1]!, de: match[2]!.toLowerCase() } : null;
}

/** « de 100 unidades», para leerse tras «por paquete»; vacío si no se sabe o trae una sola. */
export function deContenido(text: string | null | undefined): string {
	const content = parseContenido(text);
	return content && content.cantidad !== '1' ? ` de ${content.cantidad.replace(/\B(?=(\d{3})+(?!\d))/g, ' ')} ${content.de}` : '';
}
