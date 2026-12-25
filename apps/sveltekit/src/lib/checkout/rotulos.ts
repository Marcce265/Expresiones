/**
 * Nombres e iconos del mapa propio. Decide qué se escribe según lo que se ve en ese momento:
 * nada se encima, nada queda cortado por el borde y ninguna calle lleva un nombre que no le cabe.
 */
import type { Point, StreetMap } from './calles.ts';

/** Iconos: Material Icons (Apache 2.0). `far` = metros que se le suman al decidir qué nombrar primero. */
export const PLACE_ICONS: Readonly<Record<string, { name: string; color: string; far: number; path: string }>> = {
	h: { name: 'Hospital', color: '#d0364a', far: 0, path: 'M19 3H5c-1.1 0-1.99.9-1.99 2L3 19c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2V5c0-1.1-.9-2-2-2zm-2 11h-3v3c0 .55-.45 1-1 1h-2c-.55 0-1-.45-1-1v-3H7c-.55 0-1-.45-1-1v-2c0-.55.45-1 1-1h3V7c0-.55.45-1 1-1h2c.55 0 1 .45 1 1v3h3c.55 0 1 .45 1 1v2c0 .55-.45 1-1 1z' },
	s: { name: 'Colegio', color: '#7a6350', far: 40, path: 'M5 13.18v2.81c0 .73.4 1.41 1.04 1.76l5 2.73c.6.33 1.32.33 1.92 0l5-2.73c.64-.35 1.04-1.03 1.04-1.76v-2.81l-6.04 3.3c-.6.33-1.32.33-1.92 0L5 13.18zm6.04-9.66-8.43 4.6c-.69.38-.69 1.38 0 1.76l8.43 4.6c.6.33 1.32.33 1.92 0L21 10.09V16c0 .55.45 1 1 1s1-.45 1-1V9.59c0-.37-.2-.7-.52-.88l-9.52-5.19a2.04 2.04 0 0 0-1.92 0z' },
	m: { name: 'Mercado', color: '#2f6fc4', far: 10, path: 'M7 18c-1.1 0-1.99.9-1.99 2S5.9 22 7 22s2-.9 2-2-.9-2-2-2zM1 3c0 .55.45 1 1 1h1l3.6 7.59-1.35 2.44C4.52 15.37 5.48 17 7 17h11c.55 0 1-.45 1-1s-.45-1-1-1H7l1.1-2h7.45c.75 0 1.41-.41 1.75-1.03l3.58-6.49A.996.996 0 0 0 20.01 4H5.21l-.67-1.43a.993.993 0 0 0-.9-.57H2c-.55 0-1 .45-1 1zm16 15c-1.1 0-1.99.9-1.99 2s.89 2 1.99 2 2-.9 2-2-.9-2-2-2z' },
	t: { name: 'Terminal', color: '#2a7fa8', far: 0, path: 'M4 16c0 .88.39 1.67 1 2.22v1.28c0 .83.67 1.5 1.5 1.5S8 20.33 8 19.5V19h8v.5c0 .82.67 1.5 1.5 1.5.82 0 1.5-.67 1.5-1.5v-1.28c.61-.55 1-1.34 1-2.22V6c0-3.5-3.58-4-8-4s-8 .5-8 4v10zm3.5 1c-.83 0-1.5-.67-1.5-1.5S6.67 14 7.5 14s1.5.67 1.5 1.5S8.33 17 7.5 17zm9 0c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5zm1.5-6H6V6h12v5z' },
	v: { name: 'Parque', color: '#3c8a50', far: 30, path: 'M16.96 12h.08c.81 0 1.28-.91.82-1.57l-5.08-7.25a1 1 0 0 0-1.64 0L6.1 10.43c-.46.66.02 1.57.83 1.57h.04l-2.9 4.46c-.44.66.04 1.54.84 1.54h5.08v2.02c0 1.09.89 1.98 1.98 1.98 1.09 0 1.98-.89 1.98-1.98V18h5.15c.8 0 1.28-.89.83-1.55L16.96 12z' },
	c: { name: 'Iglesia', color: '#75708a', far: 40, path: 'M18 12.22v-1.99a2 2 0 0 0-1.11-1.79L13 6.5V5h1c.55 0 1-.45 1-1s-.45-1-1-1h-1V2c0-.55-.45-1-1-1s-1 .45-1 1v1h-1c-.55 0-1 .45-1 1s.45 1 1 1h1v1.5L7.11 8.45A2 2 0 0 0 6 10.24v1.99l-2.81 1.25C2.47 13.79 2 14.51 2 15.3V20c0 1.1.9 2 2 2h6v-2.89c0-1 .68-1.92 1.66-2.08A2 2 0 0 1 14 19v3h6c1.1 0 2-.9 2-2v-4.7c0-.79-.47-1.51-1.19-1.83L18 12.22zm-6 1.28c-.83 0-1.5-.67-1.5-1.5s.67-1.5 1.5-1.5 1.5.67 1.5 1.5-.67 1.5-1.5 1.5z' },
	p: { name: 'Institución pública', color: '#4b6a8c', far: 40, path: 'm14.5 12.59.63 2.73c.1.43-.37.77-.75.54L12 14.42l-2.39 1.44a.502.502 0 0 1-.75-.54l.64-2.72-2.1-1.81a.5.5 0 0 1 .28-.88l2.78-.24 1.08-2.56c.17-.41.75-.41.92 0l1.08 2.55 2.78.24a.5.5 0 0 1 .28.88l-2.1 1.81zM4.19 4.47C3.47 4.79 3 5.51 3 6.3V11c0 5.55 3.84 10.74 9 12 5.16-1.26 9-6.45 9-12V6.3c0-.79-.47-1.51-1.19-1.83l-7-3.11c-.52-.23-1.11-.23-1.62 0l-7 3.11z' },
	g: { name: 'Grifo', color: '#4a6fa5', far: 50, path: 'm19.77 7.23.01-.01-3.19-3.19a.754.754 0 0 0-1.06 0c-.29.29-.29.77 0 1.06l1.58 1.58c-1.05.4-1.76 1.47-1.58 2.71.16 1.1 1.1 1.99 2.2 2.11.47.05.88-.03 1.27-.2v7.21c0 .55-.45 1-1 1s-1-.45-1-1V14c0-1.1-.9-2-2-2h-1V5c0-1.1-.9-2-2-2H6c-1.1 0-2 .9-2 2v15c0 .55.45 1 1 1h8c.55 0 1-.45 1-1v-6.5h1.5v4.86c0 1.31.94 2.5 2.24 2.63a2.5 2.5 0 0 0 2.76-2.49V9c0-.69-.28-1.32-.73-1.77zM12 10H6V6c0-.55.45-1 1-1h4c.55 0 1 .45 1 1v4zm6 0c-.55 0-1-.45-1-1s.45-1 1-1 1 .45 1 1-.45 1-1 1z' },
	b: { name: 'Banco', color: '#5a62ad', far: 60, path: 'M4 11.5v4c0 .83.67 1.5 1.5 1.5S7 16.33 7 15.5v-4c0-.83-.67-1.5-1.5-1.5S4 10.67 4 11.5zm6 0v4c0 .83.67 1.5 1.5 1.5s1.5-.67 1.5-1.5v-4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5zM3.5 22h16c.83 0 1.5-.67 1.5-1.5s-.67-1.5-1.5-1.5h-16c-.83 0-1.5.67-1.5 1.5S2.67 22 3.5 22zM16 11.5v4c0 .83.67 1.5 1.5 1.5s1.5-.67 1.5-1.5v-4c0-.83-.67-1.5-1.5-1.5s-1.5.67-1.5 1.5zM10.57 1.49l-7.9 4.16c-.41.21-.67.64-.67 1.1C2 7.44 2.56 8 3.25 8h16.51C20.44 8 21 7.44 21 6.75c0-.46-.26-.89-.67-1.1l-7.9-4.16c-.58-.31-1.28-.31-1.86 0z' },
	f: { name: 'Farmacia', color: '#2b8f74', far: 130, path: 'M18.89 5h-.53l.71-1.97c.24-.65-.1-1.37-.75-1.6-.65-.24-1.37.1-1.61.75L15.69 5H5.1a2 2 0 0 0-1.9 2.63L5 13l-1.79 5.37C2.77 19.66 3.74 21 5.1 21h13.78c1.36 0 2.33-1.34 1.9-2.63L19 13l1.78-5.37C21.21 6.34 20.25 5 18.89 5zM15 14h-2v2c0 .55-.45 1-1 1s-1-.45-1-1v-2H9c-.55 0-1-.45-1-1s.45-1 1-1h2v-2c0-.55.45-1 1-1s1 .45 1 1v2h2c.55 0 1 .45 1 1s-.45 1-1 1z' },
	o: { name: 'Hotel', color: '#b84c86', far: 140, path: 'M7 13c1.66 0 3-1.34 3-3S8.66 7 7 7s-3 1.34-3 3 1.34 3 3 3zm12-6h-6c-1.1 0-2 .9-2 2v5H3V6c0-.55-.45-1-1-1s-1 .45-1 1v13c0 .55.45 1 1 1s1-.45 1-1v-2h18v2c0 .55.45 1 1 1s1-.45 1-1v-8c0-2.21-1.79-4-4-4z' },
	r: { name: 'Restaurante', color: '#c9731d', far: 190, path: 'M16 6v6c0 1.1.9 2 2 2h1v7c0 .55.45 1 1 1s1-.45 1-1V3.13c0-.65-.61-1.13-1.24-.98C17.6 2.68 16 4.51 16 6zm-5 3H9V3c0-.55-.45-1-1-1s-1 .45-1 1v6H5V3c0-.55-.45-1-1-1s-1 .45-1 1v6c0 2.21 1.79 4 4 4v8c0 .55.45 1 1 1s1-.45 1-1v-8c2.21 0 4-1.79 4-4V3c0-.55-.45-1-1-1s-1 .45-1 1v6z' },
	k: { name: 'Tienda', color: '#2f6fc4', far: 190, path: 'm21.9 7.89-1.05-3.37c-.22-.9-1-1.52-1.91-1.52H5.05c-.9 0-1.69.63-1.9 1.52L2.1 7.89c-.46 1.97.85 3.11.9 3.17V19c0 1.1.9 2 2 2h14c1.1 0 2-.9 2-2v-7.94c1.12-1.12 1.09-2.41.9-3.17zM13 5h1.96l.54 3.52c.09.71-.39 1.48-1.28 1.48-.67 0-1.22-.59-1.22-1.31V5zM6.44 8.86c-.08.65-.6 1.14-1.21 1.14-.93 0-1.35-.97-1.19-1.64L5.05 5h1.97l-.58 3.86zM11 8.69c0 .72-.55 1.31-1.29 1.31-.75 0-1.3-.7-1.22-1.48L9.04 5H11v3.69zM18.77 10c-.61 0-1.14-.49-1.21-1.14L16.98 5l1.93-.01 1.05 3.37c.16.67-.25 1.64-1.19 1.64z' },
};

export interface Label {
	key: string;
	text: string;
	at: Point;
	/** Inclinación en grados, siempre legible de izquierda a derecha. */
	angle: number;
	level: 0 | 1 | 2 | 3;
	/** Metros rectos de calle a cada lado del punto: si el nombre no entra, no se pone. */
	room: number;
	/** Tipo de lugar; vacío = calle o departamento. */
	kind: string;
}

const METERS = 111_320;
/** Una calle ofrece un sitio para su nombre cada tantos metros. */
const STEP = 30;
const HALVES = [22, 34, 42, 50, 70, 95, 130, 180, 260, 380] as const;
const importance = [120, 60, -50, -130] as const;

/** Como se escribe en las calles del Perú: más corto, y entra en más sitios. */
export function shortStreet(name: string): string {
	return name
		.replace(/^avenida\b/iu, 'Av.')
		.replace(/^jir[oó]n\b/iu, 'Jr.')
		.replace(/^pasaje\b/iu, 'Psje.')
		.replace(/^prolongaci[oó]n\b/iu, 'Prol.')
		.replace(/^carretera\b/iu, 'Carr.')
		.replace(/^(Prol\.) avenida\b/iu, '$1 Av.')
		.replace(/^(Prol\.) jir[oó]n\b/iu, '$1 Jr.');
}

type Flat = readonly [x: number, y: number];

/** Une los tramos seguidos de una misma calle. */
function chains(parts: Flat[][]): Flat[][] {
	const rest = parts.map((part) => [...part]);
	const same = (a: Flat, b: Flat): boolean => Math.abs(a[0] - b[0]) < 0.6 && Math.abs(a[1] - b[1]) < 0.6;
	const out: Flat[][] = [];
	for (let chain = rest.pop(); chain; chain = rest.pop()) {
		for (let grew = true; grew; ) {
			grew = false;
			for (let i = 0; i < rest.length; i += 1) {
				const other = rest[i]!;
				if (same(chain.at(-1)!, other[0]!)) chain.push(...other.slice(1));
				else if (same(chain.at(-1)!, other.at(-1)!)) chain.push(...other.reverse().slice(1));
				else if (same(chain[0]!, other.at(-1)!)) chain.unshift(...other.slice(0, -1));
				else if (same(chain[0]!, other[0]!)) chain.unshift(...other.reverse().slice(0, -1));
				else continue;
				rest.splice(i, 1);
				grew = true;
				break;
			}
		}
		out.push(chain);
	}
	return out;
}

/** La calle de la dirección va antes que todas: es la que el cliente busca. «Pje. Porvenir 149» → «Psje. Porvenir». */
export function ownStreetFirst(labels: readonly Label[], address: string): Label[] {
	const plain = (text: string): string => text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
	// Solo hasta la primera coma: «Huancayo» también es el nombre de una calle.
	const words = ` ${plain(address.split(',')[0]!).replace(/[^a-z0-9]+/g, ' ')} `;
	const own = ({ kind, text }: Label): boolean => {
		const name = plain(text).replace(/^(?:av|jr|psje|prol|carr|calle)\b\.? */, '').replace(/[^a-z0-9]+/g, ' ').trim();
		return kind === '' && name.length > 3 && words.includes(` ${name} `);
	};
	return [...labels.filter(own), ...labels.filter((label) => !own(label))];
}

/** Sitios posibles para cada nombre, primero los que más ayudan a ubicarse. */
export function mapLabels(map: Pick<StreetMap, 'center' | 'streets' | 'places'>): Label[] {
	const found: (Label & { rank: number })[] = [];
	const [lat0, lng0] = map.center;
	const east = METERS * Math.cos((lat0 * Math.PI) / 180);
	const flat = ([lat, lng]: Point): Flat => [(lng - lng0) * east, (lat - lat0) * METERS];
	const back = ([x, y]: Flat): Point => [lat0 + y / METERS, lng0 + x / east];
	const streets = new Map<string, { level: Label['level']; parts: Flat[][] }>();
	for (const { name, level, points } of map.streets) {
		if (name === '') continue;
		const street = streets.get(name) ?? { level, parts: [] };
		street.level = Math.max(street.level, level) as Label['level'];
		street.parts.push(points.map(flat));
		streets.set(name, street);
	}
	for (const [name, { level, parts }] of streets) {
		const text = shortStreet(name);
		for (const chain of chains(parts)) {
			const along = [0];
			for (let i = 1; i < chain.length; i += 1) along.push(along[i - 1]! + Math.hypot(chain[i]![0] - chain[i - 1]![0], chain[i]![1] - chain[i - 1]![1]));
			const total = along.at(-1)!;
			const point = (distance: number): Flat => {
				let i = 1;
				while (i < along.length - 1 && along[i]! < distance) i += 1;
				const part = (distance - along[i - 1]!) / (along[i]! - along[i - 1]! || 1);
				return [chain[i - 1]![0] + (chain[i]![0] - chain[i - 1]![0]) * part, chain[i - 1]![1] + (chain[i]![1] - chain[i - 1]![1]) * part];
			};
			for (let spot = STEP / 2; spot < total; spot += STEP) {
				let best: { a: Flat; b: Flat; room: number } | null = null;
				for (const half of HALVES) {
					if (spot - half < 0 || spot + half > total) break;
					const a = point(spot - half);
					const b = point(spot + half);
					const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
					const straight = [point(spot), ...chain.filter((_, i) => along[i]! > spot - half && along[i]! < spot + half)].every(
						(p) => Math.abs((b[0] - a[0]) * (a[1] - p[1]) - (a[0] - p[0]) * (b[1] - a[1])) / length <= 3.5
					);
					if (!straight) break;
					best = { a, b, room: half };
				}
				if (!best) continue;
				const { a, b, room } = best;
				const middle: Flat = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
				let angle = (Math.atan2(a[1] - b[1], b[0] - a[0]) * 180) / Math.PI;
				if (angle > 90) angle -= 180;
				else if (angle <= -90) angle += 180;
				const at = back(middle);
				found.push({ key: `${name}|${Math.round(middle[0])}|${Math.round(middle[1])}`, text, at, angle, level, room, kind: '', rank: Math.hypot(...middle) + importance[level] - Math.min(room, 90) });
			}
		}
	}
	for (const { name, point, kind } of map.places) {
		const [x, y] = flat(point);
		found.push({ key: `${kind}:${name}|${Math.round(x)}|${Math.round(y)}`, text: name, at: point, angle: 0, level: 1, room: Infinity, kind, rank: Math.hypot(x, y) + (PLACE_ICONS[kind]?.far ?? 190) });
	}
	return found.sort((a, b) => a.rank - b.rank).map(({ rank: _rank, ...label }) => label);
}

export type Box = readonly [left: number, top: number, right: number, bottom: number];
export interface View {
	width: number;
	height: number;
	/** Metros por píxel. */
	scale: number;
	/** Posición en pantalla. */
	place: (point: Point) => Flat;
	/** Partes tapadas por los botones y el rótulo de la agencia, y el pin. */
	covered: readonly Box[];
	measure: (text: string) => number;
}
export interface Placed {
	label: Label;
	lines: string[];
	/** Dónde va el nombre respecto al icono; `solo` = no cabía y queda el icono. */
	side: 'abajo' | 'derecha' | 'izquierda' | 'solo';
	/** Todo lo que ocupa, y sus partes (icono y texto). */
	box: Box;
	boxes: readonly Box[];
}

const CELL = 6;
/** Lado del icono de un lugar y alto de cada línea de texto, en píxeles. */
export const ICON = 18;
export const LINE = 12;
const WRAP = 104;
/** Una avenida larga repite su nombre, pero no al lado. */
const REPEAT = 230;
/** El mismo tipo de comercio no se amontona. */
const CROWD = 26;

function wrap(text: string, measure: View['measure']): string[] {
	const lines: string[] = [];
	for (const word of text.split(' ')) {
		const last = lines.at(-1);
		if (last !== undefined && measure(`${last} ${word}`) <= WRAP) lines[lines.length - 1] = `${last} ${word}`;
		else lines.push(word);
	}
	return lines;
}

/** Elige los nombres que se escriben. `shown` son los que ya estaban: al mover el mapa se quedan quietos. */
export function layoutLabels(labels: readonly Label[], view: View, shown: ReadonlySet<string> = new Set()): Placed[] {
	// Rejilla de casillas ocupadas; lo que cae fuera de ella está lejos de la pantalla y no estorba.
	const x0 = Math.floor((-view.width * 0.4 - WRAP) / CELL);
	const y0 = Math.floor((-view.height * 0.4 - WRAP) / CELL);
	const columns = Math.ceil((view.width * 1.4 + WRAP) / CELL) - x0;
	const rows = Math.ceil((view.height * 1.4 + WRAP) / CELL) - y0;
	const taken = new Uint8Array(columns * rows);
	/** ¿Hay algo en esas casillas? Con `mark`, las ocupa. */
	const busy = ([left, top, right, bottom]: Box, mark: boolean): boolean => {
		const x1 = Math.min(columns - 1, Math.floor(right / CELL) - x0);
		const y1 = Math.min(rows - 1, Math.floor(bottom / CELL) - y0);
		for (let y = Math.max(0, Math.floor(top / CELL) - y0); y <= y1; y += 1) {
			for (let x = Math.max(0, Math.floor(left / CELL) - x0); x <= x1; x += 1) {
				if (mark) taken[y * columns + x] = 1;
				else if (taken[y * columns + x]) return true;
			}
		}
		return false;
	};
	for (const box of view.covered) busy(box, true);
	const placed: Placed[] = [];
	const streets = new Map<string, Flat[]>();
	const wide = new Map<string, number>();
	const width = (text: string): number => {
		let value = wide.get(text);
		if (value === undefined) wide.set(text, (value = view.measure(text)));
		return value;
	};
	const attempt = (label: Label): void => {
		const [x, y] = view.place(label.at);
		// Un poco más allá de la pantalla también, para que al arrastrar ya haya nombres.
		if (x < -view.width * 0.4 || x > view.width * 1.4 || y < -view.height * 0.4 || y > view.height * 1.4) return;
		const street = label.kind === '';
		let lines = [label.text];
		let tries: { side: Placed['side']; lines: string[]; boxes: Box[]; box: Box }[];
		if (street) {
			const long = width(label.text) + 6;
			if ((long / 2) * view.scale > label.room) return;
			if (streets.get(label.text)?.some((other) => Math.hypot(other[0] - x, other[1] - y) < REPEAT)) return;
			const turn = (label.angle * Math.PI) / 180;
			const dx = Math.cos(turn);
			const dy = Math.sin(turn);
			const steps = Math.ceil(long / 8);
			const boxes = Array.from({ length: steps + 1 }, (_, i) => {
				const far = (i / steps - 0.5) * long;
				return [x + dx * far - 5, y + dy * far - 5, x + dx * far + 5, y + dy * far + 5] as const;
			});
			const halfW = (Math.abs(dx) * long) / 2 + 6;
			const halfH = (Math.abs(dy) * long) / 2 + 6;
			tries = [{ side: 'abajo', lines, boxes, box: [x - halfW, y - halfH, x + halfW, y + halfH] }];
		} else {
			lines = wrap(label.text, width);
			if (lines.length > 3) return;
			const common = 'kro'.includes(label.kind);
			if (common && placed.some(({ label: other }) => other.kind === label.kind && Math.hypot(...[0, 1].map((i) => view.place(other.at)[i]! - (i ? y : x))) < CROWD + ICON)) return;
			const wideText = Math.max(...lines.map(width)) + 2;
			const tall = lines.length * LINE;
			const arm = ICON / 2 + 1;
			const icon: Box = [x - arm, y - arm, x + arm, y + arm];
			const text: [Placed['side'], Box][] = [
				['abajo', [x - wideText / 2, y + arm, x + wideText / 2, y + arm + tall + 1]],
				['derecha', [x + arm + 1, y - tall / 2, x + arm + 1 + wideText, y + tall / 2]],
				['izquierda', [x - arm - 1 - wideText, y - tall / 2, x - arm - 1, y + tall / 2]]
			];
			tries = text.map(([side, words]) => ({
				side,
				lines,
				boxes: [icon, words],
				box: [Math.min(icon[0], words[0]), Math.min(icon[1], words[1]), Math.max(icon[2], words[2]), Math.max(icon[3], words[3])]
			}));
			// Un colegio o un hospital orientan aunque solo se vea su icono; una tienda sin nombre, no.
			if (!common) tries.push({ side: 'solo', lines: [], boxes: [icon], box: icon });
		}
		for (const { side, lines: rows, boxes, box } of tries) {
			const inside = box[0] >= 2 && box[1] >= 2 && box[2] <= view.width - 2 && box[3] <= view.height - 2;
			const outside = box[2] <= 0 || box[3] <= 0 || box[0] >= view.width || box[1] >= view.height;
			// Ni medio nombre: o entra entero o se guarda para cuando se arrastre hasta ahí.
			if (!inside && !outside) continue;
			if (boxes.some((part) => busy(part, false))) continue;
			for (const part of boxes) busy(part, true);
			if (street) streets.set(label.text, [...(streets.get(label.text) ?? []), [x, y]]);
			placed.push({ label, lines: rows, side, box, boxes });
			return;
		}
	};
	if (shown.size > 0) for (const label of labels) if (shown.has(label.key)) attempt(label);
	for (const label of labels) if (!shown.has(label.key)) attempt(label);
	return placed;
}
