import { describe, expect, it } from 'vitest';
import { frameRect, isFramed, type PhotoFrame } from '../../src/lib/admin/images.ts';
import { maxAutoZoom, maxZoom, movePhoto, photoBoxStyle, tightAxes, zoomPhoto } from '../../src/lib/admin/photo-move.ts';

const whole: PhotoFrame = { zoom: 1, x: 50, y: 50 };
const tall = { width: 3000, height: 4000 };
const wide = { width: 4000, height: 3000 };
const square = { width: 1000, height: 1000 };
/** Bordes de la foto en % del marco. */
const edges = (photo: { width: number; height: number }, frame: PhotoFrame) => {
	const [width, height, left, top] = photoBoxStyle(photo, frame).match(/-?[\d.]+(?=%)/g)!.map(Number) as [number, number, number, number];
	return { left, top, right: left + width, bottom: top + height };
};

describe('mover la foto', () => {
	it('una foto vertical se mueve de arriba abajo sin acercarla', () => {
		const moved = movePhoto(tall, whole, { x: 0, y: 0.1 });
		expect(moved).toEqual({ zoom: 1, x: 50, y: 20 });
		expect(movePhoto(tall, moved, { x: 0, y: -0.1 })).toEqual(whole);
		// Un temblor hacia el lado no la acerca.
		expect(movePhoto(tall, whole, { x: 0.05, y: 0.1 }, tightAxes(tall, whole, { x: 0.05, y: 0.1 })).zoom).toBe(1);
	});
	it('la foto sigue al dedo: lo que se movió en pantalla es lo que cambia el recorte', () => {
		const moved = movePhoto(tall, whole, { x: 0, y: 0.1 });
		const [before, after] = [frameRect(3000, 4000, whole), frameRect(3000, 4000, moved)];
		expect(before.top - after.top).toBe(300);
		expect(after.side).toBe(3000);
	});
	it('una foto cuadrada se acerca sola lo justo, y vuelve si se regresa', () => {
		const moved = { x: 0.1, y: 0 };
		const grow = tightAxes(square, whole, moved);
		expect(grow).toEqual({ x: true, y: true });
		const result = movePhoto(square, whole, moved, grow);
		expect(result.zoom).toBeCloseTo(1.2, 3);
		expect(edges(square, result).left).toBeCloseTo(0, 1);
		expect(movePhoto(square, whole, { x: 0, y: 0 }, grow)).toEqual(whole);
		expect(movePhoto(square, whole, { x: 5, y: 5 }, grow).zoom).toBe(maxAutoZoom);
	});
	it('una foto vertical llevada claramente a un lado también se acerca lo justo', () => {
		const moved = { x: 0.1, y: 0.01 };
		expect(tightAxes(tall, whole, moved)).toEqual({ x: true, y: false });
		expect(movePhoto(tall, whole, moved, { x: true, y: false }).zoom).toBeCloseTo(1.2, 3);
	});
	it('acercar deja quieto el punto que está bajo los dedos', () => {
		const at = { x: 0.2, y: -0.1 };
		const zoomed = zoomPhoto(tall, whole, 2, at);
		const spot = (frame: PhotoFrame) => {
			const { left, right, top, bottom } = edges(tall, frame);
			return [((at.x + 0.5) * 100 - left) / (right - left), ((at.y + 0.5) * 100 - top) / (bottom - top)];
		};
		expect(zoomed.zoom).toBe(2);
		for (const [index, value] of spot(whole).entries()) expect(spot(zoomed)[index]).toBeCloseTo(value, 3);
	});
	it('acercar y alejar tienen tope, y alejar del todo vuelve a la foto entera', () => {
		expect(zoomPhoto(tall, whole, 99).zoom).toBe(maxZoom);
		expect(isFramed(zoomPhoto(square, { zoom: 2, x: 10, y: 90 }, 0.01))).toBe(false);
	});
	it('nunca quedan bordes vacíos, con cualquier foto y cualquier gesto', () => {
		for (const photo of [tall, wide, square, { width: 1080, height: 1920 }, { width: 1010, height: 1000 }, { width: 300, height: 4000 }]) {
			let frame = whole;
			for (let index = 0; index < 400; index++) {
				const moved = { x: Math.sin(index * 1.7) * 0.6, y: Math.cos(index * 2.3) * 0.6 };
				frame = index % 3 === 0 ? zoomPhoto(photo, frame, 0.6 + (index % 7) * 0.15, { x: moved.x / 2, y: moved.y / 2 }) : movePhoto(photo, frame, moved, tightAxes(photo, frame, moved));
				const box = edges(photo, frame);
				expect(Math.max(box.left, box.top)).toBeLessThanOrEqual(0.05);
				expect(Math.min(box.right, box.bottom)).toBeGreaterThanOrEqual(99.95);
				const cut = frameRect(photo.width, photo.height, frame);
				expect(Math.min(cut.left, cut.top)).toBeGreaterThanOrEqual(0);
				expect(cut.left + cut.side).toBeLessThanOrEqual(photo.width);
				expect(cut.top + cut.side).toBeLessThanOrEqual(photo.height);
			}
		}
	});
});
