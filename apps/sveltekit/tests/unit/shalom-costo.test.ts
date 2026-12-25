import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { quoteAmounts, type ResolvedQuoteLine } from '../../src/lib/domain/pricing.ts';
import { defaultShalomCost, shalomCostCents, shalomCostFrom } from '../../src/lib/domain/shipping.ts';
import { deliveryViewFrom, setClosure, setShalomCost, setShifts, toggleWeekday, validateShalomCost } from '../../src/lib/admin/schedule.ts';

const lines = (quantity: number) => [{ line: { quantity }, totalCents: 1000 }] as unknown as ResolvedQuoteLine[];
const base = { timezone: 'America/Lima', deliveryWeekdays: { pickup: [3], shalom: [1, 6] }, pickupTimeSlots: ['12:00 - 13:00'], overridesByDate: { '2026-12-31': { isClosed: true } } };

describe('transporte de Shalom', () => {
	it('sin monto guardado cobra lo de siempre: S/ 5, y S/ 7 desde 100 unidades', () => {
		expect(shalomCostFrom(null)).toEqual(defaultShalomCost);
		expect(shalomCostFrom(base)).toEqual({ cents: 500, bulkCents: 700, bulkFrom: 100 });
		expect(quoteAmounts(lines(99), 'shalom').transportAndPackingCents).toBe(500);
		expect(quoteAmounts(lines(100), 'shalom').transportAndPackingCents).toBe(700);
	});

	it('con un monto guardado cambia el total; el recojo sigue gratis', () => {
		const cost = shalomCostFrom({ shalomCost: { price: 8.5, bulkPrice: 12, bulkFrom: 50 } });
		expect(quoteAmounts(lines(49), 'shalom', cost)).toEqual({ subtotalCents: 1000, transportAndPackingCents: 850, totalCents: 1850 });
		expect(quoteAmounts(lines(50), 'shalom', cost).totalCents).toBe(2200);
		expect(quoteAmounts(lines(50), 'pickup', cost).transportAndPackingCents).toBe(0);
		expect(shalomCostCents(cost, 0)).toBe(0);
	});

	it('cero es gratis, no «sin guardar»', () => {
		expect(shalomCostFrom({ shalomCost: { price: 0, bulkPrice: 0, bulkFrom: 100 } })).toMatchObject({ cents: 0, bulkCents: 0 });
	});

	it('un dato dañado usa el valor de siempre, campo por campo', () => {
		for (const bad of [-1, 1001, '5', null, NaN]) expect(shalomCostFrom({ shalomCost: { price: bad, bulkPrice: 9, bulkFrom: 1.5 } })).toEqual({ cents: 500, bulkCents: 900, bulkFrom: 100 });
		for (const bad of [null, [], 'x', 7]) expect(shalomCostFrom({ shalomCost: bad })).toEqual(defaultShalomCost);
	});

	it('el panel cambia un monto sin tocar días, horarios ni cierres, y al revés', () => {
		const saved = setShalomCost(base, { cents: 650 });
		expect(saved).toEqual({ ...base, shalomCost: { price: 6.5, bulkPrice: 7, bulkFrom: 100 } });
		expect(deliveryViewFrom(saved)).toEqual(deliveryViewFrom(base));
		const later = setClosure(setShifts(toggleWeekday(saved, 'shalom', 2), 'all', [{ from: '09:00', to: '11:00' }]), '2027-01-01', 'all');
		expect(shalomCostFrom(later).cents).toBe(650);
	});

	it('no guarda montos imposibles', () => {
		expect(validateShalomCost(defaultShalomCost)).toBeNull();
		expect(validateShalomCost({ ...defaultShalomCost, cents: NaN })).toContain('monto');
		expect(validateShalomCost({ ...defaultShalomCost, bulkCents: 100_001 })).toContain('monto');
		expect(validateShalomCost({ ...defaultShalomCost, bulkFrom: 1 })).toContain('unidades');
		expect(() => setShalomCost(base, { cents: -1 })).toThrow();
	});

	it('la base usa los mismos valores de respaldo y los mismos límites', () => {
		const sql = readFileSync('supabase/migrations/202612250001_shalom_cost.sql', 'utf8');
		expect(sql).toContain('case when price between 0 and 1000 then price else 5 end');
		expect(sql).toContain('case when bulk_price between 0 and 1000 then bulk_price else 7 end');
		expect(sql).toContain('case when bulk_from between 2 and 100000 and bulk_from = trunc(bulk_from) then bulk_from else 100 end');
	});
});
