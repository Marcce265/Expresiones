import { describe, expect, it } from 'vitest';
import { SEAL_EXIT_MS, SEAL_MAX_MS, SEAL_MIN_MS, SEAL_TOTAL_LIMIT_MS } from '../../src/lib/components/seal-timing.ts';

describe('precarga del sello', () => {
	it('dura menos de 2,5 s en total, también si el catálogo tarda', () => {
		expect(SEAL_TOTAL_LIMIT_MS).toBeLessThan(2500);
		expect(SEAL_MIN_MS + SEAL_EXIT_MS).toBeLessThanOrEqual(SEAL_TOTAL_LIMIT_MS);
		expect(SEAL_MAX_MS + SEAL_EXIT_MS).toBeLessThanOrEqual(SEAL_TOTAL_LIMIT_MS);
		expect(SEAL_MAX_MS).toBeGreaterThanOrEqual(SEAL_MIN_MS);
	});
});
