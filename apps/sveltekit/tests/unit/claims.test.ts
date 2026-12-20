import { describe, expect, it } from 'vitest';
import {
	claimError,
	claimMessage,
	claimPayload,
	emptyClaimForm,
	limaDateTime,
	parseClaimResponse,
	submitClaim,
	validateClaim,
	type ClaimForm,
} from '#lib/legal/claims.ts';

function valid(): ClaimForm {
	return {
		...emptyClaimForm(),
		consumerName: 'Ana Quispe Rojas',
		docNumber: '12345678',
		address: 'Jr. Real 123, Huancayo',
		phone: '+51 987 654 321',
		email: 'Ana@Correo.com',
		goodDescription: 'Limpiapipas premium 8mm',
		detail: 'El pedido llegó incompleto.',
		request: 'Que me envíen lo que falta.',
		declared: true,
	};
}

describe('libro de reclamaciones · validación', () => {
	it('una hoja completa es válida', () => {
		expect(validateClaim(valid())).toEqual({});
		expect(claimError(valid())).toBeNull();
	});

	it('la hoja vacía marca los campos obligatorios', () => {
		const errors = validateClaim(emptyClaimForm());
		expect(Object.keys(errors).sort()).toEqual(
			['address', 'consumerName', 'declared', 'detail', 'docNumber', 'email', 'goodDescription', 'phone', 'request']
		);
	});

	it('nombre: 3 a 120 y sin < > { }', () => {
		expect(validateClaim({ ...valid(), consumerName: 'Al' }).consumerName).toContain('corto');
		expect(validateClaim({ ...valid(), consumerName: 'A'.repeat(121) }).consumerName).toContain('largo');
		expect(validateClaim({ ...valid(), consumerName: 'Ana <b>' }).consumerName).toContain('< > { }');
	});

	it('documento: DNI exacto de 8 dígitos; CE y pasaporte alfanuméricos de 6 a 15', () => {
		expect(validateClaim({ ...valid(), docNumber: '1234567' }).docNumber).toContain('8 números');
		expect(validateClaim({ ...valid(), docNumber: '1234567A' }).docNumber).toContain('8 números');
		expect(validateClaim({ ...valid(), docType: 'CE', docNumber: 'A1B2C3' }).docNumber).toBeUndefined();
		expect(validateClaim({ ...valid(), docType: 'Pasaporte', docNumber: 'AB12' }).docNumber).toContain('6 a 15');
		expect(validateClaim({ ...valid(), docType: 'CE', docNumber: 'AB 123456' }).docNumber).toContain('6 a 15');
	});

	it('domicilio, teléfono y correo', () => {
		expect(validateClaim({ ...valid(), address: 'Av' }).address).toContain('corto');
		expect(validateClaim({ ...valid(), phone: 'abc123' }).phone).toContain('números');
		expect(validateClaim({ ...valid(), email: 'sin-arroba' }).email).toContain('válido');
		expect(validateClaim({ ...valid(), email: `${'a'.repeat(115)}@x.com` }).email).toContain('largo');
	});

	it('menor de edad exige al apoderado', () => {
		expect(validateClaim({ ...valid(), isMinor: true }).guardianName).toContain('padre, madre o apoderado');
		expect(validateClaim({ ...valid(), isMinor: true, guardianName: 'Rosa Rojas' }).guardianName).toBeUndefined();
		expect(validateClaim({ ...valid(), isMinor: false, guardianName: '' }).guardianName).toBeUndefined();
	});

	it('monto: vacío, 0 a 100000 y hasta 2 decimales', () => {
		expect(validateClaim({ ...valid(), amount: '' }).amount).toBeUndefined();
		expect(validateClaim({ ...valid(), amount: '0' }).amount).toBeUndefined();
		expect(validateClaim({ ...valid(), amount: '45.50' }).amount).toBeUndefined();
		expect(validateClaim({ ...valid(), amount: '100000' }).amount).toBeUndefined();
		expect(validateClaim({ ...valid(), amount: '100000.01' }).amount).toContain('100,000');
		expect(validateClaim({ ...valid(), amount: '12.345' }).amount).toContain('2 decimales');
		expect(validateClaim({ ...valid(), amount: '-5' }).amount).toContain('2 decimales');
	});

	it('detalle 10 a 2000, pedido 3 a 1000, descripción 3 a 300', () => {
		expect(validateClaim({ ...valid(), detail: 'corto' }).detail).toContain('corto');
		expect(validateClaim({ ...valid(), detail: 'x'.repeat(2001) }).detail).toContain('largo');
		expect(validateClaim({ ...valid(), request: 'ok' }).request).toContain('corto');
		expect(validateClaim({ ...valid(), request: 'x'.repeat(1001) }).request).toContain('largo');
		expect(validateClaim({ ...valid(), goodDescription: 'x'.repeat(301) }).goodDescription).toContain('largo');
		expect(validateClaim({ ...valid(), detail: 'Algo {malo} pasó aquí' }).detail).toContain('< > { }');
	});

	it('la declaración es obligatoria', () => {
		expect(validateClaim({ ...valid(), declared: false }).declared).toContain('verdaderos');
	});
});

describe('libro de reclamaciones · envío', () => {
	it('arma el cuerpo limpio para el servidor', () => {
		const { p } = claimPayload({ ...valid(), amount: '45,5', consumerName: '  Ana   Quispe ', docNumber: 'ab123456', docType: 'CE' });
		expect(p).toMatchObject({
			kind: 'reclamo',
			consumer_name: 'Ana Quispe',
			doc_type: 'CE',
			doc_number: 'AB123456',
			email: 'ana@correo.com',
			is_minor: false,
			guardian_name: null,
			good_type: 'producto',
			amount: '45.5',
		});
		expect(claimPayload(valid()).p.amount).toBeNull();
		expect(claimPayload({ ...valid(), isMinor: true, guardianName: 'Rosa Rojas' }).p.guardian_name).toBe('Rosa Rojas');
	});

	it('interpreta la respuesta del servidor', () => {
		expect(parseClaimResponse(200, [{ code: 'LR-2026-000001', created_at: '2026-12-20T15:00:00Z' }])).toEqual({
			ok: true,
			receipt: { code: 'LR-2026-000001', createdAt: '2026-12-20T15:00:00Z' },
		});
		expect(parseClaimResponse(400, { code: '22023', message: 'Hoja inválida.' })).toEqual({ ok: false, message: 'Hoja inválida.' });
		expect(parseClaimResponse(200, [{ code: null, created_at: null, error: 'Demasiadas hojas.' }])).toEqual({ ok: false, message: 'Demasiadas hojas.' });
		expect(parseClaimResponse(403, { code: '42501', message: 'permission denied for function submit_complaint' }).ok).toBe(false);
		expect(parseClaimResponse(403, { code: '42501', message: 'permission denied for function submit_complaint' })).not.toEqual({ ok: false, message: 'permission denied for function submit_complaint' });
		expect(parseClaimResponse(500, null).ok).toBe(false);
		expect(parseClaimResponse(200, []).ok).toBe(false);
	});

	it('sin configuración de Supabase no simula el éxito', async () => {
		const result = await submitClaim(claimPayload(valid()), null);
		expect(result.ok).toBe(false);
		const empty = await submitClaim(claimPayload(valid()), { url: '', publishableKey: '' });
		expect(empty.ok).toBe(false);
	});

	it('llama a rpc/submit_complaint con apikey y el cuerpo {p}', async () => {
		let seen: { url: string; init?: RequestInit } | null = null;
		const fetcher = async (url: string, init?: RequestInit): Promise<Response> => {
			seen = { url, init };
			return new Response(JSON.stringify([{ code: 'LR-2026-000007', created_at: '2026-12-20T15:00:00Z' }]), { status: 200 });
		};
		const result = await submitClaim(claimPayload(valid()), { url: 'https://x.supabase.co/', publishableKey: 'sb_publishable_x' }, fetcher);
		expect(result).toMatchObject({ ok: true, receipt: { code: 'LR-2026-000007' } });
		expect(seen!.url).toBe('https://x.supabase.co/rest/v1/rpc/submit_complaint');
		expect(seen!.init?.method).toBe('POST');
		expect((seen!.init?.headers as Record<string, string>).apikey).toBe('sb_publishable_x');
		expect(Object.keys(JSON.parse(String(seen!.init?.body)))).toEqual(['p']);
	});

	it('muestra el mensaje del servidor y tolera fallos de red', async () => {
		const server = async (): Promise<Response> => new Response(JSON.stringify({ code: '54000', message: 'Demasiadas hojas.' }), { status: 429 });
		const target = { url: 'https://x.supabase.co', publishableKey: 'k' };
		expect(await submitClaim(claimPayload(valid()), target, server)).toEqual({ ok: false, message: 'Demasiadas hojas.' });
		const down = async (): Promise<Response> => {
			throw new TypeError('network');
		};
		expect((await submitClaim(claimPayload(valid()), target, down)).ok).toBe(false);
	});
});

describe('libro de reclamaciones · constancia', () => {
	it('la fecha oficial se muestra en hora de Lima', () => {
		expect(limaDateTime('2026-12-20T15:00:00Z')).toBe('20/12/2026 10:00:00');
		expect(limaDateTime('2026-12-21T03:30:00Z')).toBe('20/12/2026 22:30:00');
	});

	it('el texto incluye hoja, proveedor, consumidor, reclamo y plazo', () => {
		const text = claimMessage(
			claimPayload({ ...valid(), amount: '45.50' }).p,
			{ code: 'LR-2026-000001', createdAt: '2026-12-20T15:00:00Z' },
			{ tradeName: 'Expresiones Eternas', legalName: '', ruc: '', address: '', email: '', whatsapp: '', city: '' }
		);
		expect(text).toContain('N° de hoja: LR-2026-000001');
		expect(text).toContain('20/12/2026 10:00:00');
		expect(text).not.toContain('RUC');
		expect(text).toContain('DNI: 12345678');
		expect(text).toContain('Monto reclamado: S/ 45.50');
		expect(text).toContain('15 días hábiles');
		expect(text).not.toContain('Menor de edad');
	});
});
