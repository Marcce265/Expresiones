import type { CoordinationDetails } from '#lib/domain/quote.ts';
import type { QuoteLine } from '#lib/domain/pricing.ts';

/**
 * Cotización verificada: antes de abrir WhatsApp se guarda la cotización en la base (`rpc/submit_quote`),
 * que recalcula los precios y devuelve el código `COT-XXXX-XXXX` que va en el mensaje.
 * Módulo puro: sin `window`, sin `fetch` global obligatorio.
 */
export interface QuotePayload {
	lines: { productId: string; variantId: string | null; quantity: number; customization: string }[];
	customer: { name: string; phone: string; dni?: string; fields?: Record<string, string> };
	delivery: {
		method: 'pickup' | 'shalom';
		destination?: string;
		desiredDate?: string;
		pickupSlot?: string;
		note?: string;
		agency?: { id: string; name: string; locality: string; address: string; lat?: number; lng?: number };
	};
}

export interface QuoteTotals {
	subtotalCents: number;
	shippingCents: number;
	totalCents: number;
}

export type QuoteSubmitResult = { ok: true; code: string; totals: QuoteTotals } | { ok: false; message: string };

export const QUOTE_NOT_SAVED = 'No pudimos guardar tu cotización. Revisa tu conexión e inténtalo nuevamente.';

const forbidden = /[<>{}]/u;
const phonePattern = /^[0-9+() -]{6,24}$/u;
const codePattern = /^COT-[A-Z0-9]{4}-[A-Z0-9]{4}$/u;

function clean(value: string | undefined): string {
	return (value ?? '').trim();
}

/** Arma el cuerpo `p` de `submit_quote` con el carrito y los datos de coordinación. */
export function buildQuotePayload(cartLines: readonly QuoteLine[], details: CoordinationDetails): QuotePayload {
	const fields: Record<string, string> = {};
	for (const [label, value] of Object.entries(details.customFields ?? {})) {
		const text = value.trim();
		if (label.trim() !== '' && text !== '') fields[label.trim()] = text;
	}
	const dni = clean(details.dni);
	const destination = clean(details.destination);
	const note = clean(details.note);
	const slot = clean(details.pickupSlot);
	const agency = details.deliveryMethod === 'shalom' ? details.agency : undefined;
	return {
		lines: cartLines.map((line) => ({
			productId: line.productId,
			variantId: line.variantId,
			quantity: line.quantity,
			customization: line.customization.trim(),
		})),
		customer: {
			name: details.name.trim(),
			phone: details.phone.trim(),
			...(dni !== '' ? { dni } : {}),
			...(Object.keys(fields).length > 0 ? { fields } : {}),
		},
		delivery: {
			method: details.deliveryMethod,
			...(destination !== '' ? { destination } : {}),
			...(details.desiredDate ? { desiredDate: details.desiredDate } : {}),
			...(details.deliveryMethod === 'pickup' && slot !== '' ? { pickupSlot: slot } : {}),
			...(note !== '' ? { note } : {}),
			...(agency?.id
				? {
						agency: {
							id: agency.id,
							name: agency.name,
							locality: agency.locality,
							address: agency.address,
							...(agency.coordinates ? { lat: agency.coordinates[0], lng: agency.coordinates[1] } : {}),
						},
					}
				: {}),
		},
	};
}

/** Mismas reglas básicas que el servidor; devuelve el primer error o `null`. */
export function validateQuotePayload(payload: QuotePayload): string | null {
	const name = payload.customer.name.replace(/\s+/gu, ' ').trim();
	if (name.length < 2 || name.length > 120) return 'Revisa tu nombre.';
	if (!phonePattern.test(payload.customer.phone.trim())) return 'Revisa tu número de celular.';
	if (payload.lines.length === 0) return 'Tu carrito está vacío.';
	const texts = [
		name,
		payload.customer.phone,
		payload.customer.dni,
		payload.delivery.destination,
		payload.delivery.note,
		payload.delivery.pickupSlot,
		...payload.lines.map((line) => line.customization),
		...Object.entries(payload.customer.fields ?? {}).flat(),
	];
	if (texts.some((text) => text !== undefined && forbidden.test(text))) {
		return 'Hay caracteres que no se pueden enviar (< > { }). Quítalos y vuelve a intentarlo.';
	}
	return null;
}

export interface SubmitQuoteTarget {
	url: string;
	key: string;
	fetcher?: (input: string, init?: RequestInit) => Promise<Response>;
}

function cents(value: unknown): number | null {
	const number = typeof value === 'string' ? Number(value) : value;
	return typeof number === 'number' && Number.isInteger(number) && number >= 0 ? number : null;
}

/** Interpreta la respuesta de `rpc/submit_quote` (una fila) o el error JSON `{ message }`. */
/** Códigos de error que lanzan las funciones públicas con un texto pensado para el cliente. */
const SAFE_ERROR_CODES = new Set(['22023', '54000', 'P0002', '40001']);

export function parseQuoteResponse(status: number, body: unknown): QuoteSubmitResult {
	if (status >= 200 && status < 300) {
		const row: unknown = Array.isArray(body) ? body[0] : body;
		if (row !== null && typeof row === 'object') {
			const data = row as Record<string, unknown>;
			// El servidor devuelve los rechazos como dato (columna «error») para que cuenten en el límite.
			if (typeof data['error'] === 'string' && data['error'].trim() !== '') return { ok: false, message: data['error'].trim() };
			const subtotal = cents(data['subtotal_cents']);
			const shipping = cents(data['shipping_cents']);
			const total = cents(data['total_cents']);
			if (typeof data['code'] === 'string' && codePattern.test(data['code']) && subtotal !== null && shipping !== null && total !== null) {
				return { ok: true, code: data['code'], totals: { subtotalCents: subtotal, shippingCents: shipping, totalCents: total } };
			}
		}
		return { ok: false, message: QUOTE_NOT_SAVED };
	}
	// Solo los mensajes propios de la función (códigos conocidos); nunca errores internos de la base.
	if (body !== null && typeof body === 'object') {
		const { message, code } = body as { message?: unknown; code?: unknown };
		if (typeof code === 'string' && SAFE_ERROR_CODES.has(code) && typeof message === 'string' && message.trim() !== '') {
			return { ok: false, message: message.trim() };
		}
	}
	return { ok: false, message: QUOTE_NOT_SAVED };
}

/** Guarda la cotización. Nunca lanza: devuelve `{ ok: false, message }` con un texto listo para mostrar. */
export async function submitQuote(payload: QuotePayload, target: SubmitQuoteTarget): Promise<QuoteSubmitResult> {
	const invalid = validateQuotePayload(payload);
	if (invalid !== null) return { ok: false, message: invalid };
	const fetcher = target.fetcher ?? (typeof fetch === 'function' ? fetch.bind(globalThis) : undefined);
	if (target.url === '' || target.key === '' || !fetcher) return { ok: false, message: QUOTE_NOT_SAVED };
	try {
		const response = await fetcher(`${target.url.replace(/\/+$/u, '')}/rest/v1/rpc/submit_quote`, {
			method: 'POST',
			headers: { apikey: target.key, 'Content-Type': 'application/json' },
			body: JSON.stringify({ p: payload }),
		});
		let body: unknown = null;
		try {
			body = await response.json();
		} catch {
			body = null;
		}
		return parseQuoteResponse(response.status, body);
	} catch {
		return { ok: false, message: QUOTE_NOT_SAVED };
	}
}

/** Firma estable del carrito y los datos: si no cambia, se reutiliza el código ya generado. */
export function quoteSignature(payload: QuotePayload): string {
	return JSON.stringify(payload);
}

export const QUOTE_CACHE_KEY = 'expresiones.quote.sent.v1';

export interface SavedQuote {
	signature: string;
	code: string;
	totals: QuoteTotals;
}

/** Última cotización guardada en esta sesión (sessionStorage), o `null`. */
export function readSavedQuote(storage: Pick<Storage, 'getItem'> | null): SavedQuote | null {
	try {
		const raw = storage?.getItem(QUOTE_CACHE_KEY);
		if (!raw) return null;
		const data = JSON.parse(raw) as Partial<SavedQuote> | null;
		const totals = data?.totals;
		if (
			typeof data?.signature === 'string' &&
			typeof data.code === 'string' &&
			codePattern.test(data.code) &&
			totals !== undefined &&
			cents(totals.subtotalCents) !== null &&
			cents(totals.shippingCents) !== null &&
			cents(totals.totalCents) !== null
		) {
			return { signature: data.signature, code: data.code, totals };
		}
	} catch {
		// Contenido dañado: se ignora.
	}
	return null;
}

export function writeSavedQuote(storage: Pick<Storage, 'setItem'> | null, saved: SavedQuote): void {
	try {
		storage?.setItem(QUOTE_CACHE_KEY, JSON.stringify(saved));
	} catch {
		// Almacenamiento lleno o bloqueado: solo se pierde la reutilización del código.
	}
}

export const QUOTE_DONE_KEY = 'expresiones.quote.done.v1';

/** Lo que muestra «¡Gracias!»: el pedido ya salió del carrito y solo queda su código. */
export interface DoneQuote {
	name: string;
	code: string;
	/** Enlace de WhatsApp con el mismo código: volver a abrirlo no crea otra cotización. */
	url: string;
	/** Ya había cotizado antes desde este equipo. */
	again: boolean;
}

export function readDoneQuote(storage: Pick<Storage, 'getItem'> | null): DoneQuote | null {
	try {
		const data = JSON.parse(storage?.getItem(QUOTE_DONE_KEY) ?? 'null') as Partial<DoneQuote> | null;
		if (typeof data?.name === 'string' && typeof data.code === 'string' && codePattern.test(data.code) && typeof data.url === 'string' && data.url.startsWith('https://wa.me/')) {
			return { name: data.name, code: data.code, url: data.url, again: data.again === true };
		}
	} catch {
		// Contenido dañado o almacenamiento bloqueado: se ignora.
	}
	return null;
}

export function writeDoneQuote(storage: Pick<Storage, 'setItem' | 'removeItem'> | null, done: DoneQuote | null): void {
	try {
		if (done === null) storage?.removeItem(QUOTE_DONE_KEY);
		else storage?.setItem(QUOTE_DONE_KEY, JSON.stringify(done));
	} catch {
		// Sin almacenamiento, «¡Gracias!» solo dura mientras no se recargue la página.
	}
}
