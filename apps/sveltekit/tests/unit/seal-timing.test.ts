import { expect, it } from 'vitest';
import { STORE_INTRO_MS, SEAL_TOTAL_MS } from '../../src/lib/components/seal-timing.ts';

it('la vuelta y la salida del sello de la tienda suman 2,5 s', () => {
	expect(SEAL_TOTAL_MS).toBe(2500);
	expect(STORE_INTRO_MS + 600 + 220).toBe(SEAL_TOTAL_MS);
});
