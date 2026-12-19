/**
 * Datos de prueba iguales a `defaults()` del HTML aprobado (Catalogo-Expresiones-Eternas.html),
 * con la forma de las tablas reales. Solo se usan con Supabase simulado: nunca llegan a una base.
 */
const modules = ['materials', 'korean_paper', 'crowns'] as const;
const groups: Record<string, string | undefined> = { korean_paper: 'Papel Coreano', crowns: 'Coronas' };

type Row = [id: number, name: string, price: number | null, cat: 0 | 1 | 2, code: string, emoji: string, tone: number, status: 0 | 1 | 2 | 3];
const items: Row[] = [
	[1, 'Limpiapipas premium 8 mm', 5, 0, 'XS', '🧶', 0, 0],
	[2, 'Cinta satinada 100 m', 29, 0, 'CS', '🎀', 1, 0],
	[3, 'Alambre floral', null, 0, 'AF', '🌿', 2, 1],
	[4, 'Perlas decorativas', null, 0, 'PD', '📿', 3, 1],
	[5, 'Cinta organza', 12, 0, 'CO', '🪡', 6, 2],
	[6, 'Luz de hada 2 m', 6.5, 0, 'LH', '💡', 4, 3],
	[7, 'Flores decorativas', null, 0, 'FD', '🌸', 5, 1],
	[8, 'Papel coreano mate', null, 1, 'PM', '💌', 0, 1],
	[9, 'Papel coreano metalizado', null, 1, 'PT', '🎁', 4, 1],
	[10, 'Papel coreano translúcido', null, 1, 'PC', '📜', 5, 1],
	[11, 'Coronitas decorativas', 4, 2, 'CD', '👑', 4, 1],
	[12, 'Corona perlada plateada', 8, 2, 'CP', '💎', 5, 1],
	[13, 'Corona dorada perlada 5 cm', null, 2, 'DP', '👑', 0, 2]
];
const colors = ['Multicolor', 'Multicolor', 'Verde', 'Dorado, crema y plata', 'Rosa, azul, negro y morado', 'Multicolor', 'Rosa', 'Rosa', 'Dorado', 'Azul', 'Dorado', 'Plateado', 'Dorado'];

/** Identificador estable (no coincide con portadas editoriales locales). */
export const demoSlug = (id: number) => `demo-${id}`;
const uuid = (id: number) => `00000000-0000-4000-8000-${String(id).padStart(12, '0')}`;

export const demoFamilies = items.map(([id, name, price, cat, code, emoji, tone, status], index) => ({
	id: uuid(id),
	slug: demoSlug(id),
	name,
	category_id: 'materials',
	kind: 'materials',
	description: '',
	sku: code,
	sale_unit: 'UNIDAD',
	base_price: price ?? 0,
	starting_at: false,
	price_is_reference: price === null,
	stock_count: null,
	stock_status: status === 2 ? 'out_of_stock' : 'in_stock',
	prep_days: 0,
	production_points: 0,
	tags: [],
	attributes: { module: modules[cat], ...(groups[modules[cat]] ? { catalogGroup: groups[modules[cat]] } : {}), color: colors[index], emoji, tone },
	cover_path: null,
	cover_thumb_path: null,
	cover_detail_path: null,
	active: status !== 3,
	featured: status === 0,
	sort_order: (index + 1) * 10,
	updated_at: '2026-12-16T10:00:00.000000+00:00'
}));

export const demoVariants = ['Rojo', 'Rosa', 'Verde pasto', 'Azul', 'Amarillo', 'Lila'].map((name, index) => ({
	id: uuid(100 + index),
	family_id: uuid(1),
	slug: `demo-1-v${index + 1}`,
	name,
	sku: `XS-${index + 1}`,
	color_hex: null,
	attributes: { emoji: ['🔴', '🩷', '🟢', '🔵', '🟡', '🟣'][index] },
	base_price: null,
	price_is_reference: false,
	stock_count: null,
	stock_status: 'in_stock',
	prep_days: null,
	production_points: null,
	image_path: null,
	thumb_path: null,
	detail_path: null,
	active: true,
	sort_order: index
}));

export const demoTiers = [
	{ family_id: uuid(1), min_qty: 12, unit_price: 4.5, label: 'Docena' },
	{ family_id: uuid(1), min_qty: 100, unit_price: 4.3, label: 'Ciento' },
	{ family_id: uuid(1), min_qty: 200, unit_price: 4, label: '200 unidades' }
];

/** `delivery` del HTML: recojo lunes a sábado 09:00–18:00, Shalom martes/jueves/sábado hasta las 17:00. */
export const demoAvailability = {
	timezone: 'America/Lima',
	horizonDays: 120,
	weeklyCapacityPoints: { '1': 24, '2': 24, '3': 24, '4': 24, '5': 24, '6': 12, '7': 0 },
	reservedPointsByDate: {},
	overridesByDate: { '2026-12-18': { isClosed: true } },
	deliveryWeekdays: { pickup: [1, 2, 3, 4, 5, 6], shalom: [2, 4, 6] },
	pickupTimeSlots: ['09:00 - 10:00', '10:00 - 11:00', '11:00 - 12:00', '12:00 - 13:00', '13:00 - 14:00', '14:00 - 15:00', '15:00 - 16:00', '16:00 - 17:00', '17:00 - 18:00'],
	shalomCutoff: '17:00'
};

/** Portada del HTML (sin imagen guardada: se ve el ramo sobre el degradado). */
export const demoSettings = {
	texts: { 'home.title': 'Todo para tus ramos', 'home.subtitle': 'Materiales y papel coreano en Huancayo', 'admin.homeDescription': 'Portada de la tienda' }
};

/** Actividad del HTML: vistas 124/98/76, cotizaciones 1-2-2-4-2-3-4 y tres búsquedas sin resultados. */
export function demoCounts(now = new Date()): unknown[] {
	const lima = now.getTime() - 5 * 3600_000;
	const day = (back: number) => new Date(lima - back * 86_400_000).toISOString().slice(0, 10);
	const today = day(0);
	const rows: unknown[] = [
		{ day: today, event: 'product_view', item_key: demoSlug(1), count: 124 },
		{ day: today, event: 'product_view', item_key: demoSlug(8), count: 98 },
		{ day: today, event: 'product_view', item_key: demoSlug(2), count: 76 },
		{ day: today, event: 'zero_result_search', item_key: 'Papel celofán', count: 6 },
		{ day: today, event: 'zero_result_search', item_key: 'Girasoles', count: 4 },
		{ day: today, event: 'zero_result_search', item_key: 'Cinta de terciopelo', count: 3 }
	];
	[1, 2, 2, 4, 2, 3, 4].forEach((count, index) => rows.push({ day: day(6 - index), event: 'quote_sent', item_key: '', count }));
	return rows;
}
