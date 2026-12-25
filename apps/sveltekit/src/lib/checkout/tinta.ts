/**
 * Dibuja los nombres, iconos y pines del mapa como imagen. Algunos navegadores fuerzan un modo oscuro
 * que cambia los colores del texto y de los fondos, pero no los de un lienzo: así el mapa se lee igual en todos.
 */
import { ICON, LINE, PLACE_ICONS, type Placed } from './rotulos.ts';

/** Aire para el borde blanco de las letras. */
const PAD = 3;

/** Imagen ya pintada y dónde va su esquina respecto al punto del mapa. */
export interface Sprite {
	image: HTMLCanvasElement;
	x: number;
	y: number;
}

function sheet(left: number, top: number, right: number, bottom: number, ratio = Math.min(4, Math.max(2, window.devicePixelRatio || 1))): { canvas: HTMLCanvasElement; ink: CanvasRenderingContext2D | null; x: number; y: number } {
	const [x, y, width, height] = [Math.floor(left), Math.floor(top), Math.ceil(right) - Math.floor(left), Math.ceil(bottom) - Math.floor(top)];
	const canvas = document.createElement('canvas');
	canvas.width = width * ratio;
	canvas.height = height * ratio;
	canvas.style.cssText = `position:absolute;left:${x}px;top:${y}px;width:${width}px;height:${height}px`;
	const ink = canvas.getContext('2d');
	ink?.scale(ratio, ratio);
	ink?.translate(-x, -y);
	return { canvas, ink, x, y };
}

/** Texto con borde blanco parejo: se lee encima de casas, calles y parques. */
function write(ink: CanvasRenderingContext2D, text: string, x: number, y: number, color: string): void {
	ink.lineJoin = 'round';
	ink.lineWidth = 3.4;
	ink.strokeStyle = 'rgb(255 255 255 / 0.94)';
	ink.strokeText(text, x, y);
	ink.fillStyle = color;
	ink.fillText(text, x, y);
}

/** El nombre de una calle o un lugar; el punto (0, 0) es su sitio en el mapa. */
export function paintLabel({ label, lines, side }: Placed, font: string, measure: (text: string) => number, ratio: number): Sprite {
	const icon = PLACE_ICONS[label.kind];
	if (!icon) {
		const turn = (label.angle * Math.PI) / 180;
		const long = measure(label.text) / 2 + PAD;
		const tall = LINE / 2 + PAD;
		const halfW = Math.abs(Math.cos(turn)) * long + Math.abs(Math.sin(turn)) * tall;
		const halfH = Math.abs(Math.sin(turn)) * long + Math.abs(Math.cos(turn)) * tall;
		const { canvas, ink, x, y } = sheet(-halfW, -halfH, halfW, halfH, ratio);
		const sprite = { image: canvas, x, y };
		if (!ink) return sprite;
		ink.rotate(turn);
		ink.font = font;
		ink.textAlign = 'center';
		ink.textBaseline = 'middle';
		write(ink, label.text, 0, 0.5, label.level >= 2 ? '#3d2a2c' : '#6d5a55');
		return sprite;
	}
	const arm = ICON / 2 + 1;
	const wide = Math.max(0, ...lines.map(measure)) + PAD;
	const tall = lines.length * LINE;
	const { canvas, ink, x: left, y: up } = sheet(
		side === 'izquierda' ? -arm - wide - 1 : -Math.max(arm, side === 'abajo' ? wide / 2 + 1 : 0),
		side === 'abajo' ? -arm : -Math.max(arm, tall / 2 + 1),
		side === 'derecha' ? arm + wide + 1 : Math.max(arm, side === 'abajo' ? wide / 2 + 1 : 0),
		side === 'abajo' ? arm + tall + 2 : Math.max(arm, tall / 2 + 1),
		ratio
	);
	const sprite = { image: canvas, x: left, y: up };
	if (!ink) return sprite;
	ink.beginPath();
	ink.arc(0, 0, ICON / 2 - 0.5, 0, 2 * Math.PI);
	ink.fillStyle = icon.color;
	ink.fill();
	ink.lineWidth = 1;
	ink.strokeStyle = '#fff';
	ink.stroke();
	ink.save();
	ink.scale(0.5, 0.5);
	ink.translate(-12, -12);
	ink.fillStyle = '#fff';
	ink.fill(new Path2D(icon.path));
	ink.restore();
	ink.font = font;
	ink.textBaseline = 'middle';
	ink.textAlign = side === 'abajo' ? 'center' : side === 'derecha' ? 'left' : 'right';
	const x = side === 'abajo' ? 0 : side === 'derecha' ? arm + 2 : -arm - 2;
	const top = side === 'abajo' ? arm : -tall / 2;
	lines.forEach((line, index) => write(ink, line, x, top + LINE * (index + 0.5) + 0.5, icon.color));
	return sprite;
}

export interface PinStyle {
	width: number;
	height: number;
	fill: string;
	stroke: string;
	strokeWidth: number;
	/** Esquina, como parte del ancho. */
	round: number;
	/** Una letra o la ruta de un icono de 24 × 24. */
	letter?: { text: string; size: number };
	glyph?: { path: string; size: number; color: string };
}

/** Pin con punta; el (0, 0) es su esquina de arriba a la izquierda, como espera Leaflet. */
export function paintPin({ width, height, fill, stroke, strokeWidth, round, letter, glyph }: PinStyle): HTMLCanvasElement {
	const { canvas, ink } = sheet(-4, -4, width + 4, height + 5);
	if (!ink) return canvas;
	const body = height * 0.74;
	const radius = width * round;
	const half = width * 0.16;
	const middle = width / 2;
	const shape = new Path2D(
		`M${radius} 0L${width - radius} 0Q${width} 0 ${width} ${radius}L${width} ${body - radius}Q${width} ${body} ${width - radius} ${body}L${middle + half} ${body}L${middle} ${height}L${middle - half} ${body}L${radius} ${body}Q0 ${body} 0 ${body - radius}L0 ${radius}Q0 0 ${radius} 0Z`
	);
	// La sombra va pintada: como filtro, el celular la recalcula al mover el mapa.
	ink.save();
	ink.shadowColor = 'rgb(0 0 0 / 0.35)';
	ink.shadowBlur = 4;
	ink.shadowOffsetY = 2;
	ink.fillStyle = fill;
	ink.fill(shape);
	ink.restore();
	ink.lineJoin = 'round';
	ink.lineWidth = strokeWidth;
	ink.strokeStyle = stroke;
	ink.stroke(shape);
	if (letter) {
		ink.font = `italic 900 ${letter.size}px Montserrat, sans-serif`;
		ink.textAlign = 'center';
		ink.fillStyle = '#fff';
		ink.fillText(letter.text, middle, body / 2 + letter.size * 0.36);
	}
	if (glyph) {
		ink.translate(middle - glyph.size / 2, body / 2 - glyph.size / 2);
		ink.scale(glyph.size / 24, glyph.size / 24);
		ink.fillStyle = glyph.color;
		ink.fill(new Path2D(glyph.path));
	}
	return canvas;
}
