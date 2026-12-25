import { existsSync, readFileSync } from 'node:fs';
import { beforeAll, describe, expect, it } from 'vitest';
import { covers, parseStreets, loadStreets, type StreetMap } from '../../src/lib/checkout/calles';
import { layoutLabels, mapLabels, ownStreetFirst, PLACE_ICONS, shortStreet, type Box, type Placed } from '../../src/lib/checkout/rotulos';
import { parseDirectory } from '../../src/lib/checkout/shalom';

const read = (path: string): unknown => JSON.parse(readFileSync(path, 'utf8'));
const agencies = parseDirectory(read('static/data/shalom_agencies.json')).filter((item) => item.latitude !== null && item.longitude !== null);
/** Cada archivo se lee y se abre una sola vez: son más de 500. */
const opened = new Map<string, StreetMap | null>();
function mapOf(id: string): StreetMap | null {
	if (!opened.has(id)) opened.set(id, parseStreets(read(`static/data/calles/${id}.json`)));
	return opened.get(id)!;
}

describe('calles propias del mapa', () => {
	beforeAll(() => {
		for (const { id } of agencies) if (existsSync(`static/data/calles/${id}.json`)) mapOf(id);
	}, 60_000);
	it('cada agencia con ubicación tiene su archivo, y es de ese lugar', () => {
		const missing = agencies.filter((agency) => !existsSync(`static/data/calles/${agency.id}.json`)).map((agency) => agency.name);
		expect(missing).toEqual([]);
		const wrong = agencies.filter((agency) => {
			const map = mapOf(agency.id);
			return map !== null && !covers(map, [agency.latitude!, agency.longitude!]);
		});
		expect(wrong.map((agency) => agency.name)).toEqual([]);
	});
	it('el local de recojo tiene sus calles con nombre', () => {
		const map = mapOf('tienda') as StreetMap;
		expect(map.streets.length).toBeGreaterThan(50);
		const names = mapLabels(map);
		expect(names.filter((item) => item.kind === '').length).toBeGreaterThan(10);
		expect(names.every((item) => item.angle > -90 && item.angle <= 90)).toBe(true);
	});
	it('la calle de la dirección del local se nombra antes que las demás', () => {
		const labels = mapLabels(mapOf('tienda') as StreetMap);
		const sorted = ownStreetFirst(labels, 'Pje. Porvenir 149, Huancayo 12001');
		expect(sorted[0]!.text).toBe('Psje. Porvenir');
		expect(sorted).toHaveLength(labels.length);
		expect(sorted.filter((item) => item.text !== 'Psje. Porvenir')).toEqual(labels.filter((item) => item.text !== 'Psje. Porvenir'));
		expect(ownStreetFirst(labels, 'Sin calle conocida 1')).toEqual(labels);
	});
	it('trae edificios, lugares y calles menores, no solo las avenidas', () => {
		const maps = agencies.map((agency) => mapOf(agency.id)).filter((map) => map !== null);
		expect(maps.filter((map) => map.buildings.length >= 100).length).toBeGreaterThan(maps.length * 0.9);
		expect(maps.filter((map) => map.places.length > 0).length).toBeGreaterThan(maps.length * 0.85);
		expect(maps.some((map) => map.streets.some((street) => street.level === 0))).toBe(true);
	});
	it('la avenida de la agencia se nombra cerca, aunque sea larga', () => {
		// Huacho, Av. Mercedes Indacochea 1276: antes el nombre caía fuera de la pantalla.
		const map = mapOf('441') as StreetMap;
		const near = mapLabels(map).slice(0, 12).filter(({ at }) => Math.hypot(at[0] - map.center[0], at[1] - map.center[1]) < 0.002);
		expect(near.map((item) => item.text)).toContain('Av. Mercedes Indacochea Lozano');
	});
	it('los nombres no se enciman, no se cortan y caben en su calle, a cualquier zoom', { timeout: 30_000 }, () => {
		const places = agencies.filter((_, index) => index % 9 === 0).map((agency) => agency.id);
		const bad: string[] = [];
		for (const id of [...places, 'tienda']) {
			const map = mapOf(id);
			if (!map) continue;
			const labels = mapLabels(map);
			for (const zoom of [15.2, 16, 16.7, 17.4, 18]) {
				const scale = (40_075_016.7 * Math.cos((map.center[0] * Math.PI) / 180)) / (256 * 2 ** zoom);
				const perDegree = 111_320 / scale;
				const covered = [[0, 0, 240, 90], [150, 130, 192, 180]] as const;
				const placed = layoutLabels(labels, {
					width: 340,
					height: 360,
					scale,
					covered,
					place: ([lat, lng]) => [170 + (lng - map.center[1]) * perDegree * Math.cos((map.center[0] * Math.PI) / 180), 180 - (lat - map.center[0]) * perDegree],
					measure: (text) => text.length * 6
				});
				const seen = placed.filter(({ box }) => box[2] > 0 && box[3] > 0 && box[0] < 340 && box[1] < 360);
				if (seen.some(({ box }) => box[0] < 0 || box[1] < 0 || box[2] > 340 || box[3] > 360)) bad.push(`${id} ${zoom}: cortado`);
				if (seen.some(({ label }) => label.kind === '' && label.text.length * 3 * scale > label.room)) bad.push(`${id} ${zoom}: no cabe en su calle`);
				// Las casillas de 6 px dejan, a lo más, un roce entre bordes.
				const meet = (a: Box, b: Box): boolean => a[0] < b[2] - 6 && a[2] > b[0] + 6 && a[1] < b[3] - 6 && a[3] > b[1] + 6;
				const crossed = (one: Placed, other: Placed): boolean => one.boxes.some((a) => other.boxes.some((b) => meet(a, b)));
				if (seen.some((one, index) => seen.slice(index + 1).some((other) => crossed(one, other)))) bad.push(`${id} ${zoom}: encimado`);
			}
		}
		expect(bad).toEqual([]);
	});
	it('cada lugar tiene su icono y ningún nombre queda a medias', () => {
		const kinds = new Set<string>();
		const broken: string[] = [];
		for (const agency of agencies) {
			for (const { name, kind } of mapOf(agency.id)?.places ?? []) {
				kinds.add(kind);
				if (/…|\.\.\.|\s(de|del|la|los|las|y)$/iu.test(name)) broken.push(name);
			}
		}
		expect([...kinds].filter((kind) => !(kind in PLACE_ICONS))).toEqual([]);
		expect(broken).toEqual([]);
	});
	it('abrevia las calles como se escriben en el Perú', () => {
		expect(shortStreet('Avenida Mariscal Castilla')).toBe('Av. Mariscal Castilla');
		expect(shortStreet('Prolongación Jirón Lima')).toBe('Prol. Jr. Lima');
		expect(shortStreet('Calle Real')).toBe('Calle Real');
	});
	it('si el lugar se mudó, esas calles ya no sirven', () => {
		const map = mapOf('tienda') as StreetMap;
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
