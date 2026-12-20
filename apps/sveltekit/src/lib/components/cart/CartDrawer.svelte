<script lang="ts">
	import { tick } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Icon from '#lib/components/Icon.svelte';
	import EmptyState from '#lib/components/catalog/EmptyState.svelte';
	import CartLines from './CartLines.svelte';
	import { cartDrawer, closeCart } from '#lib/cart/drawer.svelte.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { metrics } from '#lib/metrics/client.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { settingsText, StorefrontText } from '#lib/catalog/settings.ts';
	import { resolveQuoteLines, type ResolvedQuoteLine } from '#lib/domain/pricing.ts';

	const OUT_MS = 260;

	/** `present`: montado en el DOM (entrando, abierto o saliendo). `shown`: en su posición final. */
	let present = $state(false);
	let shown = $state(false);
	let panel = $state<HTMLElement | null>(null);
	let closeButton = $state<HTMLButtonElement | null>(null);
	let dragX = $state<number | null>(null);
	let removeTimer: ReturnType<typeof setTimeout> | undefined;

	const catalog = $derived(catalogStore.catalog);
	const productsById = $derived(new Map((catalog?.products ?? []).map((product) => [product.id, product])));
	const resolved = $derived<ResolvedQuoteLine[]>(resolveQuoteLines(cartStore.lines, productsById));
	const loading = $derived(catalog === null && catalogStore.status !== 'error' && cartStore.lines.length > 0);
	const text = (key: string): string => (catalog ? settingsText(catalog.settings, key) : '');

	// Abrir/cerrar: la transición CSS se puede interrumpir en cualquier momento (reabrir a medio cerrar).
	$effect(() => {
		const open = cartDrawer.open;
		clearTimeout(removeTimer);
		if (open) {
			present = true;
			metrics.recordCartView();
			const frame = requestAnimationFrame(() => requestAnimationFrame(() => (shown = true)));
			void tick().then(() => closeButton?.focus({ preventScroll: true }));
			return () => cancelAnimationFrame(frame);
		}
		shown = false;
		dragX = null;
		if (present) removeTimer = setTimeout(() => (present = false), OUT_MS + 40);
	});

	// El foco vuelve al control que abrió el panel.
	let wasOpen = false;
	$effect(() => {
		const open = cartDrawer.open;
		if (wasOpen && !open) {
			const opener = cartDrawer.opener;
			if (opener?.isConnected) opener.focus({ preventScroll: true });
			cartDrawer.opener = null;
		}
		wasOpen = open;
	});

	// Al cambiar de ruta se cierra.
	$effect(() => {
		void page.url.pathname;
		closeCart();
	});

	// El fondo no se desplaza mientras el panel está abierto.
	$effect(() => {
		if (!present) return;
		const { body, documentElement } = document;
		const previous = { overflow: body.style.overflow, padding: body.style.paddingRight };
		const gap = window.innerWidth - documentElement.clientWidth;
		body.style.overflow = 'hidden';
		if (gap > 0) body.style.paddingRight = `${gap}px`;
		return () => {
			body.style.overflow = previous.overflow;
			body.style.paddingRight = previous.padding;
		};
	});

	function onKeydown(event: KeyboardEvent): void {
		if (!cartDrawer.open) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			closeCart();
			return;
		}
		if (event.key !== 'Tab' || !panel) return;
		// Atrapa el foco dentro del panel.
		const items = [...panel.querySelectorAll<HTMLElement>('a[href], button:not([disabled]), input:not([disabled])')].filter(
			(el) => el.getClientRects().length > 0
		);
		if (items.length === 0) return;
		const first = items[0]!;
		const last = items[items.length - 1]!;
		const active = document.activeElement;
		if (!panel.contains(active)) {
			event.preventDefault();
			first.focus();
		} else if (event.shiftKey && active === first) {
			event.preventDefault();
			last.focus();
		} else if (!event.shiftKey && active === last) {
			event.preventDefault();
			first.focus();
		}
	}

	// Deslizar a la derecha con el dedo: el panel sigue al dedo 1:1 y se suelta por distancia o velocidad.
	let drag: { id: number; x0: number; y0: number; t0: number; active: boolean; lastX: number; lastT: number; v: number } | null = null;
	function onPointerDown(event: PointerEvent): void {
		if (event.pointerType !== 'touch') return;
		drag = { id: event.pointerId, x0: event.clientX, y0: event.clientY, t0: event.timeStamp, active: false, lastX: event.clientX, lastT: event.timeStamp, v: 0 };
	}
	function onPointerMove(event: PointerEvent): void {
		if (!drag || event.pointerId !== drag.id) return;
		const dx = event.clientX - drag.x0;
		const dy = event.clientY - drag.y0;
		if (!drag.active) {
			if (Math.abs(dx) < 8 && Math.abs(dy) < 8) return;
			if (dx <= 0 || Math.abs(dy) > Math.abs(dx)) {
				drag = null;
				return;
			}
			drag.active = true;
			panel?.setPointerCapture(event.pointerId);
		}
		const dt = event.timeStamp - drag.lastT;
		if (dt > 0) drag.v = (event.clientX - drag.lastX) / dt;
		drag.lastX = event.clientX;
		drag.lastT = event.timeStamp;
		dragX = Math.max(0, dx);
	}
	function onPointerEnd(event: PointerEvent): void {
		if (!drag || event.pointerId !== drag.id) return;
		const wasActive = drag.active;
		const velocity = drag.v;
		drag = null;
		if (!wasActive) return;
		const width = panel?.offsetWidth ?? 400;
		const distance = dragX ?? 0;
		dragX = null;
		if (distance > width * 0.35 || velocity > 0.5) closeCart();
	}

	function go(href: string): void {
		closeCart();
		void goto(href);
	}

	const progress = $derived(dragX === null || !panel ? 0 : Math.min(1, dragX / (panel.offsetWidth || 400)));
</script>

<svelte:window onkeydown={onKeydown} />

{#if present}
	<div class="fixed inset-0 z-50" data-testid="cart-drawer-root">
		<!-- Fondo atenuado: tocarlo cierra. -->
		<button
			type="button"
			class="drawer-scrim absolute inset-0 h-full w-full cursor-default border-0 bg-plum/45 p-0"
			style:opacity={shown ? (dragX === null ? 1 : 1 - progress) : 0}
			style:transition={dragX === null ? undefined : 'none'}
			tabindex="-1"
			aria-label="Cerrar el carrito"
			data-testid="cart-scrim"
			onclick={closeCart}
		></button>
		<div
			bind:this={panel}
			class="drawer-panel surface-relief outline-none absolute inset-y-0 right-0 flex w-[min(88vw,420px)] flex-col rounded-l-[26px] lg:w-[440px] lg:max-w-[440px]"
			style:transform={shown ? (dragX === null ? 'translateX(0)' : `translateX(${dragX}px)`) : 'translateX(100%)'}
			style:transition={dragX === null ? undefined : 'none'}
			role="dialog"
			tabindex="-1"
			aria-modal="true"
			aria-labelledby="cart-drawer-title"
			data-testid="cart-drawer"
			onpointerdown={onPointerDown}
			onpointermove={onPointerMove}
			onpointerup={onPointerEnd}
			onpointercancel={onPointerEnd}
		>
			<header class="flex items-center gap-3 px-5 pt-[18px] pb-3">
				<h2 id="cart-drawer-title" class="min-w-0 flex-1 font-display text-headline-sm">Tu carrito</h2>
				{#if resolved.length > 0}
					<span class="surface-sunken rounded-full px-3 py-[6px] text-label-md text-muted" data-testid="drawer-count">
						{resolved.length} {resolved.length === 1 ? 'producto' : 'productos'}
					</span>
				{/if}
				<button
					bind:this={closeButton}
					type="button"
					class="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-ink hover:bg-pink-soft/70"
					aria-label="Cerrar el carrito"
					data-testid="cart-close"
					onclick={closeCart}
				>
					<Icon name="close_rounded" size={22} />
				</button>
			</header>

			<div class="min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-contain px-5 pb-3" data-testid="drawer-body">
				{#if loading}
					<div class="h-[140px] animate-pulse rounded-card surface-sunken" aria-hidden="true"></div>
				{:else if resolved.length === 0}
					<EmptyState
						icon="shopping_bag_outlined"
						title={text(StorefrontText.quoteEmptyTitle) || 'Tu cotización está vacía'}
						message={text(StorefrontText.quoteEmptyBody) || 'Explora el catálogo y agrega los materiales que quieras consultar.'}
					/>
				{:else}
					<div data-testid="cart-lines">
						<CartLines {resolved} {productsById} />
					</div>
				{/if}
			</div>

			<footer class="drawer-foot px-5 pt-3 pb-[calc(16px+env(safe-area-inset-bottom))]">
				{#if resolved.length > 0}
					<a
						href="/coordinar"
						class="btn-filled w-full"
						data-testid="drawer-coordinar"
						onclick={(event) => {
							event.preventDefault();
							go('/coordinar');
						}}>Coordinar</a
					>
				{/if}
				<button
					type="button"
					class="mt-2 flex min-h-11 w-full items-center justify-center rounded-full px-4 py-[10px] text-[13.5px] font-semibold text-rose-deep surface-relief"
					data-testid="drawer-seguir"
					onclick={() => (resolved.length === 0 ? go('/catalogo?categoria=materials') : closeCart())}
				>
					{resolved.length === 0 ? 'Explorar catálogo' : 'Seguir viendo'}
				</button>
			</footer>
		</div>
	</div>
{/if}

<style>
	/* Solo transform/opacity: entra y sale con ease-out fuerte (interrumpible). */
	.drawer-panel {
		touch-action: pan-y;
		will-change: transform;
		transition: transform 260ms cubic-bezier(0.23, 1, 0.32, 1);
		box-shadow: -10px 0 32px #622b2d29;
	}
	.drawer-scrim {
		transition: opacity 260ms cubic-bezier(0.23, 1, 0.32, 1);
	}
	.drawer-foot {
		background: linear-gradient(0deg, #faf4ec, #fcf8f2);
		box-shadow: 0 -6px 14px -8px #622b2d2e;
	}
	@media (prefers-reduced-motion: reduce) {
		/* Sigue animando (el dueño tiene las animaciones del sistema apagadas): más corto y sin desplazamiento largo. */
		.drawer-panel,
		.drawer-scrim {
			transition-duration: 160ms;
		}
	}
</style>
