/**
 * Calles propias del mapa. Cada agencia y el local tienen su archivo en `static/data/calles/`
 * (los genera `scripts/calles.mjs`), así el mapa abre sin pedir nada a otra web.
 */
export type Point = [number, number];

export interface Street {
	/** 1 = calle, 2 = avenida, 3 = vía principal. */
	level: 1 | 2 | 3;
	name: string;
	points: Point[];
}
export interface StreetMap {
	center: Point;
	bounds: [Point, Point];
	streets: Street[];
	/** Ríos y línea de costa. */
	waterways: Point[][];
	parks: Point[][];
	water: Point[][];
	/** Lugares conocidos (colegios, iglesias, mercados), del más cercano al más lejano. */
	places: { name: string; point: Point }[];
}

const UNIT = 1e5;
/** El punto pedido debe caer cerca del centro del archivo (~400 m); si se mudó, esas calles ya no sirven. */
const MAX_DRIFT = 0.0036;

type Packed = readonly number[];
interface Raw {
	c: Point;
	h: number;
	r: [number, string, Packed][];
	v: [number, Packed][];
	a: [number, Packed][];
	n: [string, number, number][];
}

/** Primer punto absoluto y el resto como diferencias (x = este, y = norte). */
function unpack(packed: Packed, [lat, lng]: Point, unit: number): Point[] {
	const points: Point[] = [];
	let x = 0;
	let y = 0;
	for (let i = 0; i + 1 < packed.length; i += 2) {
		x += packed[i]!;
		y += packed[i + 1]!;
		points.push([lat + y / unit, lng + x / unit]);
	}
	return points;
}

/** Convierte el archivo en coordenadas; `null` si no tiene calles suficientes para orientar. */
export function parseStreets(value: unknown): StreetMap | null {
	const raw = value as Raw | null;
	if (!raw || !Array.isArray(raw.c) || !Array.isArray(raw.r) || raw.r.length < 3) return null;
	const center: Point = [raw.c[0], raw.c[1]];
	const line = (packed: Packed): Point[] => unpack(packed, center, UNIT);
	const half = raw.h / UNIT;
	return {
		center,
		bounds: [
			[center[0] - half, center[1] - half],
			[center[0] + half, center[1] + half]
		],
		streets: raw.r.map(([level, name, points]) => ({ level: level === 3 ? 3 : level === 2 ? 2 : 1, name, points: line(points) })),
		waterways: raw.v.map(([, points]) => line(points)),
		parks: raw.a.filter(([kind]) => kind === 0).map(([, points]) => line(points)),
		water: raw.a.filter(([kind]) => kind === 1).map(([, points]) => line(points)),
		places: raw.n.map(([name, x, y]) => ({ name, point: [center[0] + y / UNIT, center[1] + x / UNIT] }))
	};
}

export function covers(map: StreetMap, [lat, lng]: Point): boolean {
	return Math.abs(map.center[0] - lat) <= MAX_DRIFT && Math.abs(map.center[1] - lng) <= MAX_DRIFT;
}

const wait = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

/** Un archivo propio con reintentos. `null` = no existe; si falla la señal, lanza. */
async function read(path: string, fetcher: typeof fetch): Promise<unknown> {
	for (let attempt = 0; ; attempt += 1) {
		try {
			const response = await fetcher(path);
			if (response.status === 404) return null;
			if (!response.ok) throw new Error(`${path}: ${response.status}`);
			// La web responde su página de «no existe» como HTML: no es un mapa.
			return response.headers.get('content-type')?.includes('json') ? await response.json() : null;
		} catch (error) {
			if (attempt >= 3) throw error;
			await wait(500 * 2 ** attempt);
		}
	}
}

const pending = new Map<string, Promise<unknown>>();
function once(path: string, fetcher: typeof fetch): Promise<unknown> {
	let request = pending.get(path);
	if (!request) {
		request = read(path, fetcher).catch((error: unknown) => {
			pending.delete(path);
			throw error;
		});
		pending.set(path, request);
	}
	return request;
}

/** Calles de una agencia (`id`) o del local (`tienda`); se piden una sola vez por visita. */
export async function loadStreets(id: string, fetcher: typeof fetch = fetch): Promise<StreetMap | null> {
	return /^[\w-]{1,40}$/u.test(id) ? parseStreets(await once(`/data/calles/${id}.json`, fetcher)) : null;
}

/** Contorno de los departamentos del Perú (Natural Earth, dominio público). */
export async function loadPeru(fetcher: typeof fetch = fetch): Promise<Point[][]> {
	const raw = (await once('/data/peru.json', fetcher)) as Packed[] | null;
	return (raw ?? []).map((packed) => unpack(packed, [0, 0], 100));
}

export interface Label {
	text: string;
	at: Point;
	/** Inclinación en grados, siempre legible de izquierda a derecha. */
	angle: number;
	level: 1 | 2 | 3;
}

/** Un rótulo por calle: en su tramo recto más largo, con las avenidas primero. */
export function streetLabels(streets: readonly Street[]): Label[] {
	const best = new Map<string, Label & { length: number }>();
	for (const { name, level, points } of streets) {
		if (name === '') continue;
		for (let i = 1; i < points.length; i += 1) {
			const [aLat, aLng] = points[i - 1]!;
			const [bLat, bLng] = points[i]!;
			const dx = (bLng - aLng) * Math.cos((aLat * Math.PI) / 180);
			const dy = bLat - aLat;
			const length = Math.hypot(dx, dy);
			if (length <= (best.get(name)?.length ?? 0)) continue;
			let angle = (Math.atan2(-dy, dx) * 180) / Math.PI;
			if (angle > 90) angle -= 180;
			else if (angle <= -90) angle += 180;
			best.set(name, { text: name, at: [(aLat + bLat) / 2, (aLng + bLng) / 2], angle, level, length });
		}
	}
	return [...best.values()].sort((a, b) => b.level - a.level || b.length - a.length).map(({ text, at, angle, level }) => ({ text, at, angle, level }));
}
