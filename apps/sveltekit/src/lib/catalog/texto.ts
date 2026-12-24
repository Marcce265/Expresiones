/**
 * Cómo se leen en la tienda los textos del catálogo. En la base muchos nombres están en MAYÚSCULAS:
 * aquí se pasan a escritura normal solo para mostrarlos. La cotización y WhatsApp usan el dato original.
 */
const propios: readonly (readonly [RegExp, string])[] = [
	[/eternal love/gi, 'Eternal Love'],
	[/everyday i love you/gi, 'Everyday I Love You'],
	[/doodle love/gi, 'Doodle Love'],
	[/\bdaisy\b/gi, 'Daisy'],
	[/\bvichy\b/gi, 'Vichy'],
	[/\bled\b/gi, 'LED'],
	[/\b3d\b/gi, '3D'],
	[/\bhuancayo\b/gi, 'Huancayo'],
	[/\bper[uú]\b/gi, 'Perú'],
	[/\bwhatsapp\b/gi, 'WhatsApp']
];

/** Casi sin minúsculas: el texto se escribió en mayúsculas. */
function gritado(text: string): boolean {
	const lower = (text.match(/\p{Ll}/gu) ?? []).length;
	const upper = (text.match(/\p{Lu}/gu) ?? []).length;
	return upper > 1 && lower <= upper * 0.12;
}

function acabado(text: string): string {
	let out = text
		.replace(/(\d)\s?(cm|mm|m|kg|g)\b/gi, (_, digit: string, unit: string) => `${digit} ${unit.toLowerCase()}`)
		// Códigos de letra y número («b2», «a-12») siguen en mayúscula.
		.replace(/(^|[\s(/·-])([a-z])(-?\d+)\b/g, (_, before: string, letter: string, rest: string) => `${before}${letter.toUpperCase()}${rest}`);
	for (const [pattern, name] of propios) out = out.replace(pattern, name);
	return out;
}

const inicial = (text: string): string => text.replace(/\p{L}/u, (letter) => letter.toUpperCase());

/** «CORONA 5CM PLATEADA» → «Corona 5 cm plateada». Un nombre ya bien escrito no se toca. */
export function nombre(raw: string): string {
	const text = raw.trim().replace(/\s+/g, ' ');
	if (!gritado(text)) return text;
	const lower = text.toLowerCase();
	// La mayúscula inicial solo si empieza con letra: «100 unidades» queda igual.
	return acabado(/^\p{L}/u.test(lower) ? inicial(lower) : lower);
}

/** Descripción: mayúscula al empezar cada oración y punto final. */
export function frase(raw: string): string {
	const text = raw.trim();
	if (text === '' || !gritado(text)) return text;
	const lower = text
		.toLowerCase()
		.replace(/[^\S\n]+/g, ' ')
		.replace(/\( /g, '(')
		.replace(/(^|[.!?]\s+|\n)(\p{Ll})/gu, (_, before: string, letter: string) => before + letter.toUpperCase());
	const done = acabado(lower);
	return /[.!?)]$/.test(done) ? done : `${done}.`;
}

/** Unidad en minúscula y en el número que toca: (2, «paquete») → «paquetes». */
export function unidades(unit: string, count: number): string {
	const word = unit.trim().toLowerCase() || 'unidad';
	if (count === 1 || /\s/.test(word) || word.endsWith('s')) return word;
	if (/[aeiouáéó]$/.test(word) || word === 'set') return `${word}s`;
	return word.endsWith('z') ? `${word.slice(0, -1)}ces` : `${word.replace(/ón$/, 'on')}es`;
}

/** «cada una» o «cada uno», según la unidad. */
export function cada(unit: string): string {
	return /(a|dad)$/.test(unit.trim().toLowerCase() || 'unidad') ? 'cada una' : 'cada uno';
}

const cardinales = [
	'Cero', 'Un', 'Dos', 'Tres', 'Cuatro', 'Cinco', 'Seis', 'Siete', 'Ocho', 'Nueve', 'Diez', 'Once', 'Doce', 'Trece',
	'Catorce', 'Quince', 'Dieciséis', 'Diecisiete', 'Dieciocho', 'Diecinueve', 'Veinte'
];
/** Número en letras para un título (hasta veinte). */
export function enLetras(count: number): string {
	return cardinales[count] ?? String(count);
}
