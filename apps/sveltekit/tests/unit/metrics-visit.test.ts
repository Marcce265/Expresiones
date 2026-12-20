import { describe, expect, it } from 'vitest';
import { PublicMetrics, deviceKind, visitSourceKey } from '../../src/lib/metrics';

function memoryStore() {
	const data = new Map<string, string>();
	return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}

function setup(session = memoryStore()) {
	const calls: { event: string; key: string }[] = [];
	let clock = 1_000_000;
	const metrics = new PublicMetrics({
		config: { url: 'https://p.supabase.co', publishableKey: 'k' },
		now: () => clock,
		session,
		fetcher: async (_url, init) => {
			const body = JSON.parse(String(init?.body)) as { p_event: string; p_key: string };
			calls.push({ event: body.p_event, key: body.p_key });
			return new Response(null, { status: 204 });
		},
	});
	return { metrics, calls, session, advance: (ms: number) => (clock += ms) };
}

describe('visita, origen y dispositivo', () => {
	it('dispositivo según el ancho', () => {
		expect(deviceKind(375)).toBe('celular');
		expect(deviceKind(767)).toBe('celular');
		expect(deviceKind(768)).toBe('tableta');
		expect(deviceKind(1099)).toBe('tableta');
		expect(deviceKind(1100)).toBe('computadora');
	});

	it('origen: solo el dominio externo, sin ruta; utm_source manda; interno o vacío = directo', () => {
		const host = 'expresiones.pe';
		expect(visitSourceKey({ referrer: 'https://l.instagram.com/?u=https%3A%2F%2Fx&e=abc', host })).toBe('l.instagram.com');
		expect(visitSourceKey({ referrer: 'https://www.google.com.pe/search?q=cintas', host })).toBe('google.com.pe');
		expect(visitSourceKey({ referrer: 'https://www.expresiones.pe/catalogo?x=1', host })).toBe('');
		expect(visitSourceKey({ referrer: '', host })).toBe('');
		expect(visitSourceKey({ referrer: 'android-app://com.google.android.gm', host })).toBe('');
		expect(visitSourceKey({ referrer: 'no es una url', host })).toBe('');
		expect(visitSourceKey({ referrer: 'https://facebook.com/x', search: '?utm_source=TikTok&utm_medium=bio', host })).toBe('tiktok');
		expect(visitSourceKey({ search: '?utm_source=<script>', host })).toBe('script');
	});

	it('envía visita, origen y dispositivo una sola vez por sesión', () => {
		const { metrics, calls, session } = setup();
		metrics.recordVisit({ referrer: 'https://l.instagram.com/?u=1', host: 'expresiones.pe', width: 390 });
		expect(calls).toEqual([
			{ event: 'visit', key: '' },
			{ event: 'visit_source', key: 'l.instagram.com' },
			{ event: 'visit_device', key: 'celular' },
		]);
		metrics.recordVisit({ width: 390 });
		expect(calls).toHaveLength(3);
		// Otra instancia (recarga de la misma pestaña) comparte la marca de sesión.
		const again = setup(session);
		again.metrics.recordVisit({ width: 1280 });
		expect(again.calls).toHaveLength(0);
	});

	it('visita directa: envía la clave de origen vacía (la base la guarda como «directo»)', () => {
		const { metrics, calls } = setup();
		metrics.recordVisit({ referrer: '', host: 'expresiones.pe', width: 1280 });
		expect(calls[1]).toEqual({ event: 'visit_source', key: '' });
		expect(calls[2]).toEqual({ event: 'visit_device', key: 'computadora' });
	});
});

describe('categoría, búsqueda, carrito y coordinación', () => {
	it('categoría: una vez por sesión y categoría; descarta claves inválidas', () => {
		const { metrics, calls } = setup();
		metrics.recordCategoryView('korean_paper');
		metrics.recordCategoryView('korean_paper');
		metrics.recordCategoryView('materials');
		metrics.recordCategoryView('Mal-Nombre');
		metrics.recordCategoryView('x');
		expect(calls).toEqual([
			{ event: 'category_view', key: 'korean_paper' },
			{ event: 'category_view', key: 'materials' },
		]);
	});

	it('búsqueda: normalizada, una vez por término y sin datos personales', () => {
		const { metrics, calls } = setup();
		metrics.recordSearch('  Cinta Roja ');
		metrics.recordSearch('cinta roja');
		metrics.recordSearch('mi correo es a@b.com');
		metrics.recordSearch('987654321');
		metrics.recordSearch('x');
		expect(calls).toEqual([{ event: 'search', key: 'cinta roja' }]);
	});

	it('carrito abierto e inicio de coordinación: una vez por sesión, clave vacía', () => {
		const { metrics, calls } = setup();
		metrics.recordCartView();
		metrics.recordCartView();
		metrics.recordCheckoutStart();
		metrics.recordCheckoutStart();
		expect(calls).toEqual([
			{ event: 'cart_view', key: '' },
			{ event: 'checkout_start', key: '' },
		]);
	});

	it('sin sessionStorage usable igual cuenta una vez en memoria y no rompe', () => {
		const broken = {
			getItem: () => {
				throw new Error('bloqueado');
			},
			setItem: () => {
				throw new Error('bloqueado');
			},
		};
		const { metrics, calls } = setup(broken as never);
		metrics.recordCartView();
		metrics.recordCartView();
		expect(calls).toHaveLength(1);
	});

	it('respeta el tope de 15 llamadas por minuto', () => {
		const { metrics, calls, advance } = setup();
		for (let i = 0; i < 20; i += 1) metrics.recordSearch(`termino ${String.fromCharCode(97 + i)}`);
		expect(calls).toHaveLength(15);
		advance(60_000);
		metrics.recordSearch('otro termino');
		expect(calls).toHaveLength(16);
	});
});
