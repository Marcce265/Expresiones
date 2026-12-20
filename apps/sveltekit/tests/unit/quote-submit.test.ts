import { describe, expect, it, vi } from 'vitest';
import { parseCivilDate } from '../../src/lib/domain/capacity';
import { quoteMessage, type CoordinationDetails } from '../../src/lib/domain/quote';
import {
	buildQuotePayload,
	QUOTE_NOT_SAVED,
	quoteSignature,
	readSavedQuote,
	submitQuote,
	validateQuotePayload,
	writeSavedQuote
} from '../../src/lib/quote/submit';

const lines = [
	{ productId: 'limpiapipas-premium-8mm', variantId: 'verde-militar', quantity: 2, customization: ' con nombre ' },
	{ productId: 'perlas', variantId: 'blanca--pack-100', quantity: 1, customization: '' }
];

const pickup: CoordinationDetails = {
	name: ' Ana Quispe ',
	phone: '987 654 321',
	pickupSlot: '10:00 a. m.',
	deliveryMethod: 'pickup',
	destination: '',
	desiredDate: parseCivilDate('2026-12-24'),
	note: 'Gracias',
	customFields: { Color: 'Rojo', Vacío: ' ' }
};

const shalom: CoordinationDetails = {
	...pickup,
	dni: '12345678',
	deliveryMethod: 'shalom',
	destination: 'Cusco',
	agency: { id: 'ag-1', name: 'Shalom Cusco', locality: 'Wanchaq', address: 'Av. Sol 1', coordinates: [-13.5, -71.9] }
};

const row = { code: 'COT-AB3D-9XYZ', created_at: '2026-12-20T10:00:00Z', subtotal_cents: 1000, shipping_cents: 500, total_cents: 1500, items: [] };

function reply(status: number, body: unknown) {
	return vi.fn(async () => new Response(JSON.stringify(body), { status }));
}

describe('buildQuotePayload', () => {
	it('recojo: sin DNI ni agencia, con horario', () => {
		expect(buildQuotePayload(lines, pickup)).toEqual({
			lines: [
				{ productId: 'limpiapipas-premium-8mm', variantId: 'verde-militar', quantity: 2, customization: 'con nombre' },
				{ productId: 'perlas', variantId: 'blanca--pack-100', quantity: 1, customization: '' }
			],
			customer: { name: 'Ana Quispe', phone: '987 654 321', fields: { Color: 'Rojo' } },
			delivery: { method: 'pickup', desiredDate: '2026-12-24', pickupSlot: '10:00 a. m.', note: 'Gracias' }
		});
	});

	it('Shalom: DNI, destino y agencia con coordenadas', () => {
		const payload = buildQuotePayload(lines, shalom);
		expect(payload.customer.dni).toBe('12345678');
		expect(payload.delivery).toEqual({
			method: 'shalom',
			destination: 'Cusco',
			desiredDate: '2026-12-24',
			note: 'Gracias',
			agency: { id: 'ag-1', name: 'Shalom Cusco', locality: 'Wanchaq', address: 'Av. Sol 1', lat: -13.5, lng: -71.9 }
		});
	});

	it('la firma cambia si cambia el carrito', () => {
		const first = quoteSignature(buildQuotePayload(lines, pickup));
		expect(quoteSignature(buildQuotePayload(lines, pickup))).toBe(first);
		expect(quoteSignature(buildQuotePayload([{ ...lines[0]!, quantity: 3 }], pickup))).not.toBe(first);
	});
});

describe('validateQuotePayload', () => {
	it('rechaza nombre corto, celular inválido y símbolos', () => {
		const ok = buildQuotePayload(lines, pickup);
		expect(validateQuotePayload(ok)).toBeNull();
		expect(validateQuotePayload({ ...ok, customer: { ...ok.customer, name: 'A' } })).toBe('Revisa tu nombre.');
		expect(validateQuotePayload({ ...ok, customer: { ...ok.customer, phone: 'abc' } })).toBe('Revisa tu número de celular.');
		expect(validateQuotePayload({ ...ok, delivery: { ...ok.delivery, note: 'hola <b>' } })).toContain('< > { }');
	});
});

describe('submitQuote', () => {
	const payload = buildQuotePayload(lines, pickup);

	it('envía POST a rpc/submit_quote con {p} y devuelve código y totales', async () => {
		const fetcher = reply(200, [row]);
		const result = await submitQuote(payload, { url: 'https://x.supabase.co/', key: 'k', fetcher });
		expect(result).toEqual({ ok: true, code: 'COT-AB3D-9XYZ', totals: { subtotalCents: 1000, shippingCents: 500, totalCents: 1500 } });
		const [url, init] = fetcher.mock.calls[0] as unknown as [string, RequestInit];
		expect(url).toBe('https://x.supabase.co/rest/v1/rpc/submit_quote');
		expect(init.method).toBe('POST');
		expect(init.headers).toMatchObject({ apikey: 'k', 'Content-Type': 'application/json' });
		expect(JSON.parse(init.body as string)).toEqual({ p: payload });
	});

	it('muestra el mensaje del servidor en un error 400', async () => {
		const result = await submitQuote(payload, { url: 'https://x.co', key: 'k', fetcher: reply(200, [{ code: null, error: 'Limpiapipas está agotado.' }]) });
		expect(result).toEqual({ ok: false, message: 'Limpiapipas está agotado.' });
		// Errores internos de la base nunca se muestran; los propios (código conocido) sí.
		expect(await submitQuote(payload, { url: 'https://x.co', key: 'k', fetcher: reply(404, { code: 'PGRST202', message: 'Could not find the function public.submit_quote' }) })).toEqual({ ok: false, message: QUOTE_NOT_SAVED });
		expect(await submitQuote(payload, { url: 'https://x.co', key: 'k', fetcher: reply(400, { code: '22023', message: 'Revisa tu DNI.' }) })).toEqual({ ok: false, message: 'Revisa tu DNI.' });
	});

	it('error genérico sin mensaje, sin red o respuesta rara', async () => {
		expect(await submitQuote(payload, { url: 'https://x.co', key: 'k', fetcher: reply(500, null) })).toEqual({ ok: false, message: QUOTE_NOT_SAVED });
		expect(await submitQuote(payload, { url: 'https://x.co', key: 'k', fetcher: reply(200, [{ code: 'mal' }]) })).toEqual({ ok: false, message: QUOTE_NOT_SAVED });
		const down = vi.fn(async () => {
			throw new TypeError('network');
		});
		expect(await submitQuote(payload, { url: 'https://x.co', key: 'k', fetcher: down })).toEqual({ ok: false, message: QUOTE_NOT_SAVED });
	});

	it('no llama a la red si los datos son inválidos', async () => {
		const fetcher = reply(200, [row]);
		const bad = { ...payload, customer: { ...payload.customer, phone: '1' } };
		expect(await submitQuote(bad, { url: 'https://x.co', key: 'k', fetcher })).toEqual({ ok: false, message: 'Revisa tu número de celular.' });
		expect(fetcher).not.toHaveBeenCalled();
	});
});

describe('guardado en sesión', () => {
	it('guarda y lee la cotización; ignora contenido dañado', () => {
		const store = new Map<string, string>();
		const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => void store.set(k, v) };
		const saved = { signature: 'abc', code: 'COT-AB3D-9XYZ', totals: { subtotalCents: 1, shippingCents: 0, totalCents: 1 } };
		writeSavedQuote(storage, saved);
		expect(readSavedQuote(storage)).toEqual(saved);
		storage.setItem('expresiones.quote.sent.v1', '{"code":"x"}');
		expect(readSavedQuote(storage)).toBeNull();
	});
});

describe('quoteMessage con código de verificación', () => {
	it('lo añade antes de la despedida', () => {
		const message = quoteMessage('COT-AB3D-9XYZ', [], pickup, 'COT-AB3D-9XYZ');
		expect(message).toContain('Código de verificación: COT-AB3D-9XYZ\n\n¿Me confirman');
		expect(quoteMessage('COT', [], pickup)).not.toContain('Código de verificación');
	});
});
