import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildPayload, draftFromRaw, emptyDraft, saleUnitName, validateDraft } from '../../src/lib/admin/form.ts';
import {
	OTHER_UNIT,
	customUnitError,
	pluralize,
	saleUnitChoice,
	saleUnitOptions,
	saleUnitPayload,
	unitWords
} from '../../src/lib/admin/units.ts';
import type { AdminRaw } from '../../src/lib/admin/types.ts';

const raw = JSON.parse(readFileSync('tests/fixtures/snapshot-real.json', 'utf8')) as AdminRaw;

describe('unidades de venta · singular y plural', () => {
	it('las ocho opciones tienen su plural en español', () => {
		expect(saleUnitOptions.map((o) => `1 ${o.one} / 6 ${o.many}`)).toEqual([
			'1 unidad / 6 unidades',
			'1 paquete / 6 paquetes',
			'1 kilo / 6 kilos',
			'1 rollo / 6 rollos',
			'1 docena / 6 docenas',
			'1 metro / 6 metros',
			'1 set / 6 sets',
			'1 plancha / 6 planchas'
		]);
	});
	it('«Otra» usa el texto tal cual y un plural simple', () => {
		expect(unitWords('Bolsa')).toEqual({ one: 'bolsa', many: 'bolsas' });
		expect(unitWords('caja')).toEqual({ one: 'caja', many: 'cajas' });
		expect(pluralize('Par')).toBe('Pares');
		expect(pluralize('Lápiz')).toBe('Lápices');
		expect(pluralize('Tijeras')).toBe('Tijeras');
		expect(unitWords('')).toEqual({ one: 'unidad', many: 'unidades' });
		expect(saleUnitName('KILO')).toBe('kilos');
		expect(saleUnitName('UNIDAD')).toBeNull();
	});
});

describe('unidades de venta · lo guardado se normaliza', () => {
	it('mayúsculas, minúsculas y plurales preseleccionan la opción correcta', () => {
		for (const stored of ['PAQUETE', 'paquete', 'Paquete', ' paquetes ']) expect(saleUnitChoice(stored)).toEqual({ choice: 'PAQUETE', custom: '' });
		expect(saleUnitChoice('rollo').choice).toBe('ROLLO');
		expect(saleUnitChoice('plancha').choice).toBe('PLANCHA');
		expect(saleUnitChoice('set').choice).toBe('SET');
		expect(saleUnitChoice('')).toEqual({ choice: 'UNIDAD', custom: '' });
		expect(saleUnitChoice('Bolsa')).toEqual({ choice: OTHER_UNIT, custom: 'Bolsa' });
	});
	it('todas las unidades de la base real se reconocen', () => {
		const units = new Set(raw.families.map((family) => family.sale_unit));
		for (const unit of units) expect(saleUnitChoice(unit).choice).not.toBe(OTHER_UNIT);
	});
});

describe('unidades de venta · guardado', () => {
	it('sin cambios no reescribe: «rollo» en minúscula se envía igual', () => {
		const draft = draftFromRaw(raw, 'cinta-organza-con-perlas');
		expect(draft?.unitLabel).toBe('rollo');
		expect(buildPayload(draft!).unitLabel).toBe('rollo');
		expect(saleUnitPayload('ROLLO', 'rollo')).toBe('rollo');
	});
	it('al cambiar se guarda en mayúsculas', () => {
		const draft = draftFromRaw(raw, 'cinta-organza-con-perlas')!;
		draft.unitLabel = 'KILO';
		expect(buildPayload(draft).unitLabel).toBe('KILO');
		draft.unitLabel = 'bolsa';
		expect(buildPayload(draft).unitLabel).toBe('BOLSA');
	});
	it('un producto nuevo guarda UNIDAD por omisión', () => {
		expect(buildPayload({ ...emptyDraft(), name: 'x' }).unitLabel).toBe('UNIDAD');
	});
	it('la unidad escrita a mano: 1 a 20 caracteres y sin < > { }', () => {
		expect(customUnitError('')).not.toBeNull();
		expect(customUnitError('a'.repeat(21))).not.toBeNull();
		expect(customUnitError('<b>')).not.toBeNull();
		expect(customUnitError('x{y')).not.toBeNull();
		expect(customUnitError('Bolsa')).toBeNull();
		const draft = draftFromRaw(raw, 'coronitas-decorativas')!;
		draft.unitLabel = '<x>';
		expect(validateDraft(draft).fields.unitLabel).toBeDefined();
		draft.unitLabel = 'Bolsa';
		expect(validateDraft(draft).fields.unitLabel).toBeUndefined();
	});
	it('las familias con presentaciones conservan su unidad sin validarla', () => {
		const draft = draftFromRaw(raw, 'alambre-floral')!;
		expect(draft.presentations).not.toBeNull();
		expect(validateDraft(draft).fields.unitLabel).toBeUndefined();
		expect(buildPayload(draft).unitLabel).toBe('PAQUETE');
	});
});
