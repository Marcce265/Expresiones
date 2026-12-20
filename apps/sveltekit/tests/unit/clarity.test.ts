import { describe, expect, it } from 'vitest';
import {
	ANALYTICS_CONSENT_KEY,
	ANALYTICS_CONSENT_VERSION,
	isAdminPath,
	loadClarity,
	readAnalyticsConsent,
	resolveClarityId,
	saveAnalyticsConsent,
	setClarityConsent,
	validClarityId,
} from '../../src/lib/metrics/clarity';

function store() {
	const data = new Map<string, string>();
	return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v), data };
}

describe('Clarity: ID y elección', () => {
	it('valida el ID del proyecto', () => {
		expect(validClarityId('abc123xyz9')).toBe('abc123xyz9');
		expect(validClarityId('  abc123xyz9 ')).toBe('abc123xyz9');
		for (const bad of ['', 'abc', 'a b c d e f g', 'https://x.y/z', '"><script>', undefined, null, 42]) expect(validClarityId(bad)).toBeNull();
	});

	it('detecta las rutas del panel', () => {
		expect(isAdminPath('/admin')).toBe(true);
		expect(isAdminPath('/admin/catalogo')).toBe(true);
		expect(isAdminPath('/administrar')).toBe(false);
		expect(isAdminPath('/catalogo')).toBe(false);
	});

	it('guarda la elección con versión y la lee; versión vieja o dañada = sin elegir', () => {
		const s = store();
		expect(readAnalyticsConsent(s)).toBeNull();
		saveAnalyticsConsent(s, 'accepted', new Date('2026-12-20T10:00:00Z'));
		expect(readAnalyticsConsent(s)).toEqual({ choice: 'accepted', version: ANALYTICS_CONSENT_VERSION, at: '2026-12-20T10:00:00.000Z' });
		saveAnalyticsConsent(s, 'necessary');
		expect(readAnalyticsConsent(s)?.choice).toBe('necessary');
		s.setItem(ANALYTICS_CONSENT_KEY, JSON.stringify({ choice: 'accepted', version: 0, at: '' }));
		expect(readAnalyticsConsent(s)).toBeNull();
		s.setItem(ANALYTICS_CONSENT_KEY, '{no es json');
		expect(readAnalyticsConsent(s)).toBeNull();
		s.setItem(ANALYTICS_CONSENT_KEY, JSON.stringify({ choice: 'otra', version: ANALYTICS_CONSENT_VERSION }));
		expect(readAnalyticsConsent(s)).toBeNull();
	});

	it('el ID de pruebas solo vale en navegadores automatizados y sin ID configurado', () => {
		const win = (webdriver: boolean, id?: string) => ({ navigator: { webdriver }, __CLARITY_TEST_ID__: id }) as never;
		expect(resolveClarityId('realid1234', win(false, 'falso12345'))).toBe('realid1234');
		expect(resolveClarityId(null, win(false, 'falso12345'))).toBeNull();
		expect(resolveClarityId(null, win(true, 'falso12345'))).toBe('falso12345');
		expect(resolveClarityId(null, win(true, '<x>'))).toBeNull();
		expect(resolveClarityId(null, win(true))).toBeNull();
	});
});

function fakeDom() {
	const appended: { id: string; src: string; async: boolean }[] = [];
	const doc = {
		getElementById: (id: string) => appended.find((s) => s.id === id) ?? null,
		createElement: () => ({ id: '', src: '', async: false }),
		head: { appendChild: (el: { id: string; src: string; async: boolean }) => appended.push(el) },
		documentElement: { appendChild: () => undefined },
	};
	return { doc: doc as unknown as Document, appended, win: {} as Window & { clarity?: never } };
}

describe('Clarity: carga', () => {
	it('inyecta el script oficial una sola vez y avisa el consentimiento (analítica sí, publicidad no)', () => {
		const { doc, appended, win } = fakeDom();
		expect(loadClarity('abc123xyz9', doc, win as never)).toBe(true);
		expect(loadClarity('abc123xyz9', doc, win as never)).toBe(true);
		expect(appended).toHaveLength(1);
		expect(appended[0]!.src).toBe('https://www.clarity.ms/tag/abc123xyz9');
		expect(appended[0]!.async).toBe(true);
		const queue = (win as unknown as { clarity: { q: unknown[][] } }).clarity.q;
		expect(queue[0]).toEqual(['consentv2', { ad_Storage: 'denied', analytics_Storage: 'granted' }]);
	});

	it('no carga con un ID inválido', () => {
		const { doc, appended, win } = fakeDom();
		expect(loadClarity('<script>', doc, win as never)).toBe(false);
		expect(appended).toHaveLength(0);
	});

	it('retirar el permiso avisa a Clarity solo si ya está cargado', () => {
		const calls: unknown[][] = [];
		setClarityConsent(false, {} as never);
		setClarityConsent(false, { clarity: (...a: unknown[]) => calls.push(a) } as never);
		expect(calls).toEqual([['consentv2', { ad_Storage: 'denied', analytics_Storage: 'denied' }]]);
	});
});
