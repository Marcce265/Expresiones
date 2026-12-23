import { describe, expect, it } from 'vitest';
import { chooseExit, EXIT_FULL_MS, EXIT_SHORT_MS, INTRO_MIN_MS, LOADING_SEEN_KEY } from '../../src/lib/admin/loading.ts';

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
		expect(EXIT_FULL_MS).toBe(1020);
	});
	it('al recargar en la misma sesión es un fundido corto', () => {
		const s = memory({ [LOADING_SEEN_KEY]: '1' });
		expect(chooseExit(s, false)).toBe('short');
		expect(EXIT_SHORT_MS).toBe(200);
	});
	it('permite volver a ver el sello completo con el parámetro de carga', () => {
		const s = memory({ [LOADING_SEEN_KEY]: '1' });
		expect(chooseExit(s, true)).toBe('full');
	});
	it('sin sessionStorage utilizable mantiene la duración completa', () => {
		const roto = {
			getItem: () => null,
			setItem: () => {
				throw new Error('x');
			}
		};
		expect(chooseExit(roto, false)).toBe('full');
		expect(chooseExit(null, false)).toBe('full');
	});
	it('la precarga completa (anillo + salida) dura 2,5 s', () => {
		expect(INTRO_MIN_MS + EXIT_FULL_MS).toBe(2500);
	});
});
