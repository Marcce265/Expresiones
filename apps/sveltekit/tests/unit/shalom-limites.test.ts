import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { draftToDetails, emptyDraft } from '../../src/lib/checkout/draft';
import { agencyLimit, destinationAgencies, limitLabel, parseDirectory, ROOMY_KG, roomierAgency } from '../../src/lib/checkout/shalom';
import { quoteMessage } from '../../src/lib/domain/quote';

const agencies = destinationAgencies(parseDirectory(JSON.parse(readFileSync('static/data/shalom_agencies.json', 'utf8'))));

describe('qué tamaño recibe cada agencia Shalom', () => {
	it('lee los límites tal como los publica Shalom', () => {
		expect(agencyLimit('HASTA PAQUETE M')).toEqual({ kg: 5, size: '30 × 24 × 20 cm' });
		expect(agencyLimit('DESDE SOBRE HASTA PAQUETE L')).toEqual({ kg: 10, size: '42 × 30 × 23 cm' });
		expect(agencyLimit('HASTA 25 KG / 0.12 M3')).toEqual({ kg: 25, size: 'una caja de 50 × 50 × 48 cm' });
		expect(agencyLimit('HASTA 200 KG / 3 M3')).toEqual({ kg: 200, size: '3 m³' });
		expect(agencyLimit('HASTA 1500 KG')).toEqual({ kg: 1500, size: '' });
		expect(agencyLimit('')).toBeNull();
	});
	it('entiende el límite de todas las agencias que lo indican', () => {
		const unread = agencies.filter((agency) => agency.receives !== '' && agencyLimit(agency.receives) === null);
		expect(unread.map((agency) => agency.receives)).toEqual([]);
		expect(agencies.filter((agency) => agency.receives !== '').length).toBeGreaterThan(agencies.length * 0.9);
	});
	it('lo dice en palabras simples', () => {
		expect(limitLabel('HASTA PAQUETE M')).toBe('Solo paquetes chicos, hasta 5 kg');
		expect(limitLabel('HASTA 25 KG / 0.12 M3')).toBe('Recibe hasta 25 kg');
		expect(limitLabel('HASTA 1500 KG')).toBe('Recibe paquetes de cualquier tamaño');
		expect(limitLabel('')).toBe('Shalom no indica límite de tamaño');
	});
	it('para una agencia chica propone una cercana que sí recibe paquetes grandes', () => {
		const small = agencies.filter((agency) => (agencyLimit(agency.receives)?.kg ?? ROOMY_KG) < ROOMY_KG);
		expect(small.length).toBeGreaterThan(50);
		for (const agency of small) {
			const found = roomierAgency(agency, agencies);
			if (found === null) continue;
			expect(found.km).toBeLessThanOrEqual(40);
			expect(agencyLimit(found.agency.receives)!.kg).toBeGreaterThanOrEqual(ROOMY_KG);
		}
		expect(small.filter((agency) => roomierAgency(agency, agencies) !== null).length).toBeGreaterThan(small.length * 0.7);
	});
	it('el mensaje de WhatsApp le dice a la dueña qué tamaño recibe esa agencia', () => {
		const draft = { ...emptyDraft(), name: 'Ana', phone: '987654321', deliveryMethod: 'shalom' as const, shalomAgencyId: '1', shalomAgencyName: 'CENTRO', shalomAgencyReceives: 'HASTA 25 KG / 0.12 M3' };
		expect(quoteMessage('', [], draftToDetails(draft))).toContain('Tamaño: Recibe hasta 25 kg');
		expect(quoteMessage('', [], draftToDetails({ ...draft, shalomAgencyReceives: '' }))).not.toContain('Tamaño:');
	});
});
