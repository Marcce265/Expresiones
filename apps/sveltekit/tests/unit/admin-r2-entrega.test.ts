import { describe, expect, it } from 'vitest';
import { OpsError, loadSingleton, patchSingleton, type OpsDb } from '../../src/lib/admin/ops.ts';
import { errorKind } from '../../src/lib/admin/errors.ts';
import { formatMinutes, hasGaps, hourlySlots, rangeLabel, rangesForSlots, validateRange } from '../../src/lib/admin/schedule.ts';

function failingDb(code: string, message: string): OpsDb {
	return {
		from: () => ({
			select: () => {
				const q: any = { eq: () => q, then: (ok: any) => Promise.resolve({ data: null, error: { message, code } }).then(ok) };
				return q;
			},
			update: () => {
				const u: any = { eq: () => u, select: () => Promise.resolve({ data: null, error: { message, code } }) };
				return u;
			}
		})
	};
}

describe('entrega · mensajes sin nombres de tabla', () => {
	it('leer no expone la tabla ni el texto del servidor', async () => {
		const error = await loadSingleton(failingDb('XX000', 'availability: fallo simulado'), 'availability').catch((e) => e);
		expect(error).toBeInstanceOf(OpsError);
		expect(error.message).not.toMatch(/availability|site_settings|fallo simulado/);
		expect(error.message).toMatch(/^No se pudo leer la configuración/);
	});
	it('guardar con error de permiso queda como forbidden y sin tabla', async () => {
		const db = failingDb('42501', 'permission denied for table site_settings');
		const error = await patchSingleton(db, 'site_settings', (d) => d).catch((e) => e);
		expect(error.kind).toBe('forbidden');
		expect(error.message).not.toMatch(/site_settings/);
	});
	it('el conflicto de versión lleva código 40001 y se reconoce como conflicto', () => {
		const error = new OpsError('x', 'conflict');
		expect(error.code).toBe('40001');
		expect(errorKind(error)).toBe('conflict');
	});
});

describe('entrega · horarios con pausas', () => {
	it('franjas continuas dan un solo tramo', () => {
		expect(rangesForSlots(hourlySlots(720, 1020))).toEqual([{ start: 720, end: 1020 }]);
		expect(hasGaps(hourlySlots(720, 1020))).toBe(false);
		expect(rangeLabel(hourlySlots(720, 1020))).toBe('12:00 – 17:00');
	});
	it('con hueco muestra ambos tramos tal cual', () => {
		const slots = [...hourlySlots(540, 780), ...hourlySlots(900, 1080)];
		expect(hasGaps(slots)).toBe(true);
		expect(rangeLabel(slots)).toBe('09:00 – 13:00, 15:00 – 18:00');
	});
	it('ordena franjas desordenadas y sin franjas pide definir horario', () => {
		expect(rangeLabel(['10:00 - 11:00', '09:00 - 10:00'])).toBe('09:00 – 11:00');
		expect(rangeLabel([])).toBe('Definir horario');
		expect(hasGaps([])).toBe(false);
	});
	it('validateRange rechaza fin igual o anterior al inicio', () => {
		expect(validateRange(600, 600)).not.toBeNull();
		expect(validateRange(540, 480)).not.toBeNull();
		expect(validateRange(480, 540)).toBeNull();
		expect(formatMinutes(17 * 60)).toBe('17:00');
	});
});
