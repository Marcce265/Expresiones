import { normalizedDocumentId } from './form.ts';

export const maximumImageBytes = 5 * 1024 * 1024;
export const detailEdge = 2000;
export const thumbnailEdge = 480;
export const webpQuality = 0.9;
export const allowedImageTypes = ['image/jpeg', 'image/png', 'image/webp'] as const;

export function imageContentType(fileName: string): string {
	const extension = fileName.split('.').pop()?.toLowerCase() ?? '';
	if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
	if (extension === 'png') return 'image/png';
	if (extension === 'webp') return 'image/webp';
	throw new Error('Usa una imagen JPG, PNG o WebP.');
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
	if (file.size > maximumImageBytes) throw new Error('La imagen no puede superar 5 MB.');
	const type = file.type !== '' ? file.type : imageContentType(file.name);
	if (!(allowedImageTypes as readonly string[]).includes(type)) throw new Error('Usa una imagen JPG, PNG o WebP.');
	return type;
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

async function encodeWebp(bitmap: ImageBitmap, edge: number): Promise<Blob> {
	const size = fitWithin(bitmap.width, bitmap.height, edge);
	const canvas = document.createElement('canvas');
	canvas.width = size.width;
	canvas.height = size.height;
	const context = canvas.getContext('2d');
	if (!context) throw new Error('No se pudo procesar la imagen en este navegador.');
	context.imageSmoothingEnabled = true;
	context.imageSmoothingQuality = 'high';
	context.drawImage(bitmap, 0, 0, size.width, size.height);
	const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/webp', webpQuality));
	if (!blob || blob.type !== 'image/webp') throw new Error('Este navegador no puede generar imágenes WebP.');
	return blob;
}

/** Corrige la orientación EXIF y genera detalle (2000 px) y miniatura (480 px) en WebP q 0,90. */
export async function buildImageSet(file: Blob): Promise<{ detail: Blob; thumbnail: Blob }> {
	const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
	try {
		return { detail: await encodeWebp(bitmap, detailEdge), thumbnail: await encodeWebp(bitmap, thumbnailEdge) };
	} finally {
		bitmap.close();
	}
}

interface StorageBucket {
	upload(
		path: string,
		body: Blob,
		options: { cacheControl: string; contentType: string; upsert: boolean }
	): PromiseLike<{ error: { message: string } | null }>;
	remove(paths: string[]): PromiseLike<unknown>;
}

export interface UploadedImage {
	detailPath: string;
	thumbPath: string;
}

/** Sube detalle y miniatura al bucket `catalog`; si falla la segunda borra la primera. */
export async function uploadImageSet(bucket: StorageBucket, file: File, folder: string): Promise<UploadedImage> {
	assertValidUpload(file);
	assertSafeBytes(new Uint8Array(await file.slice(0, 512).arrayBuffer()));
	const { detail, thumbnail } = await buildImageSet(file);
	const timestamp = Date.now() * 1000 + Math.floor(Math.random() * 1000);
	const detailPath = buildImagePath({ folder, fileName: file.name, timestampMicros: timestamp });
	const thumbPath = buildImagePath({ folder: `${folder}/thumbnails`, fileName: file.name, timestampMicros: timestamp });
	const options = { cacheControl: '31536000', contentType: 'image/webp', upsert: false };
	const first = await bucket.upload(detailPath, detail, options);
	if (first.error) throw new Error(first.error.message);
	const second = await bucket.upload(thumbPath, thumbnail, options);
	if (second.error) {
		try {
			await bucket.remove([detailPath]);
		} catch {
			// Se conserva el error original de la subida.
		}
		throw new Error(second.error.message);
	}
	return { detailPath, thumbPath };
}

/** Portada del inicio: una sola imagen WebP de 2000 px (q 0,90) bajo `folder`, sin miniatura. */
export async function uploadSingleImage(bucket: StorageBucket, file: File, folder: string): Promise<string> {
	assertValidUpload(file);
	assertSafeBytes(new Uint8Array(await file.slice(0, 512).arrayBuffer()));
	const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
	let detail: Blob;
	try {
		detail = await encodeWebp(bitmap, detailEdge);
	} finally {
		bitmap.close();
	}
	const timestamp = Date.now() * 1000 + Math.floor(Math.random() * 1000);
	const path = buildImagePath({ folder, fileName: file.name, timestampMicros: timestamp });
	const { error } = await bucket.upload(path, detail, { cacheControl: '31536000', contentType: 'image/webp', upsert: false });
	if (error) throw new Error(error.message);
	return path;
}
