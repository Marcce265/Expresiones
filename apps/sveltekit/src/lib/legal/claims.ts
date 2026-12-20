import { business, providerRows, type BusinessIdentity } from './business.ts';

/**
 * Libro de Reclamaciones Virtual (D.S. N° 011-2011-PCM, Anexo I, y Ley N° 31435).
 * Validación pura (mismos límites que la función `submit_complaint` del servidor) y texto de la constancia.
 */
export type ClaimKind = 'reclamo' | 'queja';
export type ClaimDocType = 'DNI' | 'CE' | 'Pasaporte';
export type ClaimGoodType = 'producto' | 'servicio';

export const claimDocTypes: readonly ClaimDocType[] = ['DNI', 'CE', 'Pasaporte'];

/** Lo que escribe la persona en la hoja (todo texto, tal como está en los campos). */
export interface ClaimForm {
	kind: ClaimKind;
	consumerName: string;
	docType: ClaimDocType;
	docNumber: string;
	address: string;
	phone: string;
	email: string;
	isMinor: boolean;
	guardianName: string;
	goodType: ClaimGoodType;
	amount: string;
	goodDescription: string;
	detail: string;
	request: string;
	declared: boolean;
}

export type ClaimField = Exclude<keyof ClaimForm, 'kind' | 'docType' | 'isMinor' | 'goodType'>;
export type ClaimErrors = Partial<Record<ClaimField, string>>;

/** Cuerpo `p` de `rpc/submit_complaint`. */
export interface ClaimPayload {
	kind: ClaimKind;
	consumer_name: string;
	doc_type: ClaimDocType;
	doc_number: string;
	address: string;
	phone: string;
	email: string;
	is_minor: boolean;
	guardian_name: string | null;
	good_type: ClaimGoodType;
	amount: string | null;
	good_description: string;
	detail: string;
	request: string;
}

/** Respuesta oficial del servidor para la constancia. */
export interface ClaimReceipt {
	code: string;
	createdAt: string;
}

export const CLAIM_RESPONSE_DAYS = 15;

export function emptyClaimForm(): ClaimForm {
	return {
		kind: 'reclamo',
		consumerName: '',
		docType: 'DNI',
		docNumber: '',
		address: '',
		phone: '',
		email: '',
		isMinor: false,
		guardianName: '',
		goodType: 'producto',
		amount: '',
		goodDescription: '',
		detail: '',
		request: '',
		declared: false,
	};
}

const forbidden = /[<>{}]/u;
const docPattern = /^[A-Za-z0-9]{6,15}$/u;
const phonePattern = /^[0-9+() -]{6,24}$/u;
const emailPattern = /^[^@\s<>?&=#]+@[^@\s<>?&=#]+\.[a-z]{2,}$/iu;
const amountPattern = /^\d{1,6}([.,]\d{1,2})?$/u;

/** Texto de una línea: sin saltos ni espacios repetidos. */
function line(value: string): string {
	return value.replace(/\s+/gu, ' ').trim();
}
/** Texto largo: conserva los saltos de línea. */
function block(value: string): string {
	return value.replace(/\r\n?/gu, '\n').trim();
}

function textError(value: string, label: string, min: number, max: number): string | undefined {
	if (value.length === 0) return `Escribe ${label}.`;
	if (forbidden.test(value)) return `${capital(label)} no puede llevar los símbolos < > { }.`;
	if (value.length < min) return `${capital(label)} es muy corto (mínimo ${min} caracteres).`;
	if (value.length > max) return `${capital(label)} es muy largo (máximo ${max} caracteres).`;
	return undefined;
}
function capital(text: string): string {
	return text.charAt(0).toUpperCase() + text.slice(1);
}

/** Valida cada campo; devuelve solo los que tienen error (objeto vacío = hoja válida). */
export function validateClaim(form: ClaimForm): ClaimErrors {
	const errors: ClaimErrors = {};
	const set = (field: ClaimField, message: string | undefined): void => {
		if (message) errors[field] = message;
	};

	set('consumerName', textError(line(form.consumerName), 'tu nombre completo', 3, 120));

	const doc = form.docNumber.trim();
	if (doc === '') errors.docNumber = 'Escribe el número de tu documento.';
	else if (form.docType === 'DNI') {
		if (!/^\d{8}$/u.test(doc)) errors.docNumber = 'El DNI debe tener exactamente 8 números.';
	} else if (!docPattern.test(doc)) {
		errors.docNumber = 'El documento debe tener de 6 a 15 letras o números, sin espacios ni símbolos.';
	}

	set('address', textError(line(form.address), 'tu domicilio', 5, 200));

	const phone = form.phone.trim();
	if (phone === '') errors.phone = 'Escribe tu teléfono o WhatsApp.';
	else if (!phonePattern.test(phone)) errors.phone = 'El teléfono solo puede llevar números, +, espacios, guiones y paréntesis (6 a 24 caracteres).';

	const email = form.email.trim();
	if (email === '') errors.email = 'Escribe tu correo electrónico.';
	else if (email.length > 120) errors.email = 'El correo es muy largo (máximo 120 caracteres).';
	else if (!emailPattern.test(email)) errors.email = 'Escribe un correo válido, por ejemplo nombre@correo.com.';

	if (form.isMinor) {
		set('guardianName', textError(line(form.guardianName), 'el nombre del padre, madre o apoderado', 3, 120));
	}

	set('goodDescription', textError(line(form.goodDescription), `la descripción del ${form.goodType}`, 3, 300));

	const amount = form.amount.trim();
	if (amount !== '') {
		if (!amountPattern.test(amount)) errors.amount = 'El monto debe ser un número con hasta 2 decimales, por ejemplo 45.50.';
		else if (Number(amount.replace(',', '.')) > 100000) errors.amount = 'El monto no puede pasar de S/ 100,000.';
	}

	set('detail', textError(block(form.detail), `el detalle del ${form.kind}`, 10, 2000));
	set('request', textError(block(form.request), 'tu pedido', 3, 1000));

	if (!form.declared) errors.declared = 'Marca la declaración de que los datos son verdaderos.';
	return errors;
}

/** Primer error de la hoja o `null`. */
export function claimError(form: ClaimForm): string | null {
	const errors = validateClaim(form);
	return Object.values(errors)[0] ?? null;
}

/** Cuerpo que se envía al servidor, ya limpio. */
export function claimPayload(form: ClaimForm): { p: ClaimPayload } {
	const amount = form.amount.trim().replace(',', '.');
	return {
		p: {
			kind: form.kind,
			consumer_name: line(form.consumerName),
			doc_type: form.docType,
			doc_number: form.docNumber.trim().toUpperCase(),
			address: line(form.address),
			phone: form.phone.trim(),
			email: form.email.trim().toLowerCase(),
			is_minor: form.isMinor,
			guardian_name: form.isMinor ? line(form.guardianName) : null,
			good_type: form.goodType,
			amount: amount === '' ? null : amount,
			good_description: line(form.goodDescription),
			detail: block(form.detail),
			request: block(form.request),
		},
	};
}

const limaFormat = new Intl.DateTimeFormat('es-PE', {
	timeZone: 'America/Lima',
	day: '2-digit',
	month: '2-digit',
	year: 'numeric',
	hour: '2-digit',
	minute: '2-digit',
	second: '2-digit',
	hourCycle: 'h23',
});

/** Fecha y hora oficial en Lima: `20/12/2026 10:00:00`. */
export function limaDateTime(iso: string): string {
	const date = new Date(iso);
	if (Number.isNaN(date.getTime())) return iso;
	const parts = Object.fromEntries(limaFormat.formatToParts(date).map((part) => [part.type, part.value]));
	return `${parts.day}/${parts.month}/${parts.year} ${parts.hour}:${parts.minute}:${parts.second}`;
}

/** Fecha de hoy en Lima para el encabezado de la hoja. */
export function limaToday(now: Date = new Date()): string {
	return limaDateTime(now.toISOString()).slice(0, 10);
}

export const claimKindLabel: Record<ClaimKind, string> = { reclamo: 'Reclamo', queja: 'Queja' };
export const claimGoodLabel: Record<ClaimGoodType, string> = { producto: 'Producto', servicio: 'Servicio' };

/** Texto de la constancia (para WhatsApp). */
export function claimMessage(
	payload: ClaimPayload,
	receipt: ClaimReceipt,
	provider: BusinessIdentity = business
): string {
	const lines = [
		'📖 *HOJA DE RECLAMACIÓN VIRTUAL*',
		`N° de hoja: ${receipt.code}`,
		`Fecha y hora: ${limaDateTime(receipt.createdAt)} (hora de Lima)`,
		...providerRows(provider).map(([label, value]) => `${label}: ${value}`),
		'',
		'*1. Consumidor*',
		`Nombre: ${payload.consumer_name}`,
		`${payload.doc_type}: ${payload.doc_number}`,
		`Domicilio: ${payload.address}`,
		`Teléfono: ${payload.phone}`,
		`Correo: ${payload.email}`,
		...(payload.is_minor ? [`Menor de edad. Padre, madre o apoderado: ${payload.guardian_name ?? ''}`] : []),
		'',
		'*2. Bien contratado*',
		`${claimGoodLabel[payload.good_type]}: ${payload.good_description}`,
		...(payload.amount === null ? [] : [`Monto reclamado: S/ ${payload.amount}`]),
		'',
		`*3. ${claimKindLabel[payload.kind]}*`,
		`Detalle: ${payload.detail}`,
		`Pedido del consumidor: ${payload.request}`,
		'',
		`Plazo de respuesta: máximo ${CLAIM_RESPONSE_DAYS} días hábiles (Ley N° 31435).`,
	];
	return lines.join('\n');
}

type Fetcher = (input: string, init?: RequestInit) => Promise<Response>;

export interface ClaimTarget {
	url: string;
	publishableKey: string;
}

export type ClaimResult = { ok: true; receipt: ClaimReceipt } | { ok: false; message: string };

const NOT_CONFIGURED = 'El Libro de Reclamaciones no está disponible en este momento. Escríbenos por WhatsApp y registraremos tu hoja.';
const GENERIC_FAILURE = 'No pudimos registrar tu hoja. Revisa tu conexión e inténtalo de nuevo.';

/** Códigos de error que lanzan las funciones públicas con un texto pensado para el cliente. */
const SAFE_ERROR_CODES = new Set(['22023', '54000', 'P0002', '40001']);

/** Interpreta la respuesta de `rpc/submit_complaint`. */
export function parseClaimResponse(status: number, body: unknown): ClaimResult {
	if (status >= 200 && status < 300) {
		const row: unknown = Array.isArray(body) ? body[0] : body;
		if (row !== null && typeof row === 'object') {
			const { code, created_at: createdAt, error } = row as { code?: unknown; created_at?: unknown; error?: unknown };
			// El servidor devuelve los rechazos como dato (columna «error») para que cuenten en el límite.
			if (typeof error === 'string' && error.trim() !== '') return { ok: false, message: error.trim() };
			if (typeof code === 'string' && code !== '' && typeof createdAt === 'string' && createdAt !== '') {
				return { ok: true, receipt: { code, createdAt } };
			}
		}
		return { ok: false, message: GENERIC_FAILURE };
	}
	// Solo los mensajes propios de la función (códigos conocidos); nunca errores internos de la base.
	if (body !== null && typeof body === 'object') {
		const { message, code } = body as { message?: unknown; code?: unknown };
		if (typeof code === 'string' && SAFE_ERROR_CODES.has(code) && typeof message === 'string' && message.trim() !== '') {
			return { ok: false, message: message.trim() };
		}
	}
	return { ok: false, message: GENERIC_FAILURE };
}

/** Envía la hoja ya validada. Sin configuración de Supabase no simula nada: devuelve un error claro. */
export async function submitClaim(
	payload: { p: ClaimPayload },
	target: ClaimTarget | null,
	fetcher: Fetcher | undefined = typeof fetch === 'function' ? fetch.bind(globalThis) : undefined
): Promise<ClaimResult> {
	if (!target || target.url === '' || target.publishableKey === '' || !fetcher) {
		return { ok: false, message: NOT_CONFIGURED };
	}
	try {
		const response = await fetcher(`${target.url.replace(/\/+$/u, '')}/rest/v1/rpc/submit_complaint`, {
			method: 'POST',
			headers: { apikey: target.publishableKey, 'Content-Type': 'application/json' },
			body: JSON.stringify(payload),
		});
		let body: unknown = null;
		try {
			body = await response.json();
		} catch {
			body = null;
		}
		return parseClaimResponse(response.status, body);
	} catch {
		return { ok: false, message: GENERIC_FAILURE };
	}
}
