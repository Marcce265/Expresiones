<script lang="ts">
	import 'leaflet/dist/leaflet.css';
	import { onMount } from 'svelte';
	import type * as Leaflet from 'leaflet';
	import Icon from '#lib/components/Icon.svelte';
	import { iconPaths } from '#lib/icons/paths.ts';
	import { createLimiter } from '#lib/checkout/consent.ts';
	import type { ShalomAgency } from '#lib/checkout/shalom.ts';

	/** Mapa de OpenStreetMap con Leaflet: el local de recojo o las agencias Shalom. */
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
	const PICKUP_ZOOM = 17.2;
	const bounds: [[number, number], [number, number]] = [
		[-19.5, -82.5],
		[0.5, -67.5]
	];

	let container = $state<HTMLDivElement | null>(null);
	let map: Leaflet.Map | null = null;
	let lib: typeof Leaflet | null = null;
	let layer: Leaflet.LayerGroup | null = null;
	let ready = $state(false);
	/** Ninguna imagen del mapa llegó (sin señal o red que lo bloquea): se ofrece otra salida, nunca un cuadro vacío. */
	let failed = $state(false);
	let tiles: Leaflet.TileLayer | null = null;
	const externalUrl = $derived.by(() => {
		const point = mode === 'pickup' ? (store ? [store.latitude, store.longitude] : null) : hasSelectedPoint ? selectedPoint() : null;
		return point ? `https://www.google.com/maps/search/?api=1&query=${point.join(',')}` : null;
	});
	function retry(): void {
		failed = false;
		tiles?.redraw();
	}

	const minZoom = $derived(mode === 'pickup' ? 11 : 4.5);
	const maxZoom = $derived(mode === 'pickup' ? 18.5 : 18);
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
			map.setView(selectedPoint(), 17);
		}
	}

	function zoom(delta: number): void {
		if (map && allowZoom()) map.setZoom(Math.min(maxZoom, Math.max(minZoom, map.getZoom() + delta)));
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

	onMount(() => {
		let disposed = false;
		let retryTimer: ReturnType<typeof setTimeout> | undefined;
		window.addEventListener('online', retry);
		void import('leaflet').then((module) => {
			if (disposed || !container) return;
			const L = module.default ?? module;
			lib = L;
			const center: [number, number] =
				mode === 'pickup' && store ? [store.latitude, store.longitude] : selectedPoint();
			const initialZoom = mode === 'pickup' ? PICKUP_ZOOM : hasSelectedPoint ? 17 : 5.2;
			map = L.map(container, {
				center,
				zoom: initialZoom,
				minZoom,
				maxZoom,
				zoomControl: false,
				attributionControl: true,
				zoomSnap: 0,
				zoomDelta: 1,
				maxBounds: bounds,
				maxBoundsViscosity: 1,
				worldCopyJump: false
			});
			map.attributionControl.setPrefix(false);
			tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
				// OpenStreetMap rechaza las imágenes que no dicen desde qué web se piden.
				referrerPolicy: 'strict-origin-when-cross-origin',
				maxNativeZoom: 18,
				maxZoom: 22,
				keepBuffer: 1,
				attribution: '© OpenStreetMap'
			});
			let painted = 0;
			let retried = false;
			tiles.on('loading', () => (painted = 0));
			tiles.on('tileload', () => {
				painted += 1;
				retried = false;
				failed = false;
			});
			// Terminó de pedirlas: si no llegó ninguna, reintenta una vez y luego avisa.
			tiles.on('load', () => {
				if (painted > 0) return;
				if (retried) failed = true;
				else {
					retried = true;
					clearTimeout(retryTimer);
					retryTimer = setTimeout(() => tiles?.redraw(), 1200);
				}
			});
			tiles.addTo(map);
			layer = L.layerGroup().addTo(map);
			map.on('zoomend moveend', draw);
			ready = true;
			draw();
		});
		return () => {
			disposed = true;
			clearTimeout(retryTimer);
			window.removeEventListener('online', retry);
			map?.remove();
			map = null;
			layer = null;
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
		if (changedSelection && mode === 'shalom') {
			map.setView(selectedPoint(), hasSelectedPoint ? 17 : 5.2);
		}
	});
</script>

<div
	class="relative isolate overflow-hidden rounded-[20px] border border-border bg-[#e6eef0]"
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
	:global(.leaflet-control-attribution) {
		font-size: 9px;
	}
</style>
