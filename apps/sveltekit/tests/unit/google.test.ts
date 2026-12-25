import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { cookiesBlocks, LEGAL_POLICY_VERSION, privacyIntro } from '../../src/lib/legal/docs';
import { LEGAL_POLICY_VERSION as checkoutVersion } from '../../src/lib/checkout/draft';
import { loadGoogle, stopGoogle, validGoogleId } from '../../src/lib/metrics/google';

type Win = Window & { dataLayer?: IArguments[] } & Record<string, unknown>;
function fake() {
	const scripts: { id: string; src: string; async: boolean }[] = [];
	const erased: string[] = [];
	const doc = {
		getElementById: (id: string) => scripts.find((s) => s.id === id) ?? null,
		createElement: () => ({ id: '', src: '', async: false }),
		head: { appendChild: (el: { id: string; src: string; async: boolean }) => scripts.push(el) },
		get cookie() {
			return '_ga=1; _ga_ABC123DEF4=2; carrito=3';
		},
		set cookie(value: string) {
			erased.push(value);
		}
	};
	const win = { location: { hostname: 'tienda.test' } } as unknown as Win;
	return { doc: doc as unknown as Document, scripts, erased, win, orders: () => (win.dataLayer ?? []).map((item) => [...(item as unknown as unknown[])]) };
}

describe('Google Analytics', () => {
	it('valida el ID de medición', () => {
		expect(validGoogleId(' g-abc123def4 ')).toBe('G-ABC123DEF4');
		for (const bad of ['', 'UA-1234-5', 'G-', 'G-AB', '"><script>', undefined, 42]) expect(validGoogleId(bad)).toBeNull();
	});
	it('carga el script oficial una vez, sin publicidad y con el objeto que Google espera', () => {
		const { doc, scripts, win, orders } = fake();
		expect(loadGoogle('G-ABC123DEF4', doc, win as never)).toBe(true);
		expect(loadGoogle('G-ABC123DEF4', doc, win as never)).toBe(true);
		expect(scripts.map((s) => s.src)).toEqual(['https://www.googletagmanager.com/gtag/js?id=G-ABC123DEF4']);
		expect(Object.prototype.toString.call(win.dataLayer![0])).toBe('[object Arguments]');
		expect(orders()[0]).toEqual(['consent', 'default', { ad_storage: 'denied', ad_user_data: 'denied', ad_personalization: 'denied', analytics_storage: 'granted' }]);
		expect(orders()[2]).toEqual(['config', 'G-ABC123DEF4', { allow_google_signals: false, allow_ad_personalization_signals: false }]);
		expect(loadGoogle('<script>', doc, win as never)).toBe(false);
	});
	it('al retirar el permiso deja de enviar y borra solo sus cookies', () => {
		const { doc, erased, win, orders } = fake();
		loadGoogle('G-ABC123DEF4', doc, win as never);
		stopGoogle('G-ABC123DEF4', doc, win as never);
		expect(win['ga-disable-G-ABC123DEF4']).toBe(true);
		expect(orders().at(-1)).toEqual(['consent', 'update', { analytics_storage: 'denied' }]);
		expect(new Set(erased.map((text) => text.split('=')[0]))).toEqual(new Set(['_ga', '_ga_ABC123DEF4']));
	});
	it('las políticas lo cuentan y la compra registra la misma versión', () => {
		expect(cookiesBlocks.map((block) => block.body).join()).toContain('Google Analytics');
		expect(privacyIntro.map((block) => block.body).join()).toContain('Google LLC');
		expect(checkoutVersion).toBe(LEGAL_POLICY_VERSION);
	});
	it('ningún enlace lleva los datos del cliente: la analítica lee los enlaces que se tocan', () => {
		expect(readFileSync('src/lib/components/checkout/Gracias.svelte', 'utf8')).not.toMatch(/href=\{whatsappUrl\}/);
	});
});
