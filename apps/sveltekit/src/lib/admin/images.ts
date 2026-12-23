import { errorKind } from './errors.ts';
import { normalizedDocumentId } from './form.ts';

export const maximumImageBytes = 30 * 1024 * 1024;
/** Hasta ~60 megapíxeles de entrada (un iPhone 15 Pro Max saca 48 MP: 6048 x 8064). */
export const maximumImagePixels = 60_000_000;
export const detailEdge = 2000;
export const thumbnailEdge = 480;
export const webpQuality = 0.9;
export const thumbnailQuality = 0.82;
export const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'] as const;
/** Valor del atributo `accept` de los selectores de foto. */
export const imageAccept = '.jpg,.jpeg,.png,.webp,.heic,.heif,image/jpeg,image/png,image/webp,image/heic,image/heif';

const cannotConvert = 'Este navegador no pudo preparar la imagen. Cierra otras pestañas y vuelve a intentarlo.';
const unsupportedType = 'Usa una imagen JPG, PNG, WebP o HEIC.';

export function imageContentType(fileName: string): string {
	const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
	if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
	if (extension === 'png') return 'image/png';
	if (extension === 'webp') return 'image/webp';
	if (extension === 'heic') return 'image/heic';
	if (extension === 'heif') return 'image/heif';
	throw new Error(unsupportedType);
}

/** ¿Los primeros bytes son un contenedor HEIF (`ftyp` con marca heic, heix, hevc, mif1, msf1…)? */
export function isHeicBytes(bytes: Uint8Array): boolean {
	if (bytes.length < 12) return false;
	const text = (from: number) => String.fromCharCode(bytes[from]!, bytes[from + 1]!, bytes[from + 2]!, bytes[from + 3]!);
	if (text(4) !== 'ftyp') return false;
	return ['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs', 'mif1', 'msf1', 'heif'].includes(text(8));
}

/** Mayor tamaño declarado (`ispe`) de un HEIC, para rechazar fotos enormes antes de decodificarlas. */
export function heicDimensions(bytes: Uint8Array): { width: number; height: number } | null {
	const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
	let best: { width: number; height: number } | null = null;
	for (let i = 4; i + 16 <= bytes.length; i += 1) {
		if (bytes[i] === 0x69 && bytes[i + 1] === 0x73 && bytes[i + 2] === 0x70 && bytes[i + 3] === 0x65) {
			const width = view.getUint32(i + 8);
			const height = view.getUint32(i + 12);
			if (width > 0 && height > 0 && (best === null || width * height > best.width * best.height)) best = { width, height };
		}
	}
	return best;
}

/** Bloquea ejecutables y HTML/SVG camuflados (`validateNoDisguisedExecutableOrHtml`). */
export function assertSafeBytes(bytes: Uint8Array): void {
	if (bytes.length < 4) return;
	if (bytes[0] === 0x4d && bytes[1] === 0x5a) {
		throw new Error('Archivo bloqueado por seguridad: formato ejecutable no permitido.');
	}
	if (bytes[0] === 0x7f && bytes[1] === 0x45 && bytes[2] === 0x4c && bytes[3] === 0x46) {
		throw new Error('Archivo bloqueado por seguridad: binario no permitido.');
	}
	const preview = new TextDecoder('latin1').decode(bytes.subarray(0, Math.min(256, bytes.length))).trimStart().toLowerCase();
	if (
		/^(<!doctype|<html|<script|<svg|<\?xml|<\?php)/.test(preview) ||
		preview.includes('<script') ||
		preview.includes('javascript:')
	) {
		throw new Error('Archivo rechazado por seguridad: contiene código o etiquetas activas.');
	}
}

export function assertValidUpload(file: { size: number; type: string; name: string }): string {
	if (file.size === 0) throw new Error('La imagen está vacía.');
	if (file.size > maximumImageBytes) throw new Error('La imagen no puede superar 30 MB.');
	const type = file.type !== '' ? file.type : imageContentType(file.name);
	if (!(allowedImageTypes as readonly string[]).includes(type)) throw new Error(unsupportedType);
	return type;
}

/** ¿Es HEIC/HEIF? (por tipo, por extensión o por los primeros bytes). */
export function isHeicFile(file: { type: string; name: string }, head?: Uint8Array): boolean {
	if (/^image\/(heic|heif)(-sequence)?$/.test(file.type)) return true;
	if (/\.(heic|heif)$/i.test(file.name)) return true;
	return head !== undefined && isHeicBytes(head);
}

/** Tamaño final con el lado largo limitado a `edge` (nunca se agranda una foto). */
export function fitWithin(width: number, height: number, edge: number): { width: number; height: number } {
	const longest = Math.max(width, height);
	if (longest <= edge) return { width, height };
	const scale = edge / longest;
	return { width: Math.max(1, Math.round(width * scale)), height: Math.max(1, Math.round(height * scale)) };
}

/** `buildCatalogImagePath`: ruta única y legible dentro del bucket. */
export function buildImagePath(options: { folder: string; fileName: string; timestampMicros: number; extension?: string }): string {
	const folder = options.folder
		.split(/[\\/]+/)
		.map(normalizedDocumentId)
		.filter((segment) => segment !== '')
		.join('/');
	const base = normalizedDocumentId(options.fileName.replace(/\.[^.]+$/, '')) || 'imagen';
	return `${folder === '' ? 'uploads' : folder}/${options.timestampMicros}-${base}.${options.extension ?? 'webp'}`;
}

type Surface = ImageBitmap | HTMLCanvasElement;

function drawn(source: Surface, sourceWidth: number, sourceHeight: number, width: number, height: number, opaque: boolean): HTMLCanvasElement {
	const canvas = document.createElement('canvas');
	canvas.width = width;
	canvas.height = height;
	const context = canvas.getContext('2d');
	if (!context) throw new Error(cannotConvert);
	context.imageSmoothingEnabled = true;
	context.imageSmoothingQuality = 'high';
	if (opaque) {
		context.fillStyle = '#FFFFFF';
		context.fillRect(0, 0, width, height);
	}
	context.drawImage(source, 0, 0, sourceWidth, sourceHeight, 0, 0, width, height);
	return canvas;
}

/** Foto en el formato pedido, o `null`: el canvas devuelve PNG en silencio si no sabe crear ese formato. */
async function toBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, quality));
	return blob && blob.type === type && blob.size > 0 ? blob : null;
}

let webpSupport: Promise<boolean> | null = null;
/**
 * El iPhone y el iPad muestran WebP pero su canvas no sabe crearlo: ahí se convierte con libwebp (WASM),
 * que solo se descarga en esos equipos.
 */
function encodesWebp(): Promise<boolean> {
	webpSupport ??= toBlob(Object.assign(document.createElement('canvas'), { width: 1, height: 1 }), 'image/webp', 0.8).then((blob) => blob !== null);
	return webpSupport;
}

/** El iPhone limita la memoria de los canvas: se sueltan en cuanto dejan de usarse. */
function release(canvas: HTMLCanvasElement): void {
	canvas.width = 0;
	canvas.height = 0;
}

/** `buildBrowserWebp`: reduce a la mitad paso a paso y termina en el tamaño final (mejor calidad en fotos grandes). */
async function encodePhoto(bitmap: ImageBitmap, edge: number, quality: number, opaque: boolean): Promise<Blob> {
	const target = fitWithin(bitmap.width, bitmap.height, edge);
	let source: Surface = bitmap;
	let sourceWidth = bitmap.width;
	let sourceHeight = bitmap.height;
	while (sourceWidth > target.width * 2 && sourceHeight > target.height * 2) {
		const halfWidth = Math.round(sourceWidth / 2);
		const halfHeight = Math.round(sourceHeight / 2);
		const half = drawn(source, sourceWidth, sourceHeight, halfWidth, halfHeight, opaque);
		if (source instanceof HTMLCanvasElement) release(source);
		source = half;
		sourceWidth = halfWidth;
		sourceHeight = halfHeight;
	}
	const canvas = drawn(source, sourceWidth, sourceHeight, target.width, target.height, opaque);
	if (source instanceof HTMLCanvasElement) release(source);
	try {
		if (await encodesWebp()) {
			const blob = await toBlob(canvas, 'image/webp', quality);
			if (blob) return blob;
		}
		const pixels = canvas.getContext('2d')?.getImageData(0, 0, canvas.width, canvas.height);
		if (pixels) {
			const { default: encode } = await import('@jsquash/webp/encode');
			return new Blob([await encode(pixels, { quality: Math.round(quality * 100) })], { type: 'image/webp' });
		}
		throw new Error(cannotConvert);
	} finally {
		release(canvas);
	}
}

/**
 * Lee la foto respetando la orientación EXIF y convirtiendo a sRGB. Los HEIC/HEIF del iPhone se
 * decodifican con una librería WASM que solo se descarga aquí (import dinámico: la tienda no la incluye).
 */
export async function decodeImage(file: Blob, heic: boolean): Promise<ImageBitmap> {
	const options: ImageBitmapOptions = { imageOrientation: 'from-image', colorSpaceConversion: 'default' };
	let bitmap: ImageBitmap;
	try {
		if (heic) {
			const dimensions = heicDimensions(new Uint8Array(await file.arrayBuffer()));
			if (dimensions !== null && dimensions.width * dimensions.height > maximumImagePixels) throw new RangeError('big');
			const { heicTo } = await import('heic-to/csp');
			bitmap = await heicTo({ blob: file, type: 'bitmap', options });
		} else {
			bitmap = await createImageBitmap(file, options);
		}
	} catch (caught) {
		if (caught instanceof RangeError) throw new Error('La imagen es demasiado grande (máximo 60 megapíxeles).');
		throw new Error('No se pudo leer la imagen seleccionada.');
	}
	if (bitmap.width <= 0 || bitmap.height <= 0) {
		bitmap.close();
		throw new Error('La imagen no tiene dimensiones válidas.');
	}
	if (bitmap.width * bitmap.height > maximumImagePixels) {
		bitmap.close();
		throw new Error('La imagen es demasiado grande (máximo 60 megapíxeles).');
	}
	return bitmap;
}

/** Los PNG y WebP conservan la transparencia; el resto va sobre blanco (`preserveAlpha`). */
function keepsAlpha(type: string): boolean {
	return type === 'image/png' || type === 'image/webp';
}

async function openImage(file: File): Promise<{ bitmap: ImageBitmap; opaque: boolean }> {
	const type = assertValidUpload(file);
	const head = new Uint8Array(await file.slice(0, 512).arrayBuffer());
	assertSafeBytes(head);
	const heic = isHeicFile(file, head);
	return { bitmap: await decodeImage(file, heic), opaque: heic || !keepsAlpha(type) };
}

/** Encuadre elegido sobre la foto: acercamiento (1 a 3) y posición en porcentaje, como `object-position`. */
export interface PhotoFrame {
	zoom: number;
	x: number;
	y: number;
}

/** ¿Se movió o acercó la foto? Sin tocarla se sube entera. */
export function isFramed(frame: PhotoFrame): boolean {
	return frame.zoom !== 1 || frame.x !== 50 || frame.y !== 50;
}

/** Cuadrado de la foto original que se ve en la ficha con ese encuadre. */
export function frameRect(width: number, height: number, frame: PhotoFrame): { left: number; top: number; side: number } {
	const side = Math.max(1, Math.round(Math.min(width, height) / frame.zoom));
	return { left: Math.round(((width - side) * frame.x) / 100), top: Math.round(((height - side) * frame.y) / 100), side };
}

export const previewEdge = 1200;

/** Vista previa ligera de una foto recién elegida (sirve también para HEIC, que el navegador no muestra). */
export async function buildPreview(file: File): Promise<{ preview: Blob; width: number; height: number }> {
	const { bitmap, opaque } = await openImage(file);
	try {
		return { preview: await encodePhoto(bitmap, previewEdge, 0.85, opaque), width: bitmap.width, height: bitmap.height };
	} finally {
		bitmap.close();
	}
}

/** Detalle (2000 px, q 0,90) y miniatura (480 px, q 0,82) en WebP, con la orientación EXIF aplicada. */
export async function buildImageSet(file: File, frame?: PhotoFrame): Promise<{ detail: Blob; thumbnail: Blob }> {
	const opened = await openImage(file);
	const { opaque } = opened;
	let { bitmap } = opened;
	if (frame && isFramed(frame)) {
		const { left, top, side } = frameRect(bitmap.width, bitmap.height, frame);
		const whole = bitmap;
		try {
			bitmap = await createImageBitmap(whole, left, top, side, side);
		} finally {
			whole.close();
		}
	}
	try {
		return {
			detail: await encodePhoto(bitmap, detailEdge, webpQuality, opaque),
			thumbnail: await encodePhoto(bitmap, thumbnailEdge, thumbnailQuality, opaque)
		};
	} finally {
		bitmap.close();
	}
}

interface StorageBucket {
	upload(
		path: string,
		body: Blob,
		options: { cacheControl: string; contentType: string; upsert: boolean }
	): PromiseLike<{ error: { message: string; status?: number } | null }>;
	remove(paths: string[]): PromiseLike<unknown>;
}

const pause = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Sube un archivo a una ruta creada solo para él. Con mala señal la foto puede guardarse y perderse la
 * respuesta: el teléfono (o este bucle) la envía otra vez y la base contesta «ya existe». Como nadie más
 * usa esa ruta, eso significa que ya está subida.
 */
export async function storeFile(bucket: Pick<StorageBucket, 'upload'>, path: string, body: Blob, signal?: AbortSignal, sleep: (ms: number) => Promise<void> = pause): Promise<void> {
	for (let attempt = 0; ; attempt += 1) {
		const { error } = await bucket.upload(path, body, { cacheControl: '31536000', contentType: 'image/webp', upsert: false });
		if (!error || /already exists/i.test(error.message)) return;
		if (attempt >= 2 || signal?.aborted || !['network', 'server'].includes(errorKind(error))) throw Object.assign(new Error(error.message), { status: error.status });
		await sleep(700 * (attempt + 1));
	}
}

export interface UploadedImage {
	detailPath: string;
	thumbPath: string;
}

/** Borra del bucket fotos subidas en esta sesión y nunca guardadas (silencioso: es limpieza). */
export async function discardUploads(bucket: Pick<StorageBucket, 'remove'>, image: UploadedImage | null | undefined): Promise<void> {
	if (!image) return;
	try {
		await bucket.remove([image.detailPath, image.thumbPath]);
	} catch {
		// Un archivo huérfano no justifica molestar a quien edita.
	}
}

/** Sube detalle y miniatura al bucket `catalog`; si falla la segunda borra la primera. */
export async function uploadImageSet(bucket: StorageBucket, file: File, folder: string, signal?: AbortSignal, frame?: PhotoFrame): Promise<UploadedImage> {
	const aborted = () => Object.assign(new Error('aborted'), { name: 'AbortError' });
	if (signal?.aborted) throw aborted();
	const { detail, thumbnail } = await buildImageSet(file, frame);
	if (signal?.aborted) throw aborted();
	const timestamp = Date.now() * 1000 + Math.floor(Math.random() * 1000);
	const detailPath = buildImagePath({ folder, fileName: file.name, timestampMicros: timestamp });
	const thumbPath = buildImagePath({ folder: `${folder}/thumbnails`, fileName: file.name, timestampMicros: timestamp });
	await storeFile(bucket, detailPath, detail, signal);
	if (signal?.aborted) {
		await discardUploads(bucket, { detailPath, thumbPath: detailPath });
		throw aborted();
	}
	try {
		await storeFile(bucket, thumbPath, thumbnail, signal);
	} catch (caught) {
		await discardUploads(bucket, { detailPath, thumbPath });
		throw caught;
	}
	return { detailPath, thumbPath };
}

/** Portada del inicio: una sola imagen WebP de 2000 px (q 0,90) bajo `folder`, sin miniatura. */
export async function uploadSingleImage(bucket: StorageBucket, file: File, folder: string): Promise<string> {
	const { bitmap, opaque } = await openImage(file);
	let detail: Blob;
	try {
		detail = await encodePhoto(bitmap, detailEdge, webpQuality, opaque);
	} finally {
		bitmap.close();
	}
	const timestamp = Date.now() * 1000 + Math.floor(Math.random() * 1000);
	const path = buildImagePath({ folder, fileName: file.name, timestampMicros: timestamp });
	await storeFile(bucket, path, detail);
	return path;
}

/**
 * Portada del inicio en el diseño aprobado: recorte horizontal 16:9 centrado (como `chooseImage(…, 16/9)`)
 * y WebP de hasta 2000 px de ancho (q 0,90). Nunca amplía ni sobrescribe la foto original subida antes.
 */
export async function uploadCoverImage(bucket: StorageBucket, file: File, folder: string, ratio = 16 / 9): Promise<string> {
	const { bitmap, opaque } = await openImage(file);
	let detail: Blob;
	try {
		const { width, height } = bitmap;
		const cropWidth = Math.min(width, Math.round(height * ratio));
		const cropHeight = Math.min(height, Math.round(cropWidth / ratio));
		const cropped = await createImageBitmap(bitmap, Math.round((width - cropWidth) / 2), Math.round((height - cropHeight) / 2), cropWidth, cropHeight);
		try {
			detail = await encodePhoto(cropped, detailEdge, webpQuality, opaque);
		} finally {
			cropped.close();
		}
	} finally {
		bitmap.close();
	}
	const timestamp = Date.now() * 1000 + Math.floor(Math.random() * 1000);
	const path = buildImagePath({ folder, fileName: file.name, timestampMicros: timestamp });
	await storeFile(bucket, path, detail);
	return path;
}
