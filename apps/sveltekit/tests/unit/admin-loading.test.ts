import { describe, expect, it } from 'vitest';
import { chooseExit, exitDuration, INTRO_MIN_MS, LOADING_MAX_TOTAL_MS, LOADING_SEEN_KEY } from '../../src/lib/admin/loading.ts';

function memory(initial: Record<string, string> = {}) {
	const data = { ...initial };
	return {
		data,
		getItem: (k: string) => data[k] ?? null,
		setItem: (k: string, v: string) => void (data[k] = v)
	};
}

describe('salida de la pantalla de carga del admin', () => {
	it('la primera vez es completa y marca la sesión', () => {
		const s = memory();
		expect(chooseExit(s, false)).toBe('full');
		expect(s.data[LOADING_SEEN_KEY]).toBe('1');
		expect(exitDuration('full')).toBe(1020);
	});
	it('al recargar en la misma sesión es un fundido corto', () => {
		const s = memory({ [LOADING_SEEN_KEY]: '1' });
		expect(chooseExit(s, false)).toBe('short');
		expect(exitDuration('short')).toBe(200);
	});
	it('con movimiento reducido también se ve el sello completo (salida suave por CSS)', () => {
		const s = memory();
		expect(chooseExit(s, true)).toBe('full');
		expect(exitDuration('reduced')).toBe(200);
	});
	it('sin sessionStorage utilizable cae al fundido corto', () => {
		const roto = {
			getItem: () => null,
			setItem: () => {
				throw new Error('x');
			}
		};
		expect(chooseExit(roto, false)).toBe('short');
		expect(chooseExit(null, false)).toBe('full');
	});
	it('la precarga completa (anillo + salida) dura menos de 2,5 s', () => {
		expect(INTRO_MIN_MS + exitDuration('full')).toBeLessThanOrEqual(LOADING_MAX_TOTAL_MS);
		expect(LOADING_MAX_TOTAL_MS).toBeLessThan(2500);
	});
});
