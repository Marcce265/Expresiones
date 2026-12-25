import type { IconName } from '#lib/icons/paths.ts';
import {
	validateCheckoutField,
	validateDni,
	validateName,
	validatePhone,
	type CheckoutFieldRule,
} from '#lib/domain/validation.ts';

/** `CheckoutCustomField` de Flutter (lib/models/storefront_settings.dart). */
export interface CheckoutField extends CheckoutFieldRule {
	id: string;
	label: string;
	icon: string;
	hint: string;
}

export type DeliveryMethod = 'pickup' | 'shalom';
export type StandardKind = 'name' | 'lastName' | 'phone' | 'dni';

const scopes = ['both', 'pickup', 'shalom'] as const;
const inputTypes = ['any', 'lettersOnly', 'numbersOnly'] as const;

function text(value: unknown): string {
	return value === null || value === undefined ? '' : String(value).trim();
}

/** `CheckoutCustomField.fromMap`. */
export function parseCheckoutField(raw: Record<string, unknown>): CheckoutField {
	const icon = text(raw['icon']);
	const scope = text(raw['scope']);
	const inputType = text(raw['inputType']);
	return {
		id: text(raw['id']),
		label: text(raw['label']),
		icon: icon === '' ? 'edit' : icon,
		hint: text(raw['hint']),
		required: raw['required'] === true,
		multiline: raw['multiline'] === true,
		enabled: raw['enabled'] !== false,
		scope: (scopes as readonly string[]).includes(scope) ? (scope as CheckoutField['scope']) : 'both',
		inputType: (inputTypes as readonly string[]).includes(inputType)
			? (inputType as CheckoutField['inputType'])
			: 'any',
	};
}

/** Etiquetas reservadas: no se muestran como campos personalizados. */
export function isReservedLabel(label: string): boolean {
	const normalized = label.trim().toLowerCase();
	return normalized === 'fecha de nacimiento' || normalized === 'horario de recojo';
}

export function appliesTo(field: CheckoutField, method: DeliveryMethod): boolean {
	return field.scope === 'both' || field.scope === method;
}

/** `_isStandardField`: id o etiqueta de un dato que la pantalla ya pide aparte. */
export function isStandardField(field: CheckoutField): boolean {
	const id = field.id.toLowerCase();
	const label = field.label.toLowerCase();
	return (
		['field_name', 'name', 'field_last_name', 'last_name', 'field_phone', 'phone', 'field_dni', 'dni'].includes(id) ||
		['nombre', 'nombres', 'nombre completo', 'apellidos', 'apellido', 'teléfono', 'telefono', 'dni'].includes(label)
	);
}

/** Qué dato estándar es el campo (o `null` si es personalizado): ramas de `_buildSingleContactField`. */
export function standardKind(field: CheckoutField): StandardKind | null {
	const id = field.id.toLowerCase();
	const label = field.label.toLowerCase();
	if (id === 'field_name' || id === 'name' || (label.includes('nombre') && !label.includes('apellido'))) return 'name';
	if (id === 'field_last_name' || id === 'last_name' || label.includes('apellido')) return 'lastName';
	if (id === 'field_phone' || id === 'phone' || label.includes('teléfono') || label.includes('telefono')) return 'phone';
	if (id === 'field_dni' || id === 'dni' || label.includes('dni')) return 'dni';
	return null;
}

/** Ayudas de fábrica o de relleno: no le dicen nada útil a quien compra. */
const emptyHints = new Set(['', 'obligatorio', 'tus apellidos', '¿cómo te llamas?', '+51 999 999 999']);
const usefulHints: Readonly<Record<StandardKind, string>> = {
	name: 'Como en tu DNI',
	lastName: 'Paterno y materno',
	phone: '9 dígitos',
	dni: '8 dígitos'
};

/** Texto gris de la casilla: el que escribió la dueña o, si es de relleno, uno que diga qué va ahí. */
export function fieldHint(field: CheckoutField): string {
	const own = field.hint.trim();
	const kind = standardKind(field);
	if (emptyHints.has(own.toLowerCase()) || (kind === 'dni' && own.includes('8 dígitos'))) {
		return kind ? usefulHints[kind] : field.inputType === 'numbersOnly' ? 'Solo números' : 'Escribe aquí';
	}
	return own;
}

function defaultField(
	id: string,
	label: string,
	icon: string,
	hint: string,
	scope: CheckoutField['scope'],
	inputType: CheckoutField['inputType'],
): CheckoutField {
	return { id, label, icon, hint, required: true, multiline: false, enabled: true, scope, inputType };
}

/** `_orderedFields`: los datos estándar que falten van primero, luego los configurados. */
export function orderedFields(configuredRaw: readonly Record<string, unknown>[]): CheckoutField[] {
	const configured = configuredRaw.map(parseCheckoutField).filter((field) => !isReservedLabel(field.label));
	const has = (kind: StandardKind): boolean =>
		configured.some((field) => {
			const id = field.id;
			const label = field.label.trim().toLowerCase();
			switch (kind) {
				case 'name':
					return id === 'field_name' || id === 'name' || (label.includes('nombre') && !label.includes('apellido'));
				case 'lastName':
					return id === 'field_last_name' || id === 'last_name' || label.includes('apellido');
				case 'phone':
					return id === 'field_phone' || id === 'phone' || label.includes('teléfono') || label.includes('telefono');
				case 'dni':
					return id === 'field_dni' || id === 'dni' || label.includes('dni');
			}
		});
	const defaults: CheckoutField[] = [];
	if (!has('name')) defaults.push(defaultField('field_name', 'Nombre', 'person', '¿Cómo te llamas?', 'both', 'lettersOnly'));
	if (!has('lastName')) {
		defaults.push(defaultField('field_last_name', 'Apellidos', 'person', 'Tus apellidos', 'both', 'lettersOnly'));
	}
	if (!has('phone')) defaults.push(defaultField('field_phone', 'Teléfono', 'phone', '+51 999 999 999', 'both', 'numbersOnly'));
	if (!has('dni')) {
		defaults.push(defaultField('field_dni', 'DNI', 'badge', '8 dígitos · titular mayor de edad', 'shalom', 'numbersOnly'));
	}
	return [...defaults, ...configured];
}

/** Campos visibles para la forma de entrega elegida (`_buildUnifiedContactFields`). */
export function visibleFields(fields: readonly CheckoutField[], method: DeliveryMethod): CheckoutField[] {
	return fields.filter((field) => field.enabled && appliesTo(field, method));
}

/** Campos personalizados activos (`_activeCheckoutFields`): los que se guardan como respuestas. */
export function customFields(fields: readonly CheckoutField[], method: DeliveryMethod): CheckoutField[] {
	return fields.filter(
		(field) => field.enabled && !isStandardField(field) && !isReservedLabel(field.label) && appliesTo(field, method),
	);
}

/** Icono del campo (`CheckoutFieldIcons.resolve`); cualquier clave desconocida usa «edit». */
export function fieldIcon(key: string): IconName {
	switch (key) {
		case 'badge':
			return 'badge_outlined';
		case 'person':
			return 'person_outline_rounded';
		case 'place':
			return 'place_outlined';
		case 'home':
			return 'home_outlined';
		case 'gift':
			return 'card_giftcard_outlined';
		case 'palette':
			return 'palette_outlined';
		case 'celebration':
			return 'celebration_outlined';
		case 'notes':
			return 'notes_rounded';
		case 'phone':
			// Flutter: `phone` no está en la lista de iconos de campos; cae en «edit».
			return 'edit_note_rounded';
		default:
			return 'edit_note_rounded';
	}
}

const lettersOnly = /[^a-zA-ZáéíóúÁÉÍÓÚñÑüÜ\s'-]/gu;

/** `inputFormatters` de Flutter: filtra y limita lo que se escribe. */
export function filterInput(kind: StandardKind | 'custom', value: string, field?: CheckoutField): string {
	switch (kind) {
		case 'name':
		case 'lastName':
			return value.replace(lettersOnly, '').slice(0, 80);
		case 'phone':
			return value.replace(/[^0-9+ ()-]/gu, '').slice(0, 18);
		case 'dni':
			return value.replace(/\D/gu, '').slice(0, 8);
		case 'custom': {
			let next = value;
			if (field?.inputType === 'lettersOnly') next = next.replace(lettersOnly, '');
			if (field?.inputType === 'numbersOnly') next = next.replace(/\D/gu, '');
			return next.slice(0, field?.multiline ? 300 : 80);
		}
	}
}

/** Validador de un campo (los mensajes salen de `validation.ts`, equivalentes a Flutter). */
export function validateField(
	kind: StandardKind | 'custom',
	value: string,
	field: CheckoutField,
	method: DeliveryMethod,
): string | null {
	switch (kind) {
		case 'name':
			return validateName(value, 'name');
		case 'lastName':
			return validateName(value, 'surname');
		case 'phone':
			return validatePhone(value);
		case 'dni':
			return validateDni(value);
		case 'custom':
			// Flutter exige todo campo personalizado visible (lleva «*») aunque `required` sea falso.
			return validateCheckoutField({ ...field, required: true }, method, value);
	}
}
