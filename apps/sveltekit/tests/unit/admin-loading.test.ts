import { describe, expect, it } from 'vitest';
import { chooseExit, exitDuration, LOADING_SEEN_KEY } from '../../src/lib/admin/loading.ts';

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
	it('las siguientes veces es un fundido corto', () => {
		const s = memory({ [LOADING_SEEN_KEY]: '1' });
		expect(chooseExit(s, false)).toBe('short');
		expect(exitDuration('short')).toBe(200);
	});
	it('con movimiento reducido es siempre fundido de 200 ms y no marca la sesión', () => {
		const s = memory();
		expect(chooseExit(s, true)).toBe('reduced');
		expect(s.data[LOADING_SEEN_KEY]).toBeUndefined();
		expect(exitDuration('reduced')).toBe(200);
	});
	it('sin sessionStorage utilizable cae al fundido corto', () => {
		const roto = {
			getItem: () => {
				throw new Error('x');
			},
			setItem: () => {}
		};
		expect(chooseExit(roto, false)).toBe('short');
		expect(chooseExit(null, false)).toBe('full');
	});
});
