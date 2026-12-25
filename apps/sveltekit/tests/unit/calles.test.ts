import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { covers, parseStreets, streetLabels, loadStreets, type StreetMap } from '../../src/lib/checkout/calles';
import { parseDirectory } from '../../src/lib/checkout/shalom';

const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const agencies = parseDirectory(read('static/data/shalom_agencies.json')).filter((item) => item.latitude !== null && item.longitude !== null);

describe('calles propias del mapa', () => {
	it('cada agencia con ubicación tiene su archivo, y es de ese lugar', () => {
		const missing = agencies.filter((agency) => !existsSync(`static/data/calles/${agency.id}.json`)).map((agency) => agency.name);
		expect(missing).toEqual([]);
		const wrong = agencies.filter((agency) => {
			const map = parseStreets(read(`static/data/calles/${agency.id}.json`));
			return map !== null && !covers(map, [agency.latitude!, agency.longitude!]);
		});
		expect(wrong.map((agency) => agency.name)).toEqual([]);
	});
	it('el local de recojo tiene sus calles con nombre', () => {
		const map = parseStreets(read('static/data/calles/tienda.json')) as StreetMap;
		expect(map.streets.length).toBeGreaterThan(50);
		const names = streetLabels(map.streets);
		expect(names.length).toBeGreaterThan(10);
		expect(new Set(names.map((item) => item.text)).size).toBe(names.length);
		expect(names.every((item) => item.angle > -90 && item.angle <= 90)).toBe(true);
	});
	it('si el lugar se mudó, esas calles ya no sirven', () => {
		const map = parseStreets(read('static/data/calles/tienda.json')) as StreetMap;
		expect(covers(map, map.center)).toBe(true);
		expect(covers(map, [map.center[0] + 0.01, map.center[1]])).toBe(false);
	});
	it('un archivo dañado o sin calles no se dibuja', () => {
		for (const value of [null, {}, { c: [0, 0], h: 1, r: [], v: [], a: [], n: [] }]) expect(parseStreets(value)).toBeNull();
	});
	it('no pide nada con un nombre raro', async () => {
		expect(await loadStreets('../secreto', () => Promise.reject(new Error('no debía pedir')))).toBeNull();
	});
});
