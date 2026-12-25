import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { draftToDetails, emptyDraft } from '../../src/lib/checkout/draft';
import { agencyLimit, destinationAgencies, isTight, limitDetail, limitLabel, parseDirectory } from '../../src/lib/checkout/shalom';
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
		expect(limitLabel('HASTA PAQUETE M')).toBe('Recibe hasta 5 kg');
		expect(limitLabel('HASTA 25 KG / 0.12 M3')).toBe('Recibe hasta 25 kg');
		expect(limitLabel('HASTA 1500 KG')).toBe('Recibe paquetes de cualquier tamaño');
		expect(limitLabel('')).toBe('Shalom no indica límite de tamaño');
	});
	it('distingue las que rechazan paquetes medianos', () => {
		expect(['HASTA PAQUETE M', 'DESDE SOBRE HASTA PAQUETE L', 'HASTA 25 KG / 0.12 M3'].every(isTight)).toBe(true);
		expect(['HASTA 75 KG / 0.5 M3', 'HASTA 200 KG / 3 M3', 'HASTA 1500 KG', ''].some(isTight)).toBe(false);
	});
	it('a la dueña le llega también el tamaño de la caja', () => {
		expect(limitDetail('HASTA PAQUETE M')).toBe('Recibe hasta 5 kg, en una caja de 30 × 24 × 20 cm');
		expect(limitDetail('HASTA 25 KG / 0.12 M3')).toBe('Recibe hasta 25 kg, en una caja de 50 × 50 × 48 cm');
		expect(limitDetail('HASTA 200 KG / 3 M3')).toBe('Recibe hasta 200 kg');
	});
	it('el mensaje de WhatsApp le dice a la dueña qué tamaño recibe esa agencia', () => {
		const draft = { ...emptyDraft(), name: 'Ana', phone: '987654321', deliveryMethod: 'shalom' as const, shalomAgencyId: '1', shalomAgencyName: 'CENTRO', shalomAgencyReceives: 'HASTA 25 KG / 0.12 M3' };
		expect(quoteMessage('', [], draftToDetails(draft))).toContain('Tamaño: Recibe hasta 25 kg, en una caja de 50 × 50 × 48 cm');
		expect(quoteMessage('', [], draftToDetails({ ...draft, shalomAgencyReceives: '' }))).not.toContain('Tamaño:');
	});
});
