import { describe, expect, it, vi } from 'vitest';
import { fetchAvailability } from '#lib/catalog/api.ts';
import { createLimiter } from '#lib/checkout/consent.ts';
import { DeliverySchedule, capacityFromAvailability, CALENDAR_SPAN_DAYS } from '#lib/checkout/schedule.ts';
import { checkSupabaseConfig, isServiceRoleOrSecretKey } from '#lib/config/supabase.ts';
import { openExternal } from '#lib/ui/external.ts';
import { saveFamily, type AdminDb } from '#lib/admin/data.ts';
import {
	assertValidUpload,
	decodeImage,
	heicDimensions,
	imageAccept,
	imageContentType,
	isHeicBytes,
	isHeicFile,
	maximumImageBytes,
	maximumImagePixels,
	thumbnailQuality
} from '#lib/admin/images.ts';
import { suggestedEnd } from '#lib/admin/schedule.ts';

function jwt(role: string): string {
	const part = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
	return `${part({ alg: 'HS256' })}.${part({ role })}.firma`;
}

describe('openExternal (WhatsApp)', () => {
	it('abre sin la característica noopener (que obliga a devolver null) y anula opener', () => {
		const popup = { opener: 'ventana' as unknown };
		const open = vi.fn(() => popup);
		vi.stubGlobal('window', { open });
		expect(openExternal('https://wa.me/51999?text=x')).toBe(true);
		expect(open).toHaveBeenCalledWith('https://wa.me/51999?text=x', '_blank');
		expect(popup.opener).toBeNull();
		vi.unstubAllGlobals();
	});
	it('solo es bloqueo si window.open devuelve null', () => {
		vi.stubGlobal('window', { open: () => null });
		expect(openExternal('https://wa.me/1')).toBe(false);
		vi.unstubAllGlobals();
	});
});

describe('calendario de entrega', () => {
	it('se puede elegir hasta 365 días desde hoy aunque horizonDays sea 120', () => {
		const now = new Date('2026-12-16T15:00:00-05:00');
		const schedule = new DeliverySchedule(capacityFromAvailability({ horizonDays: 120 }), () => now);
		expect(CALENDAR_SPAN_DAYS).toBe(365);
		const days = [1, 2, 3, 4, 5, 6, 7];
		const far = new Date(now.getTime() + 300 * 86_400_000);
		const date = far.toISOString().slice(0, 10) as never;
		const weekdaysOk = days.some((day) => schedule.weekdays('shalom').includes(day));
		expect(weekdaysOk).toBe(true);
		// Entre los días 121 y 365 hay fechas válidas para Shalom.
		let found = false;
		for (let offset = 121; offset <= 365 && !found; offset += 1) {
			const candidate = new Date(now.getTime() + offset * 86_400_000).toISOString().slice(0, 10) as never;
			found = schedule.isSelectable('shalom', candidate);
		}
		expect(found).toBe(true);
		void date;
		// Más allá de 365 días no.
		const beyond = new Date(now.getTime() + 380 * 86_400_000).toISOString().slice(0, 10) as never;
		expect(schedule.isSelectable('shalom', beyond)).toBe(false);
	});
});

describe('disponibilidad pública', () => {
	it('se lee de availability y se quitan las reservas internas', async () => {
		const fetcher = vi.fn(async () =>
			new Response(JSON.stringify([{ data: { horizonDays: 30, reservedPointsByDate: { '2026-01-01': 4 } } }]), { status: 200 })
		);
		const data = await fetchAvailability({ url: 'https://x.supabase.co/', publishableKey: 'k' }, fetcher as never);
		expect(data).toEqual({ horizonDays: 30 });
		expect(String((fetcher.mock.calls[0] as unknown[])[0])).toBe('https://x.supabase.co/rest/v1/availability?id=eq.public&select=data&apikey=k');
	});
});

describe('límites de frecuencia de los mapas', () => {
	it('recentrar: 2 cada 2 s; zoom: 6 cada 2 s', () => {
		let now = 0;
		const recenter = createLimiter(2, 2000, () => now);
		const zoom = createLimiter(6, 2000, () => now);
		expect([recenter(), recenter(), recenter()]).toEqual([true, true, false]);
		expect(Array.from({ length: 7 }, () => zoom())).toEqual([true, true, true, true, true, true, false]);
		now = 2001;
		expect(recenter()).toBe(true);
		expect(zoom()).toBe(true);
	});
});

describe('clave privada puesta como pública', () => {
	it('rechaza sb_secret_, service_role y JWT con rol service_role', () => {
		expect(isServiceRoleOrSecretKey('sb_secret_abc')).toBe(true);
		expect(isServiceRoleOrSecretKey('sbp_abc')).toBe(true);
		expect(isServiceRoleOrSecretKey(jwt('service_role'))).toBe(true);
		expect(isServiceRoleOrSecretKey(jwt('supabase_admin'))).toBe(true);
		expect(isServiceRoleOrSecretKey(jwt('anon'))).toBe(false);
		expect(isServiceRoleOrSecretKey('sb_publishable_abc')).toBe(false);
		expect(isServiceRoleOrSecretKey('')).toBe(false);
	});
	it('mensajes del original', () => {
		expect(checkSupabaseConfig('https://x.supabase.co', 'sb_publishable_abc')).toEqual({ ok: true });
		const blocked = checkSupabaseConfig('https://x.supabase.co', 'sb_secret_abc');
		expect(blocked).toMatchObject({ ok: false });
		expect((blocked as { message: string }).message).toContain('Bloqueado por seguridad');
		expect(checkSupabaseConfig('', 'k')).toMatchObject({ ok: false });
		expect((checkSupabaseConfig('http://x', 'k') as { message: string }).message).toContain('no es válida');
	});
});

describe('fotos', () => {
	it('límite de 30 MB y acepta HEIC/HEIF', () => {
		expect(maximumImageBytes).toBe(30 * 1024 * 1024);
		expect(maximumImagePixels).toBe(60_000_000);
		expect(thumbnailQuality).toBe(0.82);
		expect(() => assertValidUpload({ size: maximumImageBytes + 1, type: 'image/jpeg', name: 'a.jpg' })).toThrow('La imagen no puede superar 30 MB.');
		expect(assertValidUpload({ size: 20 * 1024 * 1024, type: '', name: 'IMG_3198.HEIC' })).toBe('image/heic');
		expect(imageContentType('a.heif')).toBe('image/heif');
		expect(imageAccept).toContain('.heic');
		expect(imageAccept).toContain('.heif');
	});
	it('detecta HEIC por tipo, extensión o cabecera y lee su tamaño', () => {
		expect(isHeicFile({ type: 'image/heic', name: 'x' })).toBe(true);
		expect(isHeicFile({ type: '', name: 'x.HEIC' })).toBe(true);
		const box = new Uint8Array(64);
		box.set([0, 0, 0, 24], 0);
		box.set(new TextEncoder().encode('ftypheic'), 4);
		expect(isHeicBytes(box)).toBe(true);
		expect(isHeicFile({ type: '', name: 'x' }, box)).toBe(true);
		expect(isHeicBytes(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]))).toBe(false);
		const ispe = new Uint8Array(40);
		const view = new DataView(ispe.buffer);
		ispe.set(new TextEncoder().encode('ispe'), 4);
		view.setUint32(12, 6048);
		view.setUint32(16, 8064);
		expect(heicDimensions(ispe)).toEqual({ width: 6048, height: 8064 });
		expect(6048 * 8064).toBeLessThan(maximumImagePixels);
	});
	it('mensajes del original al decodificar', async () => {
		const original = globalThis.createImageBitmap;
		const set = (value: unknown) => ((globalThis as { createImageBitmap: unknown }).createImageBitmap = value);
		try {
			set(() => Promise.reject(new Error('x')));
			await expect(decodeImage(new Blob(['a']), false)).rejects.toThrow('No se pudo leer la imagen seleccionada.');
			set(() => Promise.resolve({ width: 0, height: 10, close() {} }));
			await expect(decodeImage(new Blob(['a']), false)).rejects.toThrow('La imagen no tiene dimensiones válidas.');
			set(() => Promise.resolve({ width: 9000, height: 9000, close() {} }));
			await expect(decodeImage(new Blob(['a']), false)).rejects.toThrow('60 megapíxeles');
			let received: unknown;
			set((_: unknown, options: unknown) => {
				received = options;
				return Promise.resolve({ width: 6048, height: 8064, close() {} });
			});
			await expect(decodeImage(new Blob(['a']), false)).resolves.toMatchObject({ width: 6048 });
			expect(received).toMatchObject({ imageOrientation: 'from-image', colorSpaceConversion: 'default' });
		} finally {
			set(original);
		}
	});
});

describe('guardado con reintentos', () => {
	const payload = { id: 'p', isNew: false } as never;
	const db = (codes: (string | null)[]) => {
		const calls: string[] = [];
		const client = {
			rpc: async () => {
				const code = codes[calls.length] ?? null;
				calls.push(code ?? 'ok');
				return code === null ? { data: [{ id: '1', slug: 'p', updated_at: 't' }], error: null } : { data: null, error: { code, message: 'x' } };
			}
		} as unknown as AdminDb;
		return { client, calls };
	};
	const sleep = vi.fn(async () => undefined);
	it('reintenta ante 40P01 y 55P03 hasta 3 intentos', async () => {
		const first = db(['40P01', '55P03', null]);
		await expect(saveFamily(first.client, payload, sleep)).resolves.toMatchObject({ slug: 'p' });
		expect(first.calls).toHaveLength(3);
		expect(sleep.mock.calls.map((call) => (call as unknown[])[0])).toEqual([120, 240]);
		const third = db(['40P01', '40P01', '40P01']);
		await expect(saveFamily(third.client, payload, sleep)).rejects.toThrow();
		expect(third.calls).toHaveLength(3);
	});
	it('40001 sigue siendo conflicto sin reintento', async () => {
		const conflict = db(['40001', null]);
		await expect(saveFamily(conflict.client, payload, sleep)).rejects.toMatchObject({ kind: 'conflict' });
		expect(conflict.calls).toHaveLength(1);
	});
});

describe('selector de horario', () => {
	it('fin propuesto = inicio + 60 min, sin pasar de 23:59', () => {
		expect(suggestedEnd(9 * 60)).toBe(10 * 60);
		expect(suggestedEnd(23 * 60 + 30)).toBe(1439);
	});
});
