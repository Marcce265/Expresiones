/**
 * El mapa en dos lienzos: el plano (casas, calles, parques) y los nombres. Todo se convierte una sola vez en
 * trazos guardados; al arrastrar no se repinta nada y al acercar el celular solo agranda el dibujo ya hecho.
 */
import type * as Leaflet from 'leaflet';
import type { Point, StreetMap } from './calles.ts';
import type { Placed } from './rotulos.ts';
import { paintLabel, type Sprite } from './tinta.ts';

export type Spot = readonly [x: number, y: number];

/** Posición en el mundo entero dibujado a zoom 0 (256 px), igual que la calcula Leaflet. */
export function world([lat, lng]: Point): Spot {
	const sin = Math.sin((lat * Math.PI) / 180);
	return [256 * (lng / 360 + 0.5), 128 - (64 / Math.PI) * Math.log((1 + sin) / (1 - sin))];
}

interface Shape {
	path: Path2D;
	color: string;
	/** Grosor en píxeles según el zoom; sin esto, se rellena. */
	width?: (zoom: number) => number;
	/** Solo de cerca. */
	near?: true;
}
export interface Plan {
	origin: Spot;
	/** Los trazos están a esta escala respecto al mundo a zoom 0. */
	scale: number;
	back: string;
	shapes: Shape[];
}

const ROAD = [2.4, 6, 9, 12] as const;
/** Ancho de la calle según el zoom, para que siempre se lea como calle. */
const road = (level: number, edge: boolean) => (zoom: number): number => Math.max(1.2, ROAD[level]! * 2 ** ((zoom - 17) * 0.75)) + (edge ? 2 : 0);

function tracer(center: Point, zoom: number): { origin: Spot; scale: number; lines: (list: readonly Point[][]) => Path2D; areas: (list: readonly Point[][]) => Path2D } {
	const origin = world(center);
	const scale = 2 ** zoom;
	const flat = (point: Point): Spot => {
		const [x, y] = world(point);
		return [(x - origin[0]) * scale, (y - origin[1]) * scale];
	};
	const trace = (path: Path2D, spots: readonly Spot[]): void => spots.forEach(([x, y], index) => (index ? path.lineTo(x, y) : path.moveTo(x, y)));
	return {
		origin,
		scale,
		lines: (list) => {
			const path = new Path2D();
			for (const points of list) trace(path, points.map(flat));
			return path;
		},
		areas: (list) => {
			const path = new Path2D();
			for (const points of list) {
				const spots = points.map(flat);
				// Todas con el mismo giro: donde dos se montan se ve una sola, no un hueco.
				const turn = spots.reduce((sum, [x, y], i) => sum + x * spots[(i + 1) % spots.length]![1] - spots[(i + 1) % spots.length]![0] * y, 0);
				trace(path, turn < 0 ? spots.reverse() : spots);
				path.closePath();
			}
			return path;
		}
	};
}

export function streetPlan(map: StreetMap): Plan {
	const { origin, scale, lines, areas } = tracer(map.center, 17);
	const shapes: Shape[] = [];
	if (map.campus.length) shapes.push({ path: areas(map.campus), color: '#f1e2dd' });
	if (map.parks.length) shapes.push({ path: areas(map.parks), color: '#d3e6c8' });
	if (map.water.length) shapes.push({ path: areas(map.water), color: '#b9dcea' });
	if (map.waterways.length) shapes.push({ path: lines(map.waterways), color: '#b9dcea', width: () => 7 });
	if (map.buildings.length) {
		const path = areas(map.buildings);
		shapes.push({ path, color: '#ebe0d6', near: true }, { path, color: '#dccdc1', width: () => 1, near: true });
	}
	const roads = [0, 1, 2, 3].map((level) => ({ level, path: lines(map.streets.filter((street) => street.level === level).map((street) => street.points)) }));
	// Primero todos los bordes y encima los rellenos: así los cruces quedan abiertos.
	for (const { level, path } of roads) shapes.push({ path, color: level === 3 ? '#e3b96f' : '#dccfc4', width: road(level, true) });
	for (const { level, path } of roads) shapes.push({ path, color: level === 3 ? '#ffe2a6' : '#ffffff', width: road(level, false) });
	return { origin, scale, back: '#f6f0ea', shapes };
}

export function countryPlan(center: Point, rings: readonly Point[][]): Plan {
	const { origin, scale, areas } = tracer(center, 7);
	const path = areas(rings);
	return { origin, scale, back: '#d9e9ee', shapes: [{ path, color: '#fffdfb' }, { path, color: '#dccfc4', width: () => 1.2 }] };
}

/** Lo dibujado sobra por los cuatro lados en esta parte de la pantalla: arrastrar no descubre vacío. */
const SPARE = 0.5;

export interface Ground {
	canvas: HTMLCanvasElement;
	show: (plan: Plan | null) => void;
	/** Esquina de lo dibujado (mundo a zoom 0) y el zoom con que se dibujó. */
	corner: () => { at: Spot; zoom: number };
}

/** El plano: se repinta al soltar el zoom o si queda poco dibujado por delante, nunca en cada cuadro. */
export function createGround(L: typeof Leaflet, map: Leaflet.Map, pane: string): Ground {
	const canvas = L.DomUtil.create('canvas', 'leaflet-zoom-animated', map.getPane(pane));
	const ink = canvas.getContext('2d', { alpha: false });
	// Más nitidez que esta no se nota en casas y calles, y pesa el doble en la memoria del celular.
	const ratio = window.devicePixelRatio > 1 ? 2 : 1;
	let plan: Plan | null = null;
	let at: Spot = [0, 0];
	let zoom = 0;
	let wide = 0;
	let tall = 0;
	let seat = { x: 0, y: 0, grow: 1 };

	const seatAt = (to: number, origin: Leaflet.Point): typeof seat => ({ x: at[0] * 2 ** to - origin.x, y: at[1] * 2 ** to - origin.y, grow: 2 ** (to - zoom) });
	const settle = (next: typeof seat): void => {
		seat = next;
		const round = (value: number): number => Math.round(value * 100) / 100;
		L.DomUtil.setTransform(canvas, L.point(round(seat.x), round(seat.y)), seat.grow);
	};
	/** Píxeles ya dibujados que quedan fuera de la vista, por el lado más justo. */
	function spare(): number {
		const view = map.containerPointToLayerPoint([0, 0]);
		const size = map.getSize();
		return Math.min(view.x - seat.x, view.y - seat.y, seat.x + wide * seat.grow - view.x - size.x, seat.y + tall * seat.grow - view.y - size.y);
	}
	function draw(): void {
		if (!ink) return;
		const size = map.getSize();
		const origin = map.getPixelOrigin();
		const corner = map.containerPointToLayerPoint(size.multiplyBy(-SPARE)).round();
		zoom = map.getZoom();
		wide = Math.round(size.x * (1 + 2 * SPARE));
		tall = Math.round(size.y * (1 + 2 * SPARE));
		if (canvas.width !== wide * ratio || canvas.height !== tall * ratio) {
			canvas.width = wide * ratio;
			canvas.height = tall * ratio;
			canvas.style.width = `${wide}px`;
			canvas.style.height = `${tall}px`;
		}
		const world0 = 2 ** zoom;
		at = [(origin.x + corner.x) / world0, (origin.y + corner.y) / world0];
		settle({ x: corner.x, y: corner.y, grow: 1 });
		ink.setTransform(1, 0, 0, 1, 0, 0);
		ink.fillStyle = plan?.back ?? '#e6eef0';
		ink.fillRect(0, 0, canvas.width, canvas.height);
		if (!plan) return;
		const grow = world0 / plan.scale;
		ink.setTransform(ratio * grow, 0, 0, ratio * grow, ratio * (plan.origin[0] - at[0]) * world0, ratio * (plan.origin[1] - at[1]) * world0);
		ink.lineCap = 'round';
		ink.lineJoin = 'round';
		// Se guardan unos 460 m a la redonda de casas: solo se muestran si llenan lo que se ve.
		const view = map.getBounds();
		const near = zoom >= 16.2 || map.distance([view.getSouth(), view.getWest()], [view.getNorth(), view.getWest()]) <= 940;
		for (const { path, color, width, near: close } of plan.shapes) {
			if (close && !near) continue;
			if (width) {
				ink.strokeStyle = color;
				ink.lineWidth = width(zoom) / grow;
				ink.stroke(path);
			} else {
				ink.fillStyle = color;
				ink.fill(path);
			}
		}
	}
	map.on('zoom', () => {
		settle(seatAt(map.getZoom(), map.getPixelOrigin()));
		if (spare() < 0) draw();
	});
	map.on('zoomanim', ({ center, zoom: to }: Leaflet.ZoomAnimEvent) => {
		const origin = map.project(center, to).subtract(map.getSize().divideBy(2)).add(L.DomUtil.getPosition(map.getPane('mapPane')!)).round();
		settle(seatAt(to, origin));
	});
	map.on('move', () => {
		if (seat.grow === 1 && spare() < 0) draw();
	});
	map.on('moveend', () => {
		if (Math.abs(map.getZoom() - zoom) > 1e-6 || spare() < Math.min(wide, tall) * 0.08) draw();
	});
	map.on('resize', draw);
	return {
		canvas,
		show(next) {
			plan = next;
			draw();
		},
		corner: () => ({ at, zoom })
	};
}

/** Lo mismo para los nombres: algo de sobra para que al arrastrar ya estén escritos. */
const NAMES_SPARE = 0.4;
const FADE_MS = 180;
/** Lo que se puede gastar por cuadro en pintar nombres nuevos: el resto espera al siguiente. */
const BUDGET_MS = 4;

export interface Names {
	canvas: HTMLCanvasElement;
	/** Nombres escritos ahora mismo. */
	keys: () => string[];
	/** Escribe estos y retira los demás; `only` = solo retirar. */
	write: (next: readonly Placed[], font: string, measure: (text: string) => number, only?: boolean) => void;
	clear: () => void;
	stop: () => void;
}

/** Los nombres e iconos, siempre del mismo tamaño: en un gesto solo se reacomodan las imágenes ya pintadas. */
export function createNames(L: typeof Leaflet, map: Leaflet.Map, pane: string, ground: Ground): Names {
	const canvas = L.DomUtil.create('canvas', '', map.getPane(pane));
	const ink = canvas.getContext('2d');
	const ratio = Math.min(3, Math.max(2, window.devicePixelRatio || 1));
	const calm = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
	const written = new Map<string, { spot: Spot; sprite: Sprite | null; since: number; make: () => Sprite }>();
	/** Imágenes ya pintadas: un nombre que vuelve no se dibuja de nuevo. */
	const sprites = new Map<string, Sprite>();
	let frame = 0;
	let gliding = false;

	const idOf = ({ label, side }: Placed): string => `${label.key}|${side}`;
	function paint(now: number): boolean {
		if (!ink) return false;
		const size = map.getSize();
		const wide = Math.round(size.x * (1 + 2 * NAMES_SPARE));
		const tall = Math.round(size.y * (1 + 2 * NAMES_SPARE));
		if (canvas.width !== Math.round(wide * ratio) || canvas.height !== Math.round(tall * ratio)) {
			canvas.width = Math.round(wide * ratio);
			canvas.height = Math.round(tall * ratio);
			canvas.style.width = `${wide}px`;
			canvas.style.height = `${tall}px`;
		}
		const corner = map.containerPointToLayerPoint(size.multiplyBy(-NAMES_SPARE)).round();
		L.DomUtil.setPosition(canvas, corner);
		ink.setTransform(1, 0, 0, 1, 0, 0);
		ink.clearRect(0, 0, canvas.width, canvas.height);
		let place: (spot: Spot) => Spot;
		if (gliding) {
			// El navegador está agrandando el plano: los nombres van exactamente donde va él.
			const { a, e, f } = new DOMMatrixReadOnly(getComputedStyle(ground.canvas).transform);
			const { at, zoom } = ground.corner();
			const grow = a * 2 ** zoom;
			place = ([x, y]) => [e + (x - at[0]) * grow - corner.x, f + (y - at[1]) * grow - corner.y];
		} else {
			const grow = 2 ** map.getZoom();
			const origin = map.getPixelOrigin();
			place = ([x, y]) => [x * grow - origin.x - corner.x, y * grow - origin.y - corner.y];
		}
		let busy = false;
		for (const [key, item] of written) {
			if (!item.sprite) {
				if (performance.now() - now > BUDGET_MS) {
					busy = true;
					continue;
				}
				item.sprite = item.make();
				item.since = now;
				sprites.set(key, item.sprite);
			}
			const { spot, sprite, since } = item;
			const [x, y] = place(spot);
			const seen = calm ? 1 : Math.min(1, Math.max(0, now - since) / FADE_MS);
			busy ||= seen < 1;
			ink.globalAlpha = seen;
			ink.drawImage(sprite.image, Math.round((x + sprite.x) * ratio), Math.round((y + sprite.y) * ratio));
		}
		return busy;
	}
	function run(): void {
		cancelAnimationFrame(frame);
		frame = 0;
		if (paint(performance.now()) || gliding) frame = requestAnimationFrame(run);
	}
	map.on('zoomanim', () => {
		gliding = true;
		cancelAnimationFrame(frame);
		frame = requestAnimationFrame(run);
	});
	map.on('zoom', () => {
		gliding = false;
		run();
	});
	return {
		canvas,
		keys: () => [...written.keys()],
		write(next, font, measure, only = false) {
			const keep = new Set(next.map(idOf));
			for (const key of written.keys()) if (!keep.has(key)) written.delete(key);
			if (!only) {
				const now = performance.now();
				for (const item of next) {
					const key = idOf(item);
					if (written.has(key)) continue;
					written.set(key, { spot: world(item.label.at), sprite: sprites.get(key) ?? null, since: now, make: () => paintLabel(item, font, measure, ratio) });
				}
				// No se acumulan: en celulares con poca memoria cada imagen cuenta.
				if (sprites.size > 120) for (const key of sprites.keys()) if (!written.has(key)) sprites.delete(key);
			}
			canvas.dataset.nombres = String(written.size);
			if (!gliding) run();
		},
		clear() {
			written.clear();
			sprites.clear();
			canvas.dataset.nombres = '0';
			run();
		},
		stop: () => cancelAnimationFrame(frame)
	};
}
