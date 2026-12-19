import { defaultTexts, defaultPickupLocation, defaultWhatsappNumber, settingsText } from '#lib/catalog/settings.ts';
import { isReservedLabel, parseCheckoutField, type CheckoutField } from '#lib/checkout/fields.ts';
import type { StorefrontSettings } from '#lib/catalog/types.ts';
import { parseSettings } from '#lib/catalog/settings.ts';

/** Textos que el original (`StorefrontText.defaults`) trae y la tienda no define por defecto. */
const extraDefaults: Readonly<Record<string, string>> = {
	'admin.homeDescription': 'Administra el catálogo, las entregas, el formulario y el contenido de la tienda desde un solo lugar.',
	'review.title': 'Revisa antes de finalizar',
	'review.body': 'Comprueba los productos, tus datos y la entrega antes del pago simulado.',
	'review.messageTitle': 'Resumen de la cotización',
	'review.messageBody': 'Este es el detalle que quedará guardado en tu cuenta',
	'help.bannerTitle': 'Acceso protegido',
	'help.bannerBody': 'Tu cuenta permite completar tus datos y consultar tu historial.',
	'help.contactButton': 'Hablar con Expresiones',
	'privacy.section2.title': 'Cuenta de cliente',
	'privacy.section2.body':
		'Al registrarte se guardan tu nombre y celular. La contraseña es administrada de forma segura por Supabase Auth y Expresiones no puede verla.'
};

/** Valor por defecto de un texto editable (`StorefrontText.defaults`). */
export function defaultText(key: string): string {
	return defaultTexts[key] ?? extraDefaults[key] ?? key;
}

/** Texto vigente: el configurado o, si falta o está vacío, el de fábrica (`StorefrontSettings.text`). */
export function effectiveText(texts: Readonly<Record<string, string>>, key: string): string {
	const configured = texts[key]?.trim() ?? '';
	return configured !== '' ? configured : defaultText(key);
}

export interface TextFieldSpec {
	key: string;
	label: string;
	multiline?: boolean;
	/** Largo máximo (al menos el doble del texto más largo de su tipo en los datos reales). */
	maxlength: number;
	/** `true`: la tienda nueva todavía no muestra este texto en ninguna parte. */
	notShown: boolean;
}

/** Límites de largo: marca 40, descripción de marca y textos de una línea 120, párrafos 500, legales 1200. */
export const limits = { brandName: 40, tagline: 120, line: 120, paragraph: 500, legal: 1200 } as const;

/** Textos que hoy no se muestran en ninguna página de la tienda nueva (búsqueda en `src/routes/(store)` y `src/lib`). */
export const notShownKeys: ReadonlySet<string> = new Set([
	'brand.name',
	'brand.tagline',
	'home.eyebrow',
	'home.sidebarTitle',
	'home.sidebarBody',
	'quote.noticeTitle',
	'quote.noticeBody',
	'quote.priceNote',
	'coordination.contactBody',
	'coordination.dateTitle',
	'review.title',
	'review.body',
	'review.messageTitle',
	'review.messageBody',
	'help.bannerTitle',
	'help.bannerBody',
	'help.contactButton'
]);

/** Textos de una línea que en la tienda superan unos 40 caracteres: se editan en varias líneas. */
const longSingleLine: ReadonlySet<string> = new Set(['home.eyebrow', 'home.title', 'coordination.detailsHint', 'review.messageBody', 'privacy.updatedAt']);

export const notShownLabel = 'Aún no se muestra en la tienda';

export interface ContentSectionSpec {
	title: string;
	description: string;
	icon: 'home_outlined' | 'grid_view_outlined' | 'shopping_bag_outlined' | 'local_shipping_outlined' | 'fact_check_outlined' | 'help_outline_rounded' | 'privacy_tip_outlined';
	initiallyExpanded?: boolean;
	/** Páginas de la tienda donde aparecen estos textos. */
	appearsIn: string;
	fields: TextFieldSpec[];
}

const f = (key: string, label: string, multiline = false): TextFieldSpec => {
	const legal = /^privacy\.section\d\.body$/.test(key) || key === 'privacy.controlBody';
	const long = multiline || longSingleLine.has(key);
	return { key, label, multiline: long, maxlength: legal ? limits.legal : long ? limits.paragraph : limits.line, notShown: notShownKeys.has(key) };
};

/** `_sections` de `admin_site_settings_screen.dart` (sin pagos, que la web no tiene). */
export const contentSections: readonly ContentSectionSpec[] = [
	{
		title: 'Portada',
		appearsIn: 'Inicio (parte superior, buscador y destacados)',
		description: 'Presentación, buscador y bloque lateral del inicio.',
		icon: 'home_outlined',
		initiallyExpanded: true,
		fields: [
			f('home.eyebrow', 'Texto superior'),
			f('home.title', 'Título principal'),
			f('home.subtitle', 'Descripción principal', true),
			f('home.searchHint', 'Texto del buscador'),
			f('home.featuredTitle', 'Título de destacados'),
			f('home.sidebarTitle', 'Título lateral'),
			f('home.sidebarBody', 'Descripción lateral', true)
		]
	},
	{
		title: 'Catálogo',
		appearsIn: 'Catálogo (buscador y búsqueda sin resultados)',
		description: 'Buscador y mensaje cuando no hay coincidencias.',
		icon: 'grid_view_outlined',
		fields: [f('catalog.searchHint', 'Texto del buscador'), f('catalog.emptyTitle', 'Título sin resultados'), f('catalog.emptyBody', 'Descripción sin resultados', true)]
	},
	{
		title: 'Cotización',
		appearsIn: 'Carrito (cuando está vacío)',
		description: 'Mensajes del carrito y aviso antes de coordinar.',
		icon: 'shopping_bag_outlined',
		fields: [
			f('quote.emptyTitle', 'Título vacío'),
			f('quote.emptyBody', 'Descripción vacía', true),
			f('quote.noticeTitle', 'Título del aviso'),
			f('quote.noticeBody', 'Descripción del aviso', true),
			f('quote.priceNote', 'Nota sobre precios', true)
		]
	},
	{
		title: 'Coordinación y entrega',
		appearsIn: 'Coordinar (contacto, entrega, recojo, Shalom y detalles)',
		description: 'Datos solicitados, recojo, Shalom, fecha y notas.',
		icon: 'local_shipping_outlined',
		fields: [
			f('coordination.contactTitle', 'Título de contacto'),
			f('coordination.contactBody', 'Descripción de contacto', true),
			f('coordination.deliveryTitle', 'Título de entrega'),
			f('coordination.deliveryBody', 'Descripción de entrega', true),
			f('coordination.pickupTitle', 'Título de recojo'),
			f('coordination.pickupBody', 'Descripción de recojo'),
			f('coordination.shalomTitle', 'Título de Shalom'),
			f('coordination.shalomBody', 'Descripción de Shalom'),
			f('coordination.dateTitle', 'Título de fecha'),
			f('coordination.dateBody', 'Descripción de fecha', true),
			f('coordination.detailsTitle', 'Título de detalles'),
			f('coordination.detailsBody', 'Descripción de detalles', true),
			f('coordination.detailsHint', 'Ayuda del campo de detalles')
		]
	},
	{
		title: 'Revisión y envío',
		appearsIn: 'Revisar (bloque de coordinación)',
		description: 'Encabezado final, resumen y mensaje de WhatsApp.',
		icon: 'fact_check_outlined',
		fields: [
			f('review.title', 'Título principal'),
			f('review.body', 'Descripción principal', true),
			f('review.contactTitle', 'Título de coordinación'),
			f('review.contactBody', 'Descripción de coordinación'),
			f('review.messageTitle', 'Título del mensaje'),
			f('review.messageBody', 'Descripción del mensaje')
		]
	},
	{
		title: 'Ayuda y preguntas frecuentes',
		appearsIn: 'Ayuda (presentación, botón de privacidad y cinco preguntas frecuentes)',
		description: 'Presentación, aviso, botones y cinco respuestas.',
		icon: 'help_outline_rounded',
		fields: [
			f('help.eyebrow', 'Texto superior'),
			f('help.title', 'Título'),
			f('help.body', 'Descripción', true),
			f('help.bannerTitle', 'Título del aviso'),
			f('help.bannerBody', 'Descripción del aviso', true),
			f('help.privacyButton', 'Botón de privacidad'),
			f('help.contactButton', 'Botón de contacto'),
			...[1, 2, 3, 4, 5].flatMap((n) => [f(`help.faq${n}.title`, `Pregunta ${n}`), f(`help.faq${n}.body`, `Respuesta ${n}`, true)])
		]
	},
	{
		title: 'Privacidad',
		appearsIn: 'Legales (política de privacidad)',
		description: 'Encabezado, siete secciones legales y control de datos.',
		icon: 'privacy_tip_outlined',
		fields: [
			f('privacy.title', 'Título'),
			f('privacy.subtitle', 'Subtítulo'),
			f('privacy.updatedAt', 'Fecha de actualización'),
			...[1, 2, 3, 4, 5, 6, 7].flatMap((n) => [f(`privacy.section${n}.title`, `Sección ${n} · título`), f(`privacy.section${n}.body`, `Sección ${n} · contenido`, true)]),
			f('privacy.controlTitle', 'Control de datos · título'),
			f('privacy.controlBody', 'Control de datos · descripción', true),
			f('privacy.clearButton', 'Botón para borrar datos')
		]
	}
];

/** Todas las claves editables (más las de marca y portada). */
export const editableKeys: readonly string[] = [
	'brand.name',
	'brand.tagline',
	'admin.homeDescription',
	'home.heroImage',
	...contentSections.flatMap((section) => section.fields.map((field) => field.key))
];

export interface TextsForm {
	whatsapp: string;
	values: Record<string, string>;
}

/** Valores iniciales del formulario: lo vigente (configurado o por defecto) de cada texto. */
export function textsFormFrom(data: Record<string, unknown>): TextsForm {
	const settings = parseSettings(data);
	const values: Record<string, string> = {};
	for (const key of editableKeys) values[key] = effectiveText(settings.texts, key);
	return { whatsapp: settings.whatsappNumber, values };
}

/** Número peruano sin espacios, `+` ni guiones: 9 dígitos que empiezan por 9 → anteponer 51; `0051…` → `51…`. */
export function normalizeWhatsapp(value: string): string {
	let digits = value.replace(/\D/g, '');
	if (digits.startsWith('00')) digits = digits.slice(2);
	if (/^9\d{8}$/.test(digits)) digits = `51${digits}`;
	return digits;
}

export const whatsappError = 'Escribe tu celular de 9 dígitos, por ejemplo 956 744 914.';

/** `_validWhatsapp`, ahora con el formato peruano `51` + celular de 9 dígitos. */
export function validateWhatsapp(value: string): string | null {
	return /^519\d{8}$/.test(normalizeWhatsapp(value)) ? null : whatsappError;
}

/** Enlace de prueba `https://wa.me/<número>`, o `null` si el número no es válido. */
export function whatsappLink(value: string): string | null {
	const number = normalizeWhatsapp(value);
	return /^519\d{8}$/.test(number) ? `https://wa.me/${number}` : null;
}

export const requiredMessage = 'Este campo es obligatorio.';

export interface TextsErrors {
	brandName?: string;
	whatsapp?: string;
}

export function validateTextsForm(form: TextsForm): TextsErrors {
	return {
		...((form.values['brand.name'] ?? '').trim() === '' ? { brandName: requiredMessage } : {}),
		...(validateWhatsapp(form.whatsapp) === null ? {} : { whatsapp: validateWhatsapp(form.whatsapp) as string })
	};
}

/** Campos con error en el orden en que aparecen en pantalla. */
export function errorOrder(errors: TextsErrors): (keyof TextsErrors)[] {
	return (['brandName', 'whatsapp'] as const).filter((key) => errors[key] !== undefined);
}

/** Campos del formulario en el orden de la pantalla (marca, WhatsApp, descripción y luego cada sección). */
export const formFieldKeys: readonly string[] = ['brand.name', 'whatsapp', 'brand.tagline', ...contentSections.flatMap((section) => section.fields.map((field) => field.key))];

/** `data-testid` del control de cada campo. */
export function fieldTestId(key: string): string {
	return key === 'brand.name' ? 'content-brand' : key === 'whatsapp' ? 'content-whatsapp' : key === 'brand.tagline' ? 'content-tagline' : `text-${key}`;
}

/** Título de la sección que contiene el campo, o `null` si es de «Marca y contacto». */
export function sectionOfKey(key: string): string | null {
	return contentSections.find((section) => section.fields.some((field) => field.key === key))?.title ?? null;
}

/** Claves cambiadas respecto de la línea base; ignora solo espacios al inicio y al final. */
export function changedFields(original: TextsForm, form: TextsForm): string[] {
	return formFieldKeys.filter((key) =>
		key === 'whatsapp'
			? normalizeWhatsapp(form.whatsapp) !== normalizeWhatsapp(original.whatsapp)
			: (form.values[key] ?? '').trim() !== (original.values[key] ?? '').trim()
	);
}

/** Nueva línea base tras releer: lo que la persona no editó toma lo nuevo; lo editado se conserva. */
export function mergeIntoDraft(oldBase: TextsForm, newBase: TextsForm, form: TextsForm): TextsForm {
	const values: Record<string, string> = { ...newBase.values };
	for (const key of Object.keys(form.values)) {
		if ((form.values[key] ?? '').trim() !== (oldBase.values[key] ?? '').trim()) values[key] = form.values[key];
	}
	const whatsappEdited = normalizeWhatsapp(form.whatsapp) !== normalizeWhatsapp(oldBase.whatsapp);
	return { whatsapp: whatsappEdited ? form.whatsapp : newBase.whatsapp, values };
}

function asRecord(value: unknown): Record<string, unknown> {
	return value !== null && typeof value === 'object' && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
}

/**
 * Aplica el formulario de «Contenido de la web» sobre lo guardado. Solo se escribe lo que cambió (o ya
 * estaba guardado), de modo que un guardado nunca rellena la base con los textos de fábrica ni borra
 * claves que el panel no conoce.
 */
export function applyTextsForm(data: Record<string, unknown>, original: TextsForm, form: TextsForm): Record<string, unknown> {
	const texts = { ...asRecord(data['texts']) };
	for (const key of editableKeys) {
		if (key === 'home.heroImage') continue;
		const value = (form.values[key] ?? '').trim();
		if (value !== (original.values[key] ?? '').trim()) texts[key] = value;
	}
	const digits = normalizeWhatsapp(form.whatsapp);
	const next: Record<string, unknown> = { ...data, texts };
	if (digits !== normalizeWhatsapp(original.whatsapp)) next['whatsappNumber'] = digits === '' ? defaultWhatsappNumber : digits;
	return next;
}

export interface HeroForm {
	adminDescription: string;
	eyebrow: string;
	title: string;
	subtitle: string;
	/** URL pública de la imagen elegida (si se subió una nueva). */
	imageUrl: string | null;
}

export const heroKeys = { adminDescription: 'admin.homeDescription', eyebrow: 'home.eyebrow', title: 'home.title', subtitle: 'home.subtitle', image: 'home.heroImage' } as const;

export function heroFormFrom(data: Record<string, unknown>): HeroForm {
	const texts = parseSettings(data).texts;
	return {
		adminDescription: effectiveText(texts, heroKeys.adminDescription),
		eyebrow: effectiveText(texts, heroKeys.eyebrow),
		title: effectiveText(texts, heroKeys.title),
		subtitle: effectiveText(texts, heroKeys.subtitle),
		imageUrl: null
	};
}

export function heroImageFrom(data: Record<string, unknown>): string {
	return effectiveText(parseSettings(data).texts, heroKeys.image);
}

/** `_AdminHeroEditorDialog._save`: título y descripciones son obligatorios. */
export function validateHero(form: HeroForm): string | null {
	return form.title.trim() === '' || form.subtitle.trim() === '' || form.adminDescription.trim() === '' ? 'Completa el título y la descripción.' : null;
}

export function applyHero(data: Record<string, unknown>, form: HeroForm): Record<string, unknown> {
	const texts: Record<string, unknown> = {
		...asRecord(data['texts']),
		[heroKeys.adminDescription]: form.adminDescription.trim(),
		[heroKeys.eyebrow]: form.eyebrow.trim(),
		[heroKeys.title]: form.title.trim(),
		[heroKeys.subtitle]: form.subtitle.trim()
	};
	if (form.imageUrl !== null) texts[heroKeys.image] = form.imageUrl;
	return { ...data, texts };
}

// ── Carrito: ubicación de recojo y campos del formulario ─────────────────────────────────────

export const checkoutFieldMax = 10;
export const scopeLabels = { both: 'Recojo y Shalom', pickup: 'Solo recojo', shalom: 'Solo Shalom' } as const;
export const inputTypeLabels = { any: 'Texto libre', lettersOnly: 'Solo letras', numbersOnly: 'Solo números' } as const;
export const iconOptions: readonly { key: string; label: string }[] = [
	{ key: 'edit', label: 'General' },
	{ key: 'badge', label: 'Documento' },
	{ key: 'person', label: 'Persona' },
	{ key: 'place', label: 'Ubicación' },
	{ key: 'home', label: 'Dirección' },
	{ key: 'gift', label: 'Regalo' },
	{ key: 'palette', label: 'Color' },
	{ key: 'celebration', label: 'Ocasión' },
	{ key: 'notes', label: 'Indicaciones' }
];

function field(id: string, label: string, icon: string, hint: string, scope: CheckoutField['scope'], inputType: CheckoutField['inputType']): CheckoutField {
	return { id, label, icon, hint, required: true, multiline: false, enabled: true, scope, inputType };
}

/** Datos del bloque de contacto que existen aunque el administrador nunca los haya guardado (`initState`). */
export function initialCheckoutFields(raw: readonly Record<string, unknown>[]): CheckoutField[] {
	const existing = raw.map(parseCheckoutField).filter((item) => item.id !== '' && item.label !== '' && !isReservedLabel(item.label));
	const has = (ids: string[], words: string[]) =>
		existing.some((item) => ids.includes(item.id) || words.some((word) => item.label.trim().toLowerCase().includes(word)));
	const defaults: CheckoutField[] = [];
	if (!has(['field_name', 'name'], ['nombre'])) defaults.push(field('field_name', 'Nombre', 'person', 'Obligatorio', 'both', 'lettersOnly'));
	if (!has(['field_last_name', 'last_name'], ['apellido'])) defaults.push(field('field_last_name', 'Apellidos', 'person', 'Obligatorio', 'both', 'lettersOnly'));
	if (!has(['field_phone', 'phone'], ['teléfono', 'telefono'])) defaults.push(field('field_phone', 'Teléfono', 'phone', 'Obligatorio', 'both', 'numbersOnly'));
	if (!has(['field_dni', 'dni'], ['dni'])) defaults.push(field('field_dni', 'DNI', 'badge', '8 dígitos · titular mayor de edad', 'shalom', 'numbersOnly'));
	return [...defaults, ...existing];
}

/** `_isEssentialField`: nombre, teléfono y DNI no se pueden quitar. */
export function isEssentialField(item: CheckoutField): boolean {
	return ['field_name', 'name', 'field_phone', 'phone', 'field_dni', 'dni'].includes(item.id);
}

/** `_moveField`. */
export function moveField<T>(items: readonly T[], index: number, delta: number): T[] {
	const target = index + delta;
	if (target < 0 || target >= items.length) return [...items];
	const next = [...items];
	const [moved] = next.splice(index, 1);
	next.splice(target, 0, moved);
	return next;
}

/** Valida un campo recién aplicado (`_applyField`); devuelve el mensaje de error o `null`. */
export function validateAppliedField(items: readonly CheckoutField[], editingIndex: number | null, result: CheckoutField): string | null {
	if (isReservedLabel(result.label)) return 'Ese nombre está reservado para el sistema.';
	const duplicate = items.some((item, index) => index !== editingIndex && item.label.trim().toLowerCase() === result.label.trim().toLowerCase());
	return duplicate ? 'Ya existe un campo con ese nombre.' : null;
}

/** Comprobaciones de `_save` antes de publicar; `null` si todo está bien. */
export function validateCartForm(options: {
	address: string;
	editingField: boolean;
	pickupDays: readonly number[];
	shalomDays: readonly number[];
	slotsByWeekday: Readonly<Record<number, readonly string[]>>;
	fields: readonly CheckoutField[];
}): { address?: string; notice?: string } {
	if (options.address.trim() === '') return { address: requiredMessage };
	if (options.editingField) return { notice: 'Aplica o cancela el campo que estás editando antes de publicar.' };
	if (options.pickupDays.length === 0 || options.shalomDays.length === 0) return { notice: 'Selecciona al menos un día para cada forma de entrega.' };
	if (options.pickupDays.some((day) => (options.slotsByWeekday[day] ?? []).length === 0)) return { notice: 'Define un horario de inicio y fin para cada día de recojo.' };
	const labels = new Set<string>();
	for (const item of options.fields) {
		const label = item.label.trim().toLowerCase();
		if (labels.has(label)) return { notice: 'Cada campo adicional debe tener un nombre diferente.' };
		labels.add(label);
	}
	return {};
}

export interface PickupForm {
	name: string;
	address: string;
	latitude: number;
	longitude: number;
}

export function pickupFormFrom(settings: StorefrontSettings): PickupForm {
	return {
		name: settings.pickupLocation.name.trim() === '' ? defaultPickupLocation.name : settings.pickupLocation.name.trim(),
		address: settings.pickupLocation.address,
		latitude: settings.pickupLocation.latitude ?? defaultPickupLocation.latitude,
		longitude: settings.pickupLocation.longitude ?? defaultPickupLocation.longitude
	};
}

/** Dirección y nombre que se publican y se ven en el mapa (`_locationPreview`). */
export function pickupPreview(form: PickupForm): PickupForm {
	return { ...form, address: form.address.trim() === '' ? defaultPickupLocation.address : form.address.trim() };
}

export function checkoutFieldPayload(item: CheckoutField): Record<string, unknown> {
	return {
		id: item.id,
		label: item.label.trim(),
		icon: item.icon.trim() === '' ? 'edit' : item.icon.trim(),
		hint: item.hint.trim(),
		required: true,
		multiline: item.multiline,
		enabled: item.enabled,
		scope: item.scope,
		inputType: item.inputType
	};
}

/** Aplica ubicación y campos del formulario sobre lo guardado (`copyWith(pickupLocation, checkoutFields)`). */
export function applyCart(data: Record<string, unknown>, pickup: PickupForm, fields: readonly CheckoutField[]): Record<string, unknown> {
	const preview = pickupPreview(pickup);
	return {
		...data,
		pickupLocation: { name: preview.name, address: preview.address, latitude: preview.latitude, longitude: preview.longitude },
		checkoutFields: fields.map(checkoutFieldPayload)
	};
}

export { settingsText };
