import { describe, expect, it } from 'vitest';
import { appliesTo, filterInput, orderedFields, parseCheckoutField, validateField } from '#lib/checkout/fields.ts';
import { DRAFT_KEY, draftToDetails, emptyDraft, parseDraft, readDraft, writeDraft } from '#lib/checkout/draft.ts';
import { createLimiter } from '#lib/checkout/consent.ts';
import { deliveryScheduleMessage, formatLongDate, formatMonthYear, formatWeekdays, monthGrid } from '#lib/checkout/schedule.ts';
import { destinationAgencies, parseDirectory } from '#lib/checkout/shalom.ts';
import {
	ABANDONMENT_THRESHOLD_MS,
	markQuoteActivity,
	takeAbandonedQuote
} from '#lib/metrics/quote-activity.ts';
import {
	ASSISTANT_MUTED_KEY,
	ONBOARDING_SEEN_KEY,
	cardPlacement,
	fullTourSteps,
	isAssistantMuted,
	markOnboardingSeen,
	setAssistantMuted,
	shouldShowOnboarding,
	spotlightRect
} from '#lib/ui/guide.ts';
import { claimError, claimMessage, legalRoutes } from '#lib/legal/docs.ts';

class MemoryStorage {
	data = new Map<string, string>();
	getItem(key: string) {
		return this.data.get(key) ?? null;
	}
	setItem(key: string, value: string) {
		this.data.set(key, value);
	}
	removeItem(key: string) {
		this.data.delete(key);
	}
}

describe('campos de coordinación', () => {
	it('los estándar faltantes van primero y el teléfono solo admite dígitos, + ( ) - y espacio', () => {
		const fields = orderedFields([]);
		expect(fields.map((field) => field.label).length).toBeGreaterThanOrEqual(3);
		expect(filterInput('phone', '987 654-321abc#')).toBe('987 654-321');
		expect(filterInput('dni', '12a345678999')).toBe('12345678');
	});
	it('valida teléfono y nombre con los mensajes de validation.ts', () => {
		const field = parseCheckoutField({ id: 'x', label: 'Teléfono' });
		expect(validateField('phone', '123', field, 'pickup')).not.toBeNull();
		expect(validateField('phone', '987654321', field, 'pickup')).toBeNull();
		expect(validateField('name', '', field, 'pickup')).not.toBeNull();
	});
	it('un campo solo de Shalom no aplica al recojo', () => {
		const field = parseCheckoutField({ id: 'd', label: 'Referencia', scope: 'shalom' });
		expect(appliesTo(field, 'pickup')).toBe(false);
		expect(appliesTo(field, 'shalom')).toBe(true);
	});
});

describe('borrador de coordinación', () => {
	it('se guarda y se lee de nuevo; un JSON roto da un borrador vacío', () => {
		const storage = new MemoryStorage();
		const draft = { ...emptyDraft(), name: 'Ana', phone: '987654321' };
		writeDraft(storage, draft);
		expect(storage.getItem(DRAFT_KEY)).not.toBeNull();
		expect(readDraft(storage).name).toBe('Ana');
		storage.setItem(DRAFT_KEY, '{roto');
		expect(readDraft(storage)).toEqual(emptyDraft());
		expect(parseDraft(null)).toEqual(emptyDraft());
	});
	it('draftToDetails saca el horario de recojo de los campos personalizados', () => {
		const draft = { ...emptyDraft(), name: 'Ana', customFields: { 'Horario de recojo': '12:00 - 13:00' } };
		const details = draftToDetails(draft);
		expect(details.pickupSlot).toBe('12:00 - 13:00');
		expect(details.customFields['Horario de recojo']).toBeUndefined();
	});
});

describe('calendario y fechas', () => {
	it('formatea en español', () => {
		expect(formatLongDate('2026-12-16')).toBe('16 de diciembre de 2026');
		expect(formatMonthYear(2026, 12)).toBe('diciembre de 2026');
		expect(formatWeekdays([1, 2, 6])).toBe('lunes, martes y sábado');
		expect(formatWeekdays([])).toBe('según disponibilidad');
		expect(deliveryScheduleMessage('shalom', [3])).toBe('Los envíos por Shalom salen el miércoles.');
	});
	it('rejilla de diciembre de 2026: empieza en martes y tiene 31 días', () => {
		expect(monthGrid(2026, 12)).toEqual({ offset: 1, days: 31 });
	});
});

describe('directorio Shalom', () => {
	it('descarta entradas inválidas y excluye Huancayo como destino', () => {
		const agencies = parseDirectory([
			{ id: 'a', name: 'Cusco Centro', department: 'CUSCO', province: 'CUSCO', district: 'CUSCO', address: 'x', latitude: -13.5, longitude: -71.9 },
			{ id: 'b', name: 'Huancayo', department: 'JUNIN', province: 'HUANCAYO', district: 'HUANCAYO', address: 'y', latitude: -12, longitude: -75.2 },
			'basura'
		]);
		expect(destinationAgencies(agencies).every((agency) => agency.province !== 'HUANCAYO')).toBe(true);
	});
});

describe('límite de envíos y actividad de cotización', () => {
	it('el limitador admite N intentos por ventana', () => {
		let now = 0;
		const acquire = createLimiter(2, 1000, () => now);
		expect([acquire(), acquire(), acquire()]).toEqual([true, true, false]);
		now = 1500;
		expect(acquire()).toBe(true);
	});
	it('la cotización abandonada se detecta una sola vez tras 24 h', () => {
		const storage = new MemoryStorage();
		markQuoteActivity(storage, 2, 1000);
		expect(takeAbandonedQuote(storage, 1000 + ABANDONMENT_THRESHOLD_MS - 1)).toBe(false);
		expect(takeAbandonedQuote(storage, 1000 + ABANDONMENT_THRESHOLD_MS)).toBe(true);
		expect(takeAbandonedQuote(storage, 1000 + 2 * ABANDONMENT_THRESHOLD_MS)).toBe(false);
	});
	it('un carrito vacío borra la actividad', () => {
		const storage = new MemoryStorage();
		markQuoteActivity(storage, 1, 5);
		markQuoteActivity(storage, 0, 6);
		expect(takeAbandonedQuote(storage, 5 + 10 * ABANDONMENT_THRESHOLD_MS)).toBe(false);
	});
});

describe('guía de Jashy', () => {
	it('tiene 6 pasos y recuerda que ya se vio', () => {
		expect(fullTourSteps()).toHaveLength(6);
		const storage = new MemoryStorage();
		expect(shouldShowOnboarding(storage)).toBe(true);
		markOnboardingSeen(storage);
		expect(storage.getItem(ONBOARDING_SEEN_KEY)).toBe('true');
		expect(shouldShowOnboarding(storage)).toBe(false);
	});
	it('No molestar se guarda y se puede revertir', () => {
		const storage = new MemoryStorage();
		setAssistantMuted(storage, true);
		expect(storage.getItem(ASSISTANT_MUTED_KEY)).toBe('true');
		expect(isAssistantMuted(storage)).toBe(true);
		setAssistantMuted(storage, false);
		expect(isAssistantMuted(storage)).toBe(false);
	});
	it('el foco se infla 8 px y se recorta a la pantalla', () => {
		const screen = { width: 400, height: 800 };
		expect(spotlightRect({ left: 4, top: 100, width: 50, height: 40 }, screen)).toEqual({ left: 0, top: 92, width: 62, height: 56 });
		expect(spotlightRect(null, screen)).toBeNull();
	});
	it('la tarjeta va arriba si el elemento está en la mitad inferior', () => {
		const screen = { width: 1366, height: 768 };
		expect(cardPlacement({ left: 10, top: 700, width: 50, height: 40 }, screen).atTop).toBe(true);
		expect(cardPlacement({ left: 10, top: 10, width: 50, height: 40 }, screen).atTop).toBe(false);
		expect(cardPlacement(null, { width: 390, height: 844 }).mobile).toBe(true);
	});
});

describe('textos legales', () => {
	it('las rutas existen para las cinco secciones', () => {
		expect(Object.values(legalRoutes).sort()).toEqual(
			['/cookies', '/entrega-devolucion', '/libro-de-reclamaciones', '/privacidad', '/terminos']
		);
	});
	it('el reclamo exige datos mínimos y arma el mensaje', () => {
		const claim = { type: 'Reclamo' as const, name: 'Ana Quispe', dni: '12345678', phone: '987654321', detail: 'Producto dañado', request: '' };
		expect(claimError(claim)).toBeNull();
		expect(claimError({ ...claim, dni: '123' })).toContain('DNI');
		const { code, text } = claimMessage(claim, new Date(2026, 11, 16, 10, 5));
		expect(code.startsWith('LR-2026-')).toBe(true);
		expect(text).toContain('Fecha y hora: 16/12/2026 10:05');
		expect(text).not.toContain('Pedido del consumidor');
	});
});
