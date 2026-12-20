import { describe, expect, it } from 'vitest';
import { PublicMetrics, sanitizeSearchTerm } from '../../src/lib/metrics';

function setup(options: { fail?: boolean } = {}) {
	const calls: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = [];
	let clock = 1_000_000;
	const metrics = new PublicMetrics({
		config: { url: 'https://p.supabase.co/', publishableKey: 'clave-publica' },
		now: () => clock,
		fetcher: async (url, init) => {
			calls.push({
				url,
				body: JSON.parse(String(init?.body)) as Record<string, unknown>,
				headers: init?.headers as Record<string, string>,
			});
			if (options.fail) throw new Error('sin red');
			return new Response(null, { status: 204 });
		},
	});
	return { metrics, calls, advance: (ms: number) => (clock += ms) };
}

describe('métricas públicas', () => {
	it('registra la vista de un producto una sola vez por visita', () => {
		const { metrics, calls } = setup();
		metrics.recordProductView('limpiapipas-premium-8mm');
		metrics.recordProductView('limpiapipas-premium-8mm');
		expect(calls.map((call) => call.url)).toEqual([
			'https://p.supabase.co/rest/v1/rpc/record_product_popularity',
			'https://p.supabase.co/rest/v1/rpc/record_commerce_event',
			'https://p.supabase.co/rest/v1/rpc/record_commerce_event',
		]);
		expect(calls[0]!.body).toEqual({ p_product_slug: 'limpiapipas-premium-8mm', p_action: 'view', p_quantity: 1 });
		expect(calls[1]!.body).toEqual({ p_event: 'product_view', p_key: 'limpiapipas-premium-8mm' });
		// Paso del embudo: una sola vez por sesión, aunque se vean varios productos.
		expect(calls[2]!.body).toEqual({ p_event: 'funnel_view', p_key: '' });
		metrics.recordProductView('coronitas-decorativas');
		expect(calls.filter((call) => (call.body as { p_event?: string }).p_event === 'funnel_view')).toHaveLength(1);
		expect(calls[0]!.headers.apikey).toBe('clave-publica');
	});

	it('registra lo añadido (acción `add` de la base) y no repite antes de 20 s', () => {
		const { metrics, calls, advance } = setup();
		metrics.recordProductAdded('coronitas-decorativas', 2);
		metrics.recordProductAdded('coronitas-decorativas', 1);
		expect(calls).toHaveLength(3);
		expect(calls[0]!.body).toEqual({ p_product_slug: 'coronitas-decorativas', p_action: 'add', p_quantity: 2 });
		expect(calls[1]!.body).toEqual({ p_event: 'product_added', p_key: 'coronitas-decorativas' });
		expect(calls[2]!.body).toEqual({ p_event: 'funnel_add', p_key: '' });
		advance(20_000);
		metrics.recordProductAdded('coronitas-decorativas', 1);
		expect(calls).toHaveLength(5);
	});

	it('descarta slugs inválidos y cantidades no positivas', () => {
		const { metrics, calls } = setup();
		metrics.recordProductView('../etc/passwd');
		metrics.recordProductAdded('ok-slug', 0);
		metrics.recordProductAdded('MAL SLUG', 1);
		expect(calls).toHaveLength(0);
	});

	it('búsqueda sin resultados: una vez por consulta, normalizada y sin datos personales', () => {
		const { metrics, calls } = setup();
		metrics.recordZeroResultSearch('  Tul Dorado ');
		metrics.recordZeroResultSearch('tul dorado');
		metrics.recordZeroResultSearch('a');
		metrics.recordZeroResultSearch('mi correo es ana@mail.com');
		metrics.recordZeroResultSearch('987654321');
		expect(calls).toHaveLength(1);
		expect(calls[0]!.body).toEqual({ p_event: 'zero_result_search', p_key: 'tul dorado' });
	});

	it('limita a 15 llamadas por minuto', () => {
		const { metrics, calls, advance } = setup();
		for (let index = 0; index < 20; index += 1) metrics.recordZeroResultSearch(`busqueda ${'x'.repeat(index + 1)}`);
		expect(calls).toHaveLength(15);
		advance(60_000);
		metrics.recordZeroResultSearch('otra busqueda');
		expect(calls).toHaveLength(16);
	});

	it('un fallo de red nunca llega a la tienda', async () => {
		const { metrics, calls } = setup({ fail: true });
		expect(() => {
			metrics.recordProductView('limpiapipas-premium-8mm');
			metrics.recordProductAdded('limpiapipas-premium-8mm', 1);
			metrics.recordZeroResultSearch('nada');
		}).not.toThrow();
		await Promise.resolve();
		expect(calls.length).toBeGreaterThan(0);
	});
});

describe('filtro de privacidad de búsquedas', () => {
	it('conserva términos útiles y recorta a 48 caracteres', () => {
		expect(sanitizeSearchTerm('Limpiapipas ROSA #12')).toBe('limpiapipas rosa #12');
		expect(sanitizeSearchTerm('x'.repeat(100))).toHaveLength(48);
	});
	it('descarta teléfonos, correos, enlaces y direcciones', () => {
		for (const text of ['956 744 914', 'a@b.com', 'https://x.com', 'www.algo.pe', 'mi dni 12345678', 'av. lima 123', 'llama al celular']) {
			expect(sanitizeSearchTerm(text), text).toBeNull();
		}
	});
});
