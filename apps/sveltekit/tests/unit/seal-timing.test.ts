import { expect, it } from 'vitest';
import { STORE_INTRO_MS, SEAL_TOTAL_MS } from '../../src/lib/components/seal-timing.ts';

it('la vuelta y la salida del sello de la tienda suman 1 s', () => {
	expect(SEAL_TOTAL_MS).toBe(1000);
	expect(STORE_INTRO_MS + 400 + 200).toBe(SEAL_TOTAL_MS);
});
