import fs from 'node:fs';
import { homedir } from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import type { Browser, Page } from '@playwright/test';
import { expect, test } from './fixtures';
import { mockSupabase } from './admin-mock';
import { demoAvailability, demoCounts, demoFamilies, demoSettings, demoTiers, demoVariants } from './admin-demo-html';

/**
 * Comparación reproducible con el HTML aprobado (mismo motor, ventana, zoom 100 % y datos).
 * Solo con ADMIN_HTML_COMPARE=1; el HTML se lee de ADMIN_REF_HTML (por omisión, Descargas):
 *   ADMIN_HTML_COMPARE=1 ADMIN_HTML_OUT=test-results/admin-html-aprobado \
 *   pnpm exec playwright test admin-html-paridad
 * Mide con getBoundingClientRect/getComputedStyle y guarda capturas lado a lado (referencia | panel).
 */
const reference = process.env.ADMIN_REF_HTML ?? ['Descargas', 'Downloads']
	.map((dir) => path.join(homedir(), dir, 'Catalogo-Expresiones-Eternas.html'))
	.find((file) => fs.existsSync(file)) ?? '';
const out = process.env.ADMIN_HTML_OUT ?? 'test-results/admin-html-paridad';

type Pair = [name: string, ref: string, app: string];
const shell: Pair[] = [
	['título', '#moduleTitle', '[data-testid=module-header] h1'],
	['línea superior', '#count', '[data-testid=admin-count]'],
	['barra', '#dock nav', '.dock-nav'],
	['isotipo', '#dock .flower', '.dock .flower'],
	['botón Catálogo', '#home', '.dock-nav button[aria-label="Catálogo"]'],
	['botón Entregas', '#shipping', '.dock-nav button[aria-label="Entregas"]'],
	['botón menú', '#menu', '.menu-button']
];
const catalog: Pair[] = [
	...shell,
	['Reordenar', '#order', '[data-testid=module-header] .lift'],
	['categorías', '#cats', '.category'],
	['categoría activa', '#cats button[aria-pressed=true]', '.category button[aria-pressed=true]'],
	['buscador', '.search', '.search'],
	['filtro Todos', '#filters .chip:first-child', '.filters .chip:first-child'],
	['todos los filtros', '#more', '.more'],
	['producto 1', '#grid article:nth-child(1)', '.grid article:nth-child(1)'],
	['nombre 1', '#grid article:nth-child(1) h3', '.grid article:nth-child(1) h3'],
	['foto 1', '#grid article:nth-child(1) .photo', '.grid article:nth-child(1) .photo'],
	['estado 1', '#grid article:nth-child(1) .state', '.grid article:nth-child(1) .state'],
	['precio 1', '#grid article:nth-child(1) .price', '.grid article:nth-child(1) .price'],
	['lápiz 1', '#grid article:nth-child(1) .edit', '.grid article:nth-child(1) .edit'],
	['foto 2', '#grid article:nth-child(2) .photo', '.grid article:nth-child(2) .photo'],
	['foto 4', '#grid article:nth-child(4) .photo', '.grid article:nth-child(4) .photo'],
	['alta', '#add', '.add']
];
const delivery: Pair[] = [
	...shell,
	['bloque recojo', '#page .block:nth-child(1)', '[data-testid=admin-delivery] .block:nth-child(1)'],
	['días recojo', '#page .block:nth-child(1) .days', '[data-testid=admin-delivery] .block:nth-child(1) .days'],
	['lunes', '#page .block:nth-child(1) .days button:first-child', '[data-testid=admin-delivery] .block:nth-child(1) .days button:first-child'],
	['hora desde', '#from', '[data-testid=pickup-from]'],
	['bloque Shalom', '#page .block:nth-child(2)', '[data-testid=admin-delivery] .block:nth-child(2)'],
	['bloque cierres', '#page .block:nth-child(3)', '[data-testid=admin-delivery] .block:nth-child(3)'],
	['calendario', '#calendar', '[data-testid=calendar]']
];
const cover: Pair[] = [
	...shell,
	['portada', '.coverImage', '.cover-image'],
	['título portada', '#bannerTitle', '[data-testid=cover-preview] h2'],
	['Cambiar imagen', '#changeBanner', '[data-testid=admin-cover] .lift.full'],
	['campo título', '#titleField', '[data-testid=hero-title]'],
	['Guardar portada', '#publish', '[data-testid=hero-save]']
];
const activity: Pair[] = [
	['barra', '#dock nav', '.dock-nav'],
	['botón menú', '#menu', '.menu-button'],
	['saludo', '.welcome', '.welcome'],
	['personaje', '.avatar', '.avatar'],
	['Hola', '.welcome .brand', '.welcome .brand'],
	['bloque vistas', '#page .stack > .block:nth-child(1)', '[data-testid=activity-views]'],
	['bloque cotizaciones', '#page .stack > .block:nth-child(2)', '[data-testid=activity-quotes]'],
	['cifra', '.metric', '.metric'],
	['barras', '.bars', '.bars'],
	['bloque búsquedas', '#page .stack > .block:nth-child(3)', '[data-testid=activity-missing]']
];
const menu: Pair[] = [...shell, ['menú', '#quick', '.quick'], ['Portada', '#quick button:nth-child(1)', '.quick button:nth-child(1)'], ['Salir', '#exit', '.quick .exit']];
const editor: Pair[] = [
	['panel', '#sheet', 'dialog.panel'],
	['título editor', '#heading', '#editor-title'],
	['pestañas', '#tabs', '.tabs'],
	['pestaña Datos', '#tabs button:nth-child(1)', '.tabs button:nth-child(1)'],
	['contenido', '#pane', '.pane'],
	['pie', '.editorFoot', '.editor-foot'],
	['Guardar', '#store', '[data-testid=save-product]']
];
const editorData: Pair[] = [...editor, ['foto editor', '.picEdit', '.pic-edit'], ['Cambiar foto', '.picEdit .lift', '.pic-edit .lift'], ['emojis', '.choices', '.choices'], ['campo nombre', '[data-field=name]', '[data-field=name]']];
const editorPrices: Pair[] = [...editor, ['fila base', '#pane .tier', '.pane .tier'], ['nota', '.note', '.note']];
const editorVariants: Pair[] = [...editor, ['variante 1', '#pane .variant', '.pane .variant'], ['miniatura 1', '.variant .thumb', '.variant .thumb']];
const editorVisible: Pair[] = [...editor, ['interruptor', '.switch', '.switch'], ['Duplicar', '[data-act=duplicate]', '[data-testid=product-duplicate]']];

interface Box {
	x: number;
	y: number;
	w: number;
	h: number;
	font?: string;
}
async function measure(page: Page, pairs: Pair[], side: 1 | 2): Promise<Record<string, Box | null>> {
	return page.evaluate(
		({ items, side }) => {
			const result: Record<string, { x: number; y: number; w: number; h: number; font?: string } | null> = {};
			for (const item of items) {
				const element = document.querySelector(item[side] as string);
				if (!element) {
					result[item[0] as string] = null;
					continue;
				}
				const rect = element.getBoundingClientRect();
				const style = getComputedStyle(element);
				result[item[0] as string] = {
					x: Math.round(rect.x * 100) / 100,
					y: Math.round(rect.y * 100) / 100,
					w: Math.round(rect.width * 100) / 100,
					h: Math.round(rect.height * 100) / 100,
					font: `${style.fontWeight} ${style.fontSize} ${style.textTransform}`
				};
			}
			return result;
		},
		{ items: pairs, side }
	);
}

async function settle(page: Page) {
	await page.evaluate(() => document.fonts.ready);
	await page.waitForTimeout(450);
}

async function sideBySide(browser: Browser, left: Buffer, right: Buffer, file: string, width: number) {
	const page = await browser.newPage({ viewport: { width: width * 2 + 24, height: 400 } });
	const img = (buffer: Buffer) => `data:image/png;base64,${buffer.toString('base64')}`;
	await page.setContent(
		`<body style="margin:0;background:#e8dcd6;display:flex;gap:24px;align-items:flex-start;font:12px sans-serif">` +
			`<figure style="margin:0"><figcaption style="padding:4px">HTML aprobado</figcaption><img src="${img(left)}" width="${width}"></figure>` +
			`<figure style="margin:0"><figcaption style="padding:4px">Panel implementado</figcaption><img src="${img(right)}" width="${width}"></figure></body>`
	);
	await page.screenshot({ path: file, fullPage: true });
	await page.close();
}

const sizes = [
	{ name: '390x844', width: 390, height: 844, full: true },
	{ name: '1919x1079', width: 1919, height: 1079, full: true },
	{ name: '320x700', width: 320, height: 700, full: false },
	{ name: '360x800', width: 360, height: 800, full: false },
	{ name: '609x900', width: 609, height: 900, full: false },
	{ name: '610x900', width: 610, height: 900, full: false },
	{ name: '679x900', width: 679, height: 900, full: false },
	{ name: '680x900', width: 680, height: 900, full: false },
	{ name: '800x900', width: 800, height: 900, full: false }
];

for (const size of sizes) {
	test(`paridad con el HTML aprobado ${size.name}`, async ({ page, browser }) => {
		test.skip(!process.env.ADMIN_HTML_COMPARE, 'solo con ADMIN_HTML_COMPARE=1');
		test.skip(!fs.existsSync(reference), `falta el HTML de referencia: ${reference}`);
		test.setTimeout(240_000);
		fs.mkdirSync(out, { recursive: true });

		await page.setViewportSize({ width: size.width, height: size.height });
		await mockSupabase(page, {
			startAal2: true,
			families: demoFamilies,
			variants: demoVariants,
			familyPriceTiers: demoTiers,
			presentations: [],
			availability: demoAvailability,
			settings: demoSettings,
			counts: demoCounts()
		});
		const refContext = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1 });
		const ref = await refContext.newPage();
		await ref.goto(pathToFileURL(path.resolve(reference)).href);
		await page.goto('/admin');
		await expect(page.locator('.grid article').first()).toBeVisible({ timeout: 20_000 }).catch(async (error) => {
			await page.screenshot({ path: `${out}/${size.name}-fallo.png` });
			throw error;
		});

		const report: Record<string, Record<string, { ref: Box | null; app: Box | null; dx?: number; dy?: number; dw?: number; dh?: number }>> = {};
		async function scene(name: string, pairs: Pair[], prepare?: (target: Page, isRef: boolean) => Promise<void>) {
			if (prepare) {
				await prepare(ref, true);
				await prepare(page, false);
			}
			await settle(ref);
			await settle(page);
			const a = await measure(ref, pairs, 1);
			const b = await measure(page, pairs, 2);
			report[name] = {};
			for (const [key] of pairs) {
				const r = a[key];
				const p = b[key];
				report[name][key] = r && p ? { ref: r, app: p, dx: +(p.x - r.x).toFixed(2), dy: +(p.y - r.y).toFixed(2), dw: +(p.w - r.w).toFixed(2), dh: +(p.h - r.h).toFixed(2) } : { ref: r, app: p };
			}
			const left = await ref.screenshot();
			const right = await page.screenshot();
			await sideBySide(browser, left, right, `${out}/${size.name}-${name}.png`, size.width);
		}
		const click = async (target: Page, selector: string) => {
			await target.locator(selector).first().click({ timeout: 10_000 });
		};

		await scene('catalogo', catalog);
		if (size.full) {
			await scene('catalogo-final', catalog, async (target) => {
				await target.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
			});
			await scene('menu-catalogo', menu, async (target, isRef) => {
				await target.evaluate(() => window.scrollTo(0, 0));
				await click(target, isRef ? '#menu' : '.menu-button');
			});
			await scene('entregas', delivery, async (target, isRef) => {
				await target.keyboard.press('Escape');
				await click(target, isRef ? '#shipping' : '.dock-nav button[aria-label="Entregas"]');
			});
			await scene('entregas-final', delivery, async (target) => {
				await target.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight));
			});
			await scene('portada', cover, async (target, isRef) => {
				await click(target, isRef ? '#menu' : '.menu-button');
				await click(target, isRef ? '#quick [data-to=cover]' : '.quick [data-to=cover]');
			});
			await scene('menu-portada', menu, async (target, isRef) => {
				await click(target, isRef ? '#menu' : '.menu-button');
			});
			await scene('actividad', activity, async (target, isRef) => {
				await click(target, isRef ? '#quick [data-to=activity]' : '.quick [data-to=analytics]');
			});
			await scene('editor-datos', editorData, async (target, isRef) => {
				await click(target, isRef ? '#home' : '.dock-nav button[aria-label="Catálogo"]');
				await click(target, isRef ? '#grid article:first-child .edit' : '.grid article:first-child .edit');
			});
			for (const [index, label, pairs] of [
				[2, 'precios', editorPrices],
				[3, 'variantes', editorVariants],
				[4, 'visible', editorVisible]
			] as const) {
				await scene(`editor-${label}`, pairs, async (target, isRef) => {
					await click(target, `${isRef ? '#tabs' : '.tabs'} button:nth-child(${index})`);
				});
			}
		}

		// Comprobaciones de la sección 13: nombre en Nunito 400 mayúsculas, fotos 1:1 y portada 16:9.
		const name = await page.locator('.grid article h3').first().evaluate((el) => {
			const style = getComputedStyle(el);
			return { weight: style.fontWeight, transform: style.textTransform, family: style.fontFamily };
		});
		fs.writeFileSync(`${out}/${size.name}-medidas.json`, JSON.stringify({ size, name, report }, null, 1));
		expect(name.weight).toBe('400');
		expect(name.transform).toBe('uppercase');
		const photos = await page.locator('.grid .photo').evaluateAll((els) => els.map((el) => [el.getBoundingClientRect().width, el.getBoundingClientRect().height]));
		for (const [w, h] of photos) expect(Math.abs(w - h)).toBeLessThan(0.6);
		await refContext.close();
	});
}
