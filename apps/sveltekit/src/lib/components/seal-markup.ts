/** El sello en HTML: lo usan `SealLoader.svelte` y la página de respaldo, que lo muestra sin esperar el código. */
function ring(text: string, from: number, to: number, side: 'arriba' | 'abajo', start: number): string {
	const chars = [...text];
	return chars
		.map((char, k) => `<i class="l ${side}" style="--a:${from + (to - from) * (k / (chars.length - 1))}deg"><span style="--i:${start + k}">${char}</span></i>`)
		.join('');
}

export const SEAL_ID = 'sello-inicial';
export const sealMarkup =
	'<span class="oculto-lector">Cargando la tienda de Expresiones Eternas…</span>' +
	'<div class="sello" aria-hidden="true">' +
	'<img class="ramo" src="/images/brand/ramo.webp" alt="" width="300" height="327" fetchpriority="high">' +
	`<div class="anillo"><i class="punto izq"></i><i class="punto der"></i>${ring('EXPRESIONES', -66, 66, 'arriba', 0)}${ring('ETERNAS', 52, -52, 'abajo', 11)}</div>` +
	'</div>';
