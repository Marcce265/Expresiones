import type { SnapshotSettings, StorefrontSettings } from './types';

/** Claves de texto editables (lib/models/storefront_settings.dart). */
export const StorefrontText = {
	brandName: 'brand.name',
	brandTagline: 'brand.tagline',
	homeEyebrow: 'home.eyebrow',
	homeTitle: 'home.title',
	homeSubtitle: 'home.subtitle',
	homeHeroImage: 'home.heroImage',
	homeSearchHint: 'home.searchHint',
	homeFeaturedTitle: 'home.featuredTitle',
	homeSidebarTitle: 'home.sidebarTitle',
	homeSidebarBody: 'home.sidebarBody',
	catalogSearchHint: 'catalog.searchHint',
	catalogEmptyTitle: 'catalog.emptyTitle',
	catalogEmptyBody: 'catalog.emptyBody',
	quoteEmptyTitle: 'quote.emptyTitle',
	quoteEmptyBody: 'quote.emptyBody',
	quoteNoticeTitle: 'quote.noticeTitle',
	quoteNoticeBody: 'quote.noticeBody',
	quotePriceNote: 'quote.priceNote',
	helpEyebrow: 'help.eyebrow',
	helpTitle: 'help.title',
	helpBody: 'help.body',
	helpPrivacyButton: 'help.privacyButton',
	coordinationContactTitle: 'coordination.contactTitle',
	coordinationContactBody: 'coordination.contactBody',
	coordinationDeliveryTitle: 'coordination.deliveryTitle',
	coordinationDeliveryBody: 'coordination.deliveryBody',
	coordinationPickupTitle: 'coordination.pickupTitle',
	coordinationPickupBody: 'coordination.pickupBody',
	coordinationShalomTitle: 'coordination.shalomTitle',
	coordinationShalomBody: 'coordination.shalomBody',
	coordinationDateTitle: 'coordination.dateTitle',
	coordinationDateBody: 'coordination.dateBody',
	coordinationDetailsTitle: 'coordination.detailsTitle',
	coordinationDetailsBody: 'coordination.detailsBody',
	coordinationDetailsHint: 'coordination.detailsHint',
	reviewContactTitle: 'review.contactTitle',
	reviewContactBody: 'review.contactBody',
	privacyTitle: 'privacy.title',
	privacySubtitle: 'privacy.subtitle',
	privacyUpdatedAt: 'privacy.updatedAt',
	privacyControlTitle: 'privacy.controlTitle',
	privacyControlBody: 'privacy.controlBody',
	privacyClearButton: 'privacy.clearButton',
} as const;

export const helpFaqTitle = (index: number): string => `help.faq${index}.title`;
export const helpFaqBody = (index: number): string => `help.faq${index}.body`;
export const privacySectionTitle = (index: number): string => `privacy.section${index}.title`;
export const privacySectionBody = (index: number): string => `privacy.section${index}.body`;

/** Valores por defecto de `StorefrontText.defaults` en Flutter. */
export const defaultTexts: Readonly<Record<string, string>> = {
	[StorefrontText.brandName]: 'Expresiones',
	[StorefrontText.brandTagline]: 'Materiales para crear y expresar más',
	[StorefrontText.homeEyebrow]: 'Catálogo de materiales para manualidades',
	[StorefrontText.homeTitle]: 'Encuentra lo que necesitas para crear y expresar más.',
	[StorefrontText.homeSubtitle]:
		'Limpiapipas premium, cintas finas, coronas y envolturas seleccionadas. Prepara tu lista y cotiza al instante sin registros engorrosos.',
	[StorefrontText.homeHeroImage]: 'assets/images/catalog_hero.webp',
	[StorefrontText.homeSearchHint]: 'Buscar por material, color o modelo',
	[StorefrontText.homeFeaturedTitle]: 'Más consultados',
	[StorefrontText.homeSidebarTitle]: 'Tu cuenta te acompaña',
	[StorefrontText.homeSidebarBody]:
		'Tus datos y compras quedan disponibles cuando vuelvas a ingresar.',
	[StorefrontText.catalogSearchHint]: 'Buscar por color o modelo',
	[StorefrontText.catalogEmptyTitle]: 'No encontramos productos',
	[StorefrontText.catalogEmptyBody]: 'Prueba otro término o elige un filtro diferente.',
	[StorefrontText.quoteEmptyTitle]: 'Tu carrito está vacío',
	[StorefrontText.quoteEmptyBody]:
		'Explora el catálogo y agrega los materiales que quieras consultar.',
	[StorefrontText.quoteNoticeTitle]: 'Los precios son orientativos',
	[StorefrontText.quoteNoticeBody]:
		'Revisa productos y cantidades antes de continuar con tus datos.',
	[StorefrontText.quotePriceNote]:
		'Los precios pueden variar según disponibilidad y personalización.',
	[StorefrontText.helpEyebrow]: 'Estamos para ayudarte',
	[StorefrontText.helpTitle]: 'Preguntas frecuentes',
	[StorefrontText.helpBody]: 'Jashy te acompaña para elegir, revisar y completar cada paso.',
	[StorefrontText.helpPrivacyButton]: 'Privacidad y mis datos',
	[StorefrontText.coordinationContactTitle]: 'Tus datos de contacto',
	[StorefrontText.coordinationContactBody]: 'Tu nombre y celular se completan automáticamente desde tu cuenta.',
	[StorefrontText.coordinationDeliveryTitle]: 'Forma de entrega',
	[StorefrontText.coordinationDeliveryBody]: 'Elige recojo en Huancayo o una agencia Shalom de destino.',
	[StorefrontText.coordinationPickupTitle]: 'Recojo en Huancayo',
	[StorefrontText.coordinationPickupBody]: 'Coordinamos lugar y horario',
	[StorefrontText.coordinationShalomTitle]: 'Envío por Shalom',
	[StorefrontText.coordinationShalomBody]: 'Elige una agencia en cualquier ciudad',
	[StorefrontText.coordinationDateTitle]: 'Fecha de envío',
	[StorefrontText.coordinationDateBody]: 'Consulta la primera fecha estimada y elige el día que prefieres.',
	[StorefrontText.coordinationDetailsTitle]: 'Detalles finales',
	[StorefrontText.coordinationDetailsBody]: 'Añade colores, referencias, dedicatorias o indicaciones especiales.',
	[StorefrontText.coordinationDetailsHint]: 'Escribe aquí cualquier detalle adicional…',
	[StorefrontText.reviewContactTitle]: 'Datos de coordinación',
	[StorefrontText.reviewContactBody]: 'Contacto, entrega y fecha elegida',
	[helpFaqTitle(1)]: '¿Cómo funciona la cotización?',
	[helpFaqBody(1)]: 'Elige productos y cantidades. La app calcula el subtotal y te guía hasta el pago simulado.',
	[helpFaqTitle(2)]: 'Stock y precio final',
	[helpFaqBody(2)]: 'Expresiones confirma disponibilidad y precio antes de cualquier pago. Agregar productos no reserva stock.',
	[helpFaqTitle(3)]: 'Recojo en Huancayo',
	[helpFaqBody(3)]: 'La dirección aparece en el mapa interno y eliges una fecha y horario disponibles.',
	[helpFaqTitle(4)]: 'Envíos nacionales',
	[helpFaqBody(4)]: 'Los envíos se coordinan mediante Shalom. La tarifa se confirma según destino, tamaño y peso.',
	[helpFaqTitle(5)]: 'Fechas de entrega',
	[helpFaqBody(5)]: 'Elige una fecha habilitada para recojo o para envío por Shalom.',
	[StorefrontText.privacyTitle]: 'Privacidad',
	[StorefrontText.privacySubtitle]: 'Política de privacidad de Expresiones',
	[StorefrontText.privacyUpdatedAt]: 'Última actualización: 3 de noviembre de 2026',
	[privacySectionTitle(1)]: 'Datos guardados en tu dispositivo',
	[privacySectionBody(1)]:
		'El carrito, el nombre, el teléfono, el DNI cuando eliges Shalom, la forma de entrega, la agencia elegida, la fecha, el horario de recojo y la nota se guardan localmente para que puedas continuar después. Expresiones no recibe esos datos mientras permanecen guardados localmente.',
	[privacySectionTitle(3)]: 'Catálogo y días de entrega',
	[privacySectionBody(3)]:
		'Supabase almacena el catálogo, las cuentas y el historial de compras simuladas para que puedas consultarlas desde otro dispositivo.',
	[privacySectionTitle(4)]: 'Medición anónima',
	[privacySectionBody(4)]:
		'Se registran conteos agregados de productos vistos, agregados y completados para ordenar recomendaciones. Esos conteos no incluyen el nombre ni el teléfono.',
	[privacySectionTitle(5)]: 'Archivos exportados',
	[privacySectionBody(5)]:
		'Los archivos PDF y Excel se generan en el dispositivo. Quedan bajo tu control en la carpeta de descargas y no se suben a un servidor de Expresiones.',
	[privacySectionTitle(6)]: 'Directorio de Shalom',
	[privacySectionBody(6)]:
		'La lista de agencias es una copia local del directorio público de Shalom. Seleccionar una agencia no realiza una reserva ni comparte automáticamente tus datos con Shalom.',
	[privacySectionTitle(7)]: 'Conservación y contacto',
	[privacySectionBody(7)]:
		'Los datos locales pueden borrarse desde esta pantalla. El historial asociado a una cuenta permanece protegido en Supabase hasta que Expresiones atienda una solicitud de eliminación.',
	[StorefrontText.privacyControlTitle]: 'Control de tus datos',
	[StorefrontText.privacyControlBody]:
		'Puedes borrar ahora la información almacenada por Expresiones en este dispositivo.',
	[StorefrontText.privacyClearButton]: 'Borrar mis datos locales',
};

export const defaultWhatsappNumber = '51956744914';

export const defaultPickupLocation = {
	name: 'Expresiones Eternas',
	address: 'Pje. Porvenir 149, Huancayo 12001',
	latitude: -12.0729918,
	longitude: -75.2000781,
} as const;

function asRecord(value: unknown): Record<string, unknown> | null {
	return typeof value === 'object' && value !== null && !Array.isArray(value)
		? (value as Record<string, unknown>)
		: null;
}

function asCoordinate(value: unknown, fallback: number): number {
	if (typeof value === 'number' && Number.isFinite(value)) return value;
	const parsed = Number.parseFloat(String(value ?? '').trim());
	return Number.isFinite(parsed) ? parsed : fallback;
}

/** Equivale a `StorefrontSettings.fromMap`. */
export function parseSettings(raw: SnapshotSettings | null | undefined): StorefrontSettings {
	const texts: Record<string, string> = {};
	const rawTexts = asRecord(raw?.texts);
	if (rawTexts) {
		for (const [key, value] of Object.entries(rawTexts)) {
			const text = String(value ?? '').trim();
			if (text !== '') texts[key] = text;
		}
	}
	const number = String(raw?.whatsappNumber ?? '').trim();
	const pickup = asRecord(raw?.pickupLocation);
	const name = String(pickup?.name ?? '').trim();
	const address = String(pickup?.address ?? '').trim();
	const fields: Record<string, unknown>[] = [];
	const ids = new Set<string>();
	for (const item of Array.isArray(raw?.checkoutFields) ? raw.checkoutFields : []) {
		const field = asRecord(item);
		const id = String(field?.id ?? '').trim();
		const label = String(field?.label ?? '').trim();
		if (field && id !== '' && label !== '' && !ids.has(id)) {
			ids.add(id);
			fields.push(field);
		}
	}
	return {
		whatsappNumber: number === '' ? defaultWhatsappNumber : number,
		pickupLocation: {
			name: name === '' ? defaultPickupLocation.name : name,
			address: address === '' ? defaultPickupLocation.address : address,
			latitude: asCoordinate(pickup?.latitude, defaultPickupLocation.latitude),
			longitude: asCoordinate(pickup?.longitude, defaultPickupLocation.longitude),
		},
		checkoutFields: fields,
		texts,
	};
}

/** Valores por defecto de la tienda mientras llega el catálogo. */
export const emptySettings: StorefrontSettings = parseSettings(null);

/** Texto configurado o, si falta o está vacío, el valor por defecto (como `settings.text`). */
export function settingsText(settings: StorefrontSettings, key: string): string {
	const configured = settings.texts[key]?.trim() ?? '';
	return configured !== '' ? configured : (defaultTexts[key] ?? key);
}

export function normalizedWhatsappNumber(settings: StorefrontSettings): string {
	const digits = settings.whatsappNumber.replace(/\D/g, '');
	return digits === '' ? defaultWhatsappNumber : digits;
}
