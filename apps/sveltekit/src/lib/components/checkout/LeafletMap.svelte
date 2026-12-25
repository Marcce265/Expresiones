<script lang="ts">
	import 'leaflet/dist/leaflet.css';
	import { onMount } from 'svelte';
	import type * as Leaflet from 'leaflet';
	import Icon from '#lib/components/Icon.svelte';
	import { iconPaths } from '#lib/icons/paths.ts';
	import { createLimiter } from '#lib/checkout/consent.ts';
	import { covers, loadPeru, loadStreets, streetLabels, type Label, type Point, type StreetMap } from '#lib/checkout/calles.ts';
	import { formatTitleCase, type ShalomAgency } from '#lib/checkout/shalom.ts';

	/**
	 * El local de recojo o las agencias Shalom sobre calles propias (`calles.ts`), dibujadas con Leaflet.
	 * Las imágenes de OpenStreetMap quedan solo de respaldo, para un lugar que aún no tenga sus calles.
	 */
	interface Props {
		mode: 'pickup' | 'shalom';
		height: number;
		/** Recojo: el local. */
		store?: { name: string; address: string; latitude: number; longitude: number } | null;
		/** Shalom: la agencia elegida (con o sin coordenadas). */
		selected?: { id: string; name: string; locality: string; latitude: number | null; longitude: number | null } | null;
		/** Shalom: el resto de agencias (puntos rojos). */
		agencies?: readonly ShalomAgency[];
	}
	let { mode, height, store = null, selected = null, agencies = [] }: Props = $props();

	const PERU_CENTER: [number, number] = [-9.189967, -75.015152];
	const SHALOM_RED = '#C8102E';
	const PICKUP_ZOOM = 16.7;
	const bounds: [[number, number], [number, number]] = [
		[-19.5, -82.5],
		[0.5, -67.5]
	];

	let container = $state<HTMLDivElement | null>(null);
	let map: Leaflet.Map | null = null;
	let lib: typeof Leaflet | null = null;
	let layer: Leaflet.LayerGroup | null = null;
	let ready = $state(false);
	/** No llegó ni el mapa propio ni el de respaldo (sin señal): se ofrece otra salida, nunca un cuadro vacío. */
	let failed = $state(false);
	/** Qué se ve de fondo: calles propias, el Perú completo o las imágenes de respaldo. */
	let base = $state<'streets' | 'peru' | 'tiles' | null>(null);
	let credit = $state(false);
	let tiles: Leaflet.TileLayer | null = null;
	let ground: Leaflet.LayerGroup | null = null;
	/** Un solo lienzo para todos los fondos: uno por agencia llenaría la memoria del celular. */
	let paper: Leaflet.Canvas | null = null;
	let names: Leaflet.LayerGroup | null = null;
	let labels: Label[] = [];
	let lines: { line: Leaflet.Polyline; level: number; edge: boolean }[] = [];
	const externalUrl = $derived.by(() => {
		const point = mode === 'pickup' ? (store ? [store.latitude, store.longitude] : null) : hasSelectedPoint ? selectedPoint() : null;
		return point ? `https://www.google.com/maps/search/?api=1&query=${point.join(',')}` : null;
	});
	function retry(): void {
		if (!failed) return;
		failed = false;
		void setBase();
	}

	const minZoom = $derived(mode === 'pickup' ? 11 : 4.5);
	const maxZoom = $derived(base === 'peru' ? 9 : mode === 'pickup' ? 18.5 : 18);
	const hasSelectedPoint = $derived(selected !== null && selected.latitude !== null && selected.longitude !== null);
	const selectedName = $derived(selected?.name.trim() ? selected.name.trim() : 'Agencia Shalom elegida');
	const hasSelection = $derived(
		selected !== null && (selected.id.trim() !== '' || selected.name.trim() !== '' || hasSelectedPoint)
	);
	const ariaLabel = $derived(
		mode === 'pickup'
			? `Mapa de ${store?.name ?? ''}. ${store?.address ?? ''}`
			: hasSelectedPoint
				? `Mapa de la agencia ${selectedName}`
				: 'Mapa de agencias Shalom en el Perú'
	);

	function pinHtml(width: number, height: number, fill: string, stroke: string, strokeWidth: number, inner: string, radiusRatio: number): string {
		const boxH = height * 0.74;
		const radius = width * radiusRatio;
		const half = width * 0.16;
		const cx = width / 2;
		const path = `M${radius} 0L${width - radius} 0Q${width} 0 ${width} ${radius}L${width} ${boxH - radius}Q${width} ${boxH} ${width - radius} ${boxH}L${cx + half} ${boxH}L${cx} ${height}L${cx - half} ${boxH}L${radius} ${boxH}Q0 ${boxH} 0 ${boxH - radius}L0 ${radius}Q0 0 ${radius} 0Z`;
		return `<svg width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" style="filter:drop-shadow(0 1px 2px rgba(0,0,0,.35));overflow:visible"><path d="${path}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeWidth}" stroke-linejoin="round"/>${inner}</svg>`;
	}

	function storePin(L: typeof Leaflet): Leaflet.DivIcon {
		const glyph = `<g transform="translate(8 5.5) scale(${14 / 24})" fill="#191816"><path d="${iconPaths.storefront_rounded}"/></g>`;
		return L.divIcon({
			className: 'expresiones-pin',
			html: pinHtml(30, 35, '#f7e5eb', '#191816', 1.4, glyph, 0.24),
			iconSize: [30, 35],
			iconAnchor: [15, 35]
		});
	}

	function shalomPin(L: typeof Leaflet, selectedPin: boolean): Leaflet.DivIcon {
		const width = selectedPin ? 36 : 26;
		const height = selectedPin ? 42 : 31;
		const letter = `<text x="${width / 2}" y="${height * 0.74 * 0.5 + (selectedPin ? 6 : 4)}" text-anchor="middle" fill="#fff" font-style="italic" font-weight="900" font-size="${selectedPin ? 16 : 11.5}" font-family="Montserrat, sans-serif">S</text>`;
		return L.divIcon({
			className: 'expresiones-pin',
			html: pinHtml(width, height, SHALOM_RED, selectedPin ? '#ffffff' : 'rgba(255,255,255,.53)', selectedPin ? 1.6 : 1, letter, 0.2),
			iconSize: [width, height],
			iconAnchor: [width / 2, height]
		});
	}

	function selectedPoint(): [number, number] {
		return hasSelectedPoint ? [selected!.latitude!, selected!.longitude!] : PERU_CENTER;
	}

	// `ClientRateLimiter`: recentrar máx. 2 cada 2 s y zoom máx. 6 cada 2 s.
	const allowRecenter = createLimiter(2, 2000);
	const allowZoom = createLimiter(6, 2000);

	function recenter(): void {
		if (!map) return;
		if (mode === 'pickup' ? !store : !hasSelectedPoint) return;
		if (!allowRecenter()) return;
		if (mode === 'pickup') {
			if (store) map.setView([store.latitude, store.longitude], PICKUP_ZOOM);
		} else if (hasSelectedPoint) {
			map.setView(selectedPoint(), 16.7);
		}
	}

	function zoom(delta: number): void {
		if (map && allowZoom()) map.setZoom(Math.min(maxZoom, Math.max(map.getMinZoom(), map.getZoom() + delta)));
	}

	/** Pinta el local, la agencia elegida y las demás agencias según el zoom (como `_ShalomAgenciesLayer`). */
	function draw(): void {
		if (!map || !lib || !layer) return;
		const L = lib;
		layer.clearLayers();
		if (mode === 'pickup') {
			if (store) {
				L.marker([store.latitude, store.longitude], { icon: storePin(L), title: 'Centrar mapa en la tienda', keyboard: false })
					.on('click', recenter)
					.addTo(layer);
			}
			return;
		}
		const selectedId = selected?.id ?? '';
		const others = agencies.filter((agency) => agency.id !== selectedId && agency.latitude !== null && agency.longitude !== null);
		const circle = (agency: ShalomAgency, radius: number): Leaflet.CircleMarker =>
			L.circleMarker([agency.latitude!, agency.longitude!], {
				radius,
				color: '#ffffff',
				weight: 1.2,
				fillColor: SHALOM_RED,
				fillOpacity: 1,
				interactive: false
			});
		const zoomLevel = map.getZoom();
		if (zoomLevel < 10.5) {
			// Una rejilla geográfica deja un punto por celda.
			const cell = 360 / (2 ** Math.floor(zoomLevel) * 8);
			const seen = new Set<string>();
			for (const agency of others) {
				const key = `${Math.floor(agency.latitude! / cell)}:${Math.floor(agency.longitude! / cell)}`;
				if (seen.has(key)) continue;
				seen.add(key);
				circle(agency, zoomLevel >= 8 ? 5.5 : 4.2).addTo(layer);
			}
		} else {
			const view = map.getBounds();
			const visible = others.filter((agency) => view.contains([agency.latitude!, agency.longitude!]));
			for (const agency of visible) {
				if (visible.length <= 45) {
					L.marker([agency.latitude!, agency.longitude!], {
						icon: shalomPin(L, false),
						title: agency.locationName || agency.name,
						keyboard: false
					}).addTo(layer);
				} else {
					circle(agency, 5.5).addTo(layer);
				}
			}
		}
		if (hasSelectedPoint) {
			L.marker(selectedPoint(), {
				icon: shalomPin(L, true),
				title: `Centrar mapa en ${selectedName}`,
				keyboard: false,
				zIndexOffset: 1000
			})
				.on('click', recenter)
				.addTo(layer);
		}
	}

	/* ---- fondo del mapa ---- */
	const ROAD = { 1: 5, 2: 8, 3: 11 } as const;
	/** Ancho de la calle según el zoom, para que siempre se lea como calle. */
	const roadWidth = (level: number, edge: boolean): number =>
		Math.max(1.2, ROAD[level as 1 | 2 | 3] * 2 ** ((map!.getZoom() - 17) * 0.75)) + (edge ? 2 : 0);

	function paintStreets(L: typeof Leaflet, data: StreetMap): void {
		const pane = 'calles';
		const renderer = (paper ??= L.canvas({ pane, padding: 0.4 }));
		const flat = { renderer, pane, interactive: false, stroke: false, fillOpacity: 1 };
		if (data.parks.length) L.polygon(data.parks.map((ring) => [ring]), { ...flat, fillColor: '#d3e6c8' }).addTo(ground!);
		if (data.water.length) L.polygon(data.water.map((ring) => [ring]), { ...flat, fillColor: '#b9dcea' }).addTo(ground!);
		if (data.waterways.length) L.polyline(data.waterways, { renderer, pane, interactive: false, color: '#b9dcea', weight: 7 }).addTo(ground!);
		// Primero todos los bordes y encima los rellenos: así los cruces quedan abiertos.
		for (const edge of [true, false]) {
			for (const level of [1, 2, 3]) {
				const points = data.streets.filter((street) => street.level === level).map((street) => street.points);
				if (points.length === 0) continue;
				const color = edge ? (level === 3 ? '#e3b96f' : '#dccfc4') : level === 3 ? '#ffe2a6' : '#ffffff';
				const line = L.polyline(points, { renderer, pane, interactive: false, color, weight: roadWidth(level, edge), lineCap: 'round', lineJoin: 'round' });
				lines.push({ line, level, edge });
				line.addTo(ground!);
			}
		}
		labels = streetLabels(data.streets);
		for (const place of data.places) labels.push({ text: place.name, at: place.point, angle: 0, level: 1 });
	}

	/** Rótulos sin encimarse: los más importantes primero y solo donde caben. */
	function drawNames(): void {
		if (!map || !lib || !names) return;
		names.clearLayers();
		const zoomLevel = map.getZoom();
		if (base === 'streets') for (const { line, level, edge } of lines) line.setStyle({ weight: roadWidth(level, edge) });
		if (base === 'streets' && zoomLevel < 15.4) return;
		const taken: [number, number, number, number][] = [];
		const pin = map.latLngToLayerPoint(mode === 'pickup' && store ? [store.latitude, store.longitude] : selectedPoint());
		if (base === 'streets') taken.push([pin.x - 24, pin.y - 48, pin.x + 24, pin.y + 6]);
		for (const { text, at, angle, level } of labels) {
			const middle = map.latLngToLayerPoint(at);
			const turn = (Math.abs(angle) * Math.PI) / 180;
			const long = text.length * (level === 3 ? 6.4 : 5.8) + 8;
			const halfW = (long * Math.cos(turn) + 14 * Math.sin(turn)) / 2;
			const halfH = (long * Math.sin(turn) + 14 * Math.cos(turn)) / 2;
			const box: [number, number, number, number] = [middle.x - halfW, middle.y - halfH, middle.x + halfW, middle.y + halfH];
			if (taken.some((other) => box[0] < other[2] && box[2] > other[0] && box[1] < other[3] && box[3] > other[1])) continue;
			taken.push(box);
			const node = document.createElement('span');
			node.textContent = text;
			node.style.transform = `translate(-50%,-50%) rotate(${angle.toFixed(1)}deg)`;
			lib.marker(at, { pane: 'nombres', interactive: false, keyboard: false, icon: lib.divIcon({ className: `mapa-nombre nivel-${level}`, html: node, iconSize: [0, 0] }) }).addTo(names);
		}
	}

	/** Con calles propias no se sale del cuadro que tienen dibujado. */
	function keepInside(): void {
		if (!map || base !== 'streets' || !inside) return;
		map.setMinZoom(map.getBoundsZoom(inside, true));
		map.setMaxBounds(inside);
	}
	let inside: [Point, Point] | null = null;
	let creditTimer: ReturnType<typeof setTimeout> | undefined;
	let turn = 0;

	/** Elige y pinta el fondo: calles propias; si ese lugar no las tiene, las imágenes de respaldo. */
	async function setBase(): Promise<void> {
		if (!map || !lib || !ground) return;
		const L = lib;
		const mine = ++turn;
		const spot: { id: string; point: Point } | null =
			mode === 'pickup' ? (store ? { id: 'tienda', point: [store.latitude, store.longitude] } : null) : hasSelectedPoint ? { id: selected!.id, point: selectedPoint() } : null;
		let streets: StreetMap | null = null;
		let peru: Point[][] = [];
		try {
			if (spot) streets = await loadStreets(spot.id);
			else peru = await loadPeru();
		} catch {
			// Sin señal para el archivo propio: se intenta el respaldo.
		}
		if (mine !== turn || !map) return;
		if (streets && !covers(streets, spot!.point)) streets = null;
		ground.clearLayers();
		names?.clearLayers();
		tiles?.remove();
		tiles = null;
		labels = [];
		lines = [];
		inside = null;
		clearTimeout(creditTimer);
		failed = false;
		if (streets) {
			base = 'streets';
			inside = streets.bounds;
			map.setMaxZoom(maxZoom);
			paintStreets(L, streets);
			keepInside();
			// El crédito que pide la licencia de los datos: se lee al abrir y se retira solo.
			credit = true;
			creditTimer = setTimeout(() => (credit = false), 5000);
		} else if (peru.length > 0) {
			base = 'peru';
			credit = false;
			map.setMaxZoom(maxZoom);
			L.polygon(peru.map((ring) => [ring]), { renderer: (paper ??= L.canvas({ pane: 'calles', padding: 0.4 })), pane: 'calles', interactive: false, color: '#dccfc4', weight: 1.2, fillColor: '#fffdfb', fillOpacity: 1 }).addTo(ground);
			labels = departments();
		} else {
			base = 'tiles';
			credit = true;
			map.setMaxZoom(maxZoom);
			addTiles(L);
		}
		drawNames();
	}

	/** Nombre de cada departamento en el centro de sus agencias. */
	function departments(): Label[] {
		const groups = new Map<string, ShalomAgency[]>();
		for (const agency of agencies) if (agency.latitude !== null && agency.longitude !== null) groups.set(agency.department, [...(groups.get(agency.department) ?? []), agency]);
		return [...groups]
			.sort((a, b) => b[1].length - a[1].length)
			.map(([name, list]) => ({
				text: formatTitleCase(name),
				at: [list.reduce((sum, item) => sum + item.latitude!, 0) / list.length, list.reduce((sum, item) => sum + item.longitude!, 0) / list.length],
				angle: 0,
				level: 2
			}));
	}

	let retryTimer: ReturnType<typeof setTimeout> | undefined;
	function addTiles(L: typeof Leaflet): void {
		const next = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
			// OpenStreetMap rechaza las imágenes que no dicen desde qué web se piden.
			referrerPolicy: 'strict-origin-when-cross-origin',
			maxNativeZoom: 18,
			maxZoom: 22,
			keepBuffer: 1
		});
		let painted = 0;
		let tries = 0;
		next.on('loading', () => (painted = 0));
		next.on('tileload', () => {
			painted += 1;
			tries = 0;
			failed = false;
		});
		// Terminó de pedirlas: si no llegó ninguna, vuelve a intentarlo con calma y solo al final avisa.
		next.on('load', () => {
			if (painted > 0 || tiles !== next) return;
			tries += 1;
			if (tries > 3) {
				failed = true;
				return;
			}
			clearTimeout(retryTimer);
			retryTimer = setTimeout(() => redraw(next), 900 * tries);
		});
		tiles = next;
		next.addTo(map!);
	}
	function redraw(layerToRedraw: Leaflet.TileLayer): void {
		if (tiles === layerToRedraw) layerToRedraw.redraw();
	}

	onMount(() => {
		let disposed = false;
		window.addEventListener('online', retry);
		void import('leaflet').then((module) => {
			if (disposed || !container) return;
			const L = module.default ?? module;
			lib = L;
			const center: [number, number] =
				mode === 'pickup' && store ? [store.latitude, store.longitude] : selectedPoint();
			const initialZoom = mode === 'pickup' ? PICKUP_ZOOM : hasSelectedPoint ? 16.7 : 5.2;
			map = L.map(container, {
				center,
				zoom: initialZoom,
				minZoom,
				maxZoom,
				zoomControl: false,
				attributionControl: false,
				zoomSnap: 0,
				zoomDelta: 1,
				maxBounds: bounds,
				maxBoundsViscosity: 1,
				worldCopyJump: false
			});
			map.createPane('calles').style.zIndex = '250';
			const above = map.createPane('nombres');
			above.style.zIndex = '450';
			above.style.pointerEvents = 'none';
			ground = L.layerGroup().addTo(map);
			names = L.layerGroup().addTo(map);
			layer = L.layerGroup().addTo(map);
			map.on('zoomend moveend', draw);
			map.on('zoomend', drawNames);
			map.on('resize', keepInside);
			ready = true;
			draw();
			void setBase();
		});
		return () => {
			disposed = true;
			turn += 1;
			clearTimeout(retryTimer);
			clearTimeout(creditTimer);
			window.removeEventListener('online', retry);
			map?.remove();
			map = null;
			layer = null;
			ground = null;
			paper = null;
			names = null;
			tiles = null;
		};
	});

	// La agencia elegida (o el local) cambió: se vuelve a pintar y a centrar.
	let lastKey = '';
	$effect(() => {
		const key = `${selected?.id ?? ''}|${selected?.latitude ?? ''}|${selected?.longitude ?? ''}|${store?.latitude ?? ''}|${agencies.length}`;
		void ready;
		if (!ready || !map) return;
		const changedSelection = key !== lastKey && lastKey !== '';
		lastKey = key;
		draw();
		if (changedSelection) {
			// El cuadro anterior ya no manda: se libera antes de ir al lugar nuevo.
			inside = null;
			map.setMinZoom(minZoom);
			map.setMaxZoom(18);
			map.setMaxBounds(bounds);
			if (mode === 'shalom') map.setView(selectedPoint(), hasSelectedPoint ? 16.7 : 5.2, { animate: false });
			void setBase();
		}
	});
</script>

<div
	class="relative isolate overflow-hidden rounded-[20px] border border-border bg-[#e6eef0]"
	data-base={base}
	style:height={`${height}px`}
	role="group"
	aria-label={ariaLabel}
	data-testid={mode === 'pickup' ? 'pickup-map' : 'shalom-map'}
>
	<div bind:this={container} class="h-full w-full"></div>
	<!-- Etiqueta de selección (arriba a la izquierda) -->
	<div class="pointer-events-none absolute top-3 right-[62px] left-3 z-[1000] flex justify-start">
		<button
			type="button"
			class="pointer-events-auto flex max-w-[390px] min-w-0 items-center rounded-[14px] bg-white/95 px-[13px] py-[10px] text-left shadow-[0_4px_10px_rgba(0,0,0,0.16)]"
			onclick={recenter}
			disabled={mode === 'shalom' && !hasSelectedPoint}
		>
			<span class="mr-[10px] flex h-[34px] w-[34px] shrink-0 items-center justify-center rounded-full bg-pink-soft">
				<Icon
					name={mode === 'pickup' ? 'storefront_outlined' : hasSelectedPoint ? 'location_on_rounded' : 'travel_explore_rounded'}
					size={mode === 'pickup' ? 18 : 19}
				/>
			</span>
			<span class="min-w-0">
				<span class="block truncate text-label-lg">
					{mode === 'pickup' ? store?.name : hasSelection ? selectedName : 'Agencias Shalom en el Perú'}
				</span>
				<span class={['block text-body-sm', mode === 'pickup' ? 'line-clamp-2' : 'truncate']}>
					{#if mode === 'pickup'}
						{store?.address}
					{:else if hasSelection && selected?.locality}
						{selected.locality}
					{:else if hasSelection && !hasSelectedPoint}
						Esta agencia todavía no tiene coordenadas.
					{:else}
						Elige una agencia para centrar el mapa.
					{/if}
				</span>
			</span>
		</button>
	</div>
	{#if failed}
		<div class="absolute inset-x-3 bottom-6 z-[1000] rounded-[14px] bg-white/95 px-4 py-3 text-center shadow-[0_4px_10px_rgba(0,0,0,0.16)]" role="status" data-testid="map-failed">
			<p class="text-body-md">El mapa no cargó. Revisa tu conexión.</p>
			<p class="mt-1 flex flex-wrap justify-center gap-x-5">
				{#if externalUrl}<a class="inline-flex min-h-11 items-center underline underline-offset-4" href={externalUrl} target="_blank" rel="noopener">Abrir en Google Maps</a>{/if}
				<button type="button" class="inline-flex min-h-11 items-center underline underline-offset-4" onclick={retry}>Reintentar</button>
			</p>
		</div>
	{/if}
	{#if base === 'streets' || base === 'tiles'}
		<a class={['mapa-credito', credit && 'visto']} href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener" tabindex={credit ? undefined : -1} aria-hidden={!credit}>Mapa: OpenStreetMap</a>
	{/if}
	<!-- Zoom (arriba a la derecha) -->
	<div class="absolute top-3 right-3 z-[1000] overflow-hidden rounded-xl bg-white/95 shadow-[0_4px_10px_rgba(0,0,0,0.16)]">
		<button type="button" class="flex h-10 w-10 items-center justify-center" aria-label="Acercar mapa" title="Acercar mapa" onclick={() => zoom(1)}>
			<Icon name="add_rounded" size={20} />
		</button>
		<div class="mx-auto h-px w-[30px] bg-border"></div>
		<button type="button" class="flex h-10 w-10 items-center justify-center" aria-label="Alejar mapa" title="Alejar mapa" onclick={() => zoom(-1)}>
			<Icon name="remove_rounded" size={20} />
		</button>
	</div>
</div>

<style>
	:global(.expresiones-pin) {
		background: transparent;
		border: 0;
	}
	:global(.leaflet-container) {
		font-family: inherit;
		background: #e6eef0;
	}
	/* Con zoom fraccionario, Chromium deja costuras entre teselas: se funden al pintarlas. */
	:global(.leaflet-container img.leaflet-tile) {
		mix-blend-mode: plus-lighter;
	}
	[data-base='streets'] :global(.leaflet-container) {
		background: #f6f0ea;
	}
	[data-base='peru'] :global(.leaflet-container) {
		background: #d9e9ee;
	}
	.mapa-credito {
		position: absolute;
		z-index: 900;
		right: 10px;
		bottom: 8px;
		padding: 2px 8px;
		border-radius: 999px;
		background: rgb(255 255 255 / 0.85);
		font-size: 11px;
		opacity: 0;
		pointer-events: none;
		transition: opacity 0.4s ease;
	}
	.mapa-credito.visto {
		opacity: 1;
		pointer-events: auto;
	}
	:global(.mapa-nombre span) {
		position: absolute;
		width: max-content;
		font-size: 11px;
		font-weight: 600;
		line-height: 1;
		color: #6d5a55;
		text-shadow:
			0 0 2px #fff,
			0 0 3px #fff,
			0 0 4px #fff;
	}
	:global(.mapa-nombre.nivel-3 span),
	:global(.mapa-nombre.nivel-2 span) {
		color: #3d2a2c;
	}
</style>
