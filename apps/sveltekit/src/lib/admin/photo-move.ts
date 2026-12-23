/**
 * Mover y acercar una foto dentro de su marco cuadrado, como en Canva. Las cuentas usan el lado del marco
 * como unidad (1 = todo el marco) y su centro como origen, así valen para cualquier tamaño de pantalla.
 */
import type { PhotoFrame } from './images.ts';

export interface PhotoSize {
	readonly width: number;
	readonly height: number;
}
export interface Point {
	x: number;
	y: number;
}
/** Dónde está el centro de la foto respecto al del marco, y cuánto se acercó. */
interface View extends Point {
	zoom: number;
}

export const maxZoom = 3;
/** Una foto sin margen (por ejemplo, cuadrada) se acerca sola al moverla, pero no más que esto. */
export const maxAutoZoom = 1.6;
/** Con menos margen que este (parte del marco) se considera que la foto no se puede mover en esa dirección. */
const tight = 0.04;

const clamp = (value: number, limit: number) => Math.max(-limit, Math.min(limit, value));
/** Lado de la foto en marcos, con ese acercamiento. */
const sideOf = (photo: PhotoSize, axis: 'width' | 'height', zoom: number) => (photo[axis] / Math.min(photo.width, photo.height)) * zoom;
/** Cuánto puede alejarse el centro de la foto sin dejar bordes vacíos. */
const slackOf = (photo: PhotoSize, axis: 'width' | 'height', zoom: number) => Math.max(0, (sideOf(photo, axis, zoom) - 1) / 2);

function viewOf(photo: PhotoSize, frame: PhotoFrame): View {
	return {
		zoom: frame.zoom,
		x: slackOf(photo, 'width', frame.zoom) * (1 - frame.x / 50),
		y: slackOf(photo, 'height', frame.zoom) * (1 - frame.y / 50)
	};
}
function frameOf(photo: PhotoSize, view: View): PhotoFrame {
	const zoom = Math.round(Math.max(1, Math.min(maxZoom, view.zoom)) * 1000) / 1000;
	const percent = (center: number, slack: number) => (slack < 0.0005 ? 50 : Math.round((1 - clamp(center, slack) / slack) * 5000) / 100);
	return { zoom, x: percent(view.x, slackOf(photo, 'width', zoom)), y: percent(view.y, slackOf(photo, 'height', zoom)) };
}

/** Direcciones en las que la foto no tiene margen y habrá que acercarla para poder moverla. */
export function tightAxes(photo: PhotoSize, frame: PhotoFrame, moved: Point): { x: boolean; y: boolean } {
	const x = slackOf(photo, 'width', frame.zoom) < tight;
	const y = slackOf(photo, 'height', frame.zoom) < tight;
	// Con margen en una sola dirección, solo cuenta si el gesto va claramente hacia la otra.
	if (x && !y) return { x: Math.abs(moved.x) > Math.abs(moved.y) * 1.5, y: false };
	if (y && !x) return { x: false, y: Math.abs(moved.y) > Math.abs(moved.x) * 1.5 };
	return { x, y };
}

/** Mueve la foto; en las direcciones `grow` se acerca lo justo para no dejar bordes vacíos. */
export function movePhoto(photo: PhotoSize, frame: PhotoFrame, moved: Point, grow = { x: false, y: false }): PhotoFrame {
	const from = viewOf(photo, frame);
	const needed = (axis: 'width' | 'height', center: number) => (1 + 2 * Math.abs(center)) / sideOf(photo, axis, 1);
	const wanted = Math.max(grow.x ? needed('width', from.x + moved.x) : 1, grow.y ? needed('height', from.y + moved.y) : 1);
	const zoom = Math.max(from.zoom, Math.min(maxAutoZoom, wanted));
	const ratio = zoom / from.zoom;
	return frameOf(photo, { zoom, x: from.x * ratio + moved.x, y: from.y * ratio + moved.y });
}

/** Acerca o aleja `factor` veces dejando quieto el punto `at` (los dedos, el cursor o el centro). */
export function zoomPhoto(photo: PhotoSize, frame: PhotoFrame, factor: number, at: Point = { x: 0, y: 0 }): PhotoFrame {
	const from = viewOf(photo, frame);
	const zoom = Math.max(1, Math.min(maxZoom, from.zoom * factor));
	const ratio = zoom / from.zoom;
	return frameOf(photo, { zoom, x: at.x + (from.x - at.x) * ratio, y: at.y + (from.y - at.y) * ratio });
}

/** Posición y tamaño de la foto entera, en % del marco: lo que sobra queda fuera. */
export function photoBoxStyle(photo: PhotoSize, frame: PhotoFrame): string {
	const { x, y, zoom } = viewOf(photo, frame);
	const [width, height] = [sideOf(photo, 'width', zoom), sideOf(photo, 'height', zoom)];
	const percent = (value: number) => `${Math.round(value * 1e5) / 1e3}%`;
	return `width:${percent(width)};height:${percent(height)};left:${percent(0.5 + x - width / 2)};top:${percent(0.5 + y - height / 2)}`;
}

export const sameFrame = (a: PhotoFrame, b: PhotoFrame) => a.zoom === b.zoom && a.x === b.x && a.y === b.y;
