/**
 * Unidad de venta de un producto (`families.sale_unit`): opciones del editor, normalización de lo guardado
 * (la base mezcla «PAQUETE», «rollo», «Paquete»…) y singular/plural en español para las filas de precio.
 */
export interface SaleUnitOption {
	/** Valor que se guarda (mayúsculas, como la mayoría de la base). */
	value: string;
	/** Texto del selector. */
	label: string;
	one: string;
	many: string;
}

export const saleUnitOptions: readonly SaleUnitOption[] = [
	{ value: 'UNIDAD', label: 'Unidad', one: 'unidad', many: 'unidades' },
	{ value: 'PAQUETE', label: 'Paquete', one: 'paquete', many: 'paquetes' },
	{ value: 'KILO', label: 'Kilo', one: 'kilo', many: 'kilos' },
	{ value: 'ROLLO', label: 'Rollo', one: 'rollo', many: 'rollos' },
	{ value: 'DOCENA', label: 'Docena', one: 'docena', many: 'docenas' },
	{ value: 'METRO', label: 'Metro', one: 'metro', many: 'metros' },
	{ value: 'SET', label: 'Set', one: 'set', many: 'sets' },
	{ value: 'PLANCHA', label: 'Plancha', one: 'plancha', many: 'planchas' }
];

/** Valor del selector para «Otra…». */
export const OTHER_UNIT = '__otra__';
export const CUSTOM_UNIT_MAX = 20;

const clean = (text: string | null | undefined) => (text ?? '').trim().replace(/\s+/g, ' ');

/** Opción conocida para un texto guardado (sin importar mayúsculas ni si viene en plural). */
export function knownSaleUnit(stored: string | null | undefined): SaleUnitOption | null {
	const text = clean(stored).toLowerCase();
	if (text === '') return null;
	return saleUnitOptions.find((option) => option.one === text || option.many === text) ?? null;
}

/** Qué opción preselecciona el editor: una conocida o «Otra…» con su texto. Vacío = Unidad (como la tienda). */
export function saleUnitChoice(stored: string | null | undefined): { choice: string; custom: string } {
	if (clean(stored) === '') return { choice: 'UNIDAD', custom: '' };
	const known = knownSaleUnit(stored);
	return known ? { choice: known.value, custom: '' } : { choice: OTHER_UNIT, custom: clean(stored) };
}

/** Plural simple para una unidad escrita a mano: vocal → s; l, n, r, d, z, j → es; otras consonantes → s. */
export function pluralize(word: string): string {
	const text = clean(word);
	if (text === '') return '';
	const last = text.slice(-1).toLowerCase();
	if (/[aeiouáéó]/.test(last)) return `${text}s`;
	if (last === 's' || last === 'x') return text;
	if (last === 'z') return `${text.slice(0, -1)}ces`;
	if (/[lnrdj]/.test(last)) return `${text}es`;
	return `${text}s`;
}

/** Medidas de la ficha viva cuyo plural no sigue la regla simple. */
const irregular: Record<string, string> = {
	cajón: 'cajones',
	'medio cajón': 'medios cajones',
	'media docena': 'medias docenas'
};

/** Singular y plural en minúsculas de lo que se guardó (o de lo escrito en «Otra…»). */
export function unitWords(stored: string | null | undefined): { one: string; many: string } {
	const known = knownSaleUnit(stored);
	if (known) return { one: known.one, many: known.many };
	const text = clean(stored).toLowerCase();
	if (text === '') return { one: 'unidad', many: 'unidades' };
	return { one: text, many: irregular[text] ?? pluralize(text) };
}

/** Error de la unidad escrita a mano, o `null` si sirve: 1 a 20 caracteres y sin < > { }. */
export function customUnitError(text: string): string | null {
	const value = clean(text);
	if (value === '') return 'Escribe la unidad de venta.';
	if (value.length > CUSTOM_UNIT_MAX) return `Usa ${CUSTOM_UNIT_MAX} letras como máximo.`;
	if (/[<>{}]/.test(value)) return 'No uses los signos < > { }.';
	return null;
}

/**
 * Valor que se envía a la base. Si lo elegido es lo mismo que ya estaba guardado (sin importar mayúsculas),
 * se envía lo guardado tal cual para no reescribirlo; si no, va en mayúsculas.
 */
export function saleUnitPayload(chosen: string, stored: string | null | undefined): string {
	const next = clean(chosen).toUpperCase() || 'UNIDAD';
	const before = clean(stored);
	if (before !== '' && before.toUpperCase() === next) return before;
	return next;
}
