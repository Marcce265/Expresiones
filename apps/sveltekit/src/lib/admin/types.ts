import type {
	SnapshotFamily,
	SnapshotPresentation,
	SnapshotTier,
	SnapshotVariant
} from '#lib/catalog/types.ts';

/** Fila de `families` tal como la lee el administrador (incluye la versión para el control de revisión). */
export interface RawFamily extends SnapshotFamily {
	updated_at?: string | null;
}

export type RawVariant = SnapshotVariant;

/** Fila de `family_presentations`; el snapshot público solo trae las activas. */
export interface RawPresentation extends SnapshotPresentation {
	active?: boolean;
	sort_order?: number;
}

/** Fila de `categories`: las secciones de la tienda que la dueña crea y ordena. `slug` es interno y nunca se muestra. */
export interface RawCategory {
	id: string;
	slug: string;
	name: string;
	kind?: string;
	description?: string;
	active: boolean;
	sort_order: number;
	cover_path?: string | null;
	updated_at?: string | null;
}

/** Lo que el panel lee de la base: todas las familias (también las ocultas) con sus escalas. */
export interface AdminRaw {
	/** Categorías reales, en cualquier orden (se ordenan con `sortedCategories`). */
	categories: RawCategory[];
	families: RawFamily[];
	variants: RawVariant[];
	familyPriceTiers: SnapshotTier[];
	variantPriceTiers: SnapshotTier[];
	presentations: RawPresentation[];
}

export type StockKey =
	| 'in_stock'
	| 'low_stock'
	| 'out_of_stock'
	| 'made_to_order'
	| 'check_availability';

/** Disponibilidades que el editor ofrece (`_adminStockStatuses`). */
export const adminStockStatuses: readonly { key: StockKey; label: string }[] = [
	{ key: 'in_stock', label: 'Disponible' },
	{ key: 'low_stock', label: 'Pocas unidades' },
	{ key: 'out_of_stock', label: 'Agotado' }
];

/** Etiquetas de todos los estados; «Consultar» y «Por encargo» solo se muestran si ya son el valor actual. */
export const stockLabels: Record<StockKey, string> = {
	in_stock: 'Disponible',
	low_stock: 'Pocas unidades',
	out_of_stock: 'Agotado',
	made_to_order: 'Por encargo',
	check_availability: 'Consultar'
};

/** Slug de una categoría: las de siempre y cualquiera que cree la dueña. */
export type ModuleKey = string;

/** Nombres de respaldo de las categorías de siempre (por si la tabla no las trae). */
export const moduleLabels: Record<string, string> = {
	materials: 'Materiales',
	korean_paper: 'Papel Coreano',
	crowns: 'Coronas',
	bouquets: 'Ramos',
	personalized_gifts: 'Regalos personalizados'
};

/** Categorías de respaldo si la lista real aún no llegó. */
export const editableModules: readonly ModuleKey[] = ['materials', 'korean_paper', 'crowns'];

/** Imagen en edición: la foto guardada y la miniatura que se previsualiza. */
export interface ImageDraft {
	/** Ruta de la foto en el bucket (o URL externa); es lo que se guarda en `cover_path`/`image_path`. */
	persisted: string;
	/** Ruta que se muestra como vista previa (miniatura si existe). */
	preview: string;
	/** Valor inicial para saber si el administrador la cambió. */
	initial: string;
	/** Derivadas de una foto recién subida. */
	replacement: { detailPath: string; thumbPath: string } | null;
}

export interface TierDraft {
	key: string;
	quantity: string;
	unitPrice: string;
	label: string | null;
	initialQuantity: number;
}

export interface PresentationDraft {
	key: string;
	/** Clave estable de la presentación (`pack-100`). */
	slug: string;
	label: string;
	contentQuantity: string;
	contentUnit: string;
	price: string;
	isActive: boolean;
	/** Unidad con la que se vende este precio: '' = paquete; si no, el valor de la unidad (`KILO`) o el texto de «Otra…». */
	saleUnit: string;
	/** El selector está en «Otra…» (se escribe la unidad a mano). */
	saleUnitOther: boolean;
	/** Unidad guardada en la base (`null` = paquete o fila nueva): sirve para no reescribir lo que no se tocó. */
	storedSaleUnit: string | null;
	/** «Trae N» se conserva aunque la medida no sea paquete (medio cajón de 50): lo pone la ficha viva. */
	keepsContent?: boolean;
}

export interface VariantDraft {
	key: string;
	/** Slug de la variante (`variants.slug`). */
	slug: string;
	name: string;
	sku: string;
	status: StockKey;
	/** Cantidad disponible, opcional: '' = sin límite. */
	stock: string;
	active: boolean;
	/** Unidad propia de la variante: texto de la unidad, o '' = igual que el producto. */
	unit: string;
	/** El selector está en «Otra…» (se escribe la unidad a mano). */
	unitOther: boolean;
	image: ImageDraft;
	raw: {
		variant: RawVariant;
		tiers: SnapshotTier[];
	} | null;
}

export interface ProductDraft {
	isNew: boolean;
	slug: string;
	name: string;
	category: ModuleKey;
	sku: string;
	description: string;
	/** Colores disponibles (texto libre); se guarda en `attributes.color`. */
	color: string;
	/** Emoji y tono pastel que se ven si no hay foto (`attributes.emoji` y `attributes.tone`). */
	emoji: string;
	tone: number | null;
	unitLabel: string;
	/** Lo que trae cada paquete, rollo… (`attributes.contenido`); falta en borradores guardados antes de existir. */
	content?: string;
	basePrice: string;
	isActive: boolean;
	isFeatured: boolean;
	priceIsEstimate: boolean;
	stockStatus: StockKey;
	/** Cantidad disponible, opcional: '' = sin límite. La comparten las variantes sin cantidad propia. */
	stock: string;
	image: ImageDraft;
	tiers: TierDraft[];
	/** `null` si la familia no se vende por paquetes. */
	presentations: PresentationDraft[] | null;
	/** `true` si el producto ya tenía presentaciones al abrirse; `false` si las trae una conversión de «un precio con descuento». */
	hadPresentations?: boolean;
	variants: VariantDraft[];
	raw: { family: RawFamily; tiers: SnapshotTier[]; variantSlugs?: string[] } | null;
}

export interface FieldErrors {
	[field: string]: string;
}

export interface DraftValidation {
	fields: FieldErrors;
	/** Mensaje de precios/códigos que va en el recuadro de error del editor. */
	banner: string | null;
}

/**
 * Pantallas del panel. A la vista: Catálogo, Categorías, Entregas (`cart`), Portada, Actividad y Reclamos (`complaints`).
 * Técnicas (solo por enlace directo, para el desarrollador): Contenido (`settings`),
 * Auditoría (`audit`) y Formulario de entrega (`cart-advanced`).
 */
export type SectionKey = 'catalog' | 'cart' | 'cover' | 'analytics' | 'settings' | 'audit' | 'cart-advanced' | 'complaints' | 'quotes' | 'categories';
