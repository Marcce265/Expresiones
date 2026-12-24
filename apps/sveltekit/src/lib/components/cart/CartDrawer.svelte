<script lang="ts">
	import { tick, untrack } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import Trazo from '#lib/components/Trazo.svelte';
	import EmptyState from '#lib/components/catalog/EmptyState.svelte';
	import CartLines from './CartLines.svelte';
	import CartTotal from './CartTotal.svelte';
	import { cartDrawer, closeCart } from '#lib/cart/drawer.svelte.ts';
	import { cartStore } from '#lib/cart/store.svelte.ts';
	import { metrics } from '#lib/metrics/client.ts';
	import { catalogStore } from '#lib/catalog/store.svelte.ts';
	import { settingsText, StorefrontText } from '#lib/catalog/settings.ts';
	import { resolveQuoteLines, type ResolvedQuoteLine } from '#lib/domain/pricing.ts';
	import { lockScroll, trapTab } from '#lib/ui/capa.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';

	const OUT_MS = 240;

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
			// El aviso «en tu carrito» ya cumplió.
			untrack(() => notices.current?.actionLabel && notices.dismiss(notices.current.id));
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
		if (present) return lockScroll();
	});

	function onKeydown(event: KeyboardEvent): void {
		if (!cartDrawer.open) return;
		if (event.key === 'Escape') {
			event.preventDefault();
			event.stopPropagation();
			closeCart();
			return;
		}
		if (event.key === 'Tab' && panel) trapTab(event, panel);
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
	<div class="raiz" data-testid="cart-drawer-root">
		<!-- Fondo atenuado: tocarlo cierra. -->
		<button
			type="button"
			class="velo"
			style:opacity={shown ? 1 - progress : 0}
			style:transition={dragX === null ? undefined : 'none'}
			tabindex="-1"
			aria-label="Cerrar el carrito"
			data-testid="cart-scrim"
			onclick={closeCart}
		></button>
		<div
			bind:this={panel}
			class={['panel', shown && 'si']}
			style:transform={shown && dragX !== null ? `translateX(${dragX}px)` : undefined}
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
			<header>
				<h2 id="cart-drawer-title" class="letrero">Tu carrito</h2>
				<button bind:this={closeButton} type="button" class="equis" aria-label="Cerrar el carrito" data-testid="cart-close" onclick={closeCart}>
					<Trazo name="x" />
				</button>
			</header>

			<div class="cuerpo" data-testid="drawer-body">
				{#if loading}
					<div class="espera" aria-hidden="true"></div>
				{:else if resolved.length === 0}
					<EmptyState
						title={text(StorefrontText.quoteEmptyTitle) || 'Tu carrito está vacío'}
						message={text(StorefrontText.quoteEmptyBody) || 'Explora el catálogo y agrega los materiales que quieras consultar.'}
					>
						{#snippet action()}<button type="button" class="boton" data-testid="drawer-explore" onclick={() => go('/catalogo')}>Ver productos</button>{/snippet}
					</EmptyState>
				{:else}
					<CartLines {resolved} {productsById} />
				{/if}
			</div>

			{#if resolved.length > 0}
				<footer>
					<CartTotal {resolved} />
					<button type="button" class="boton" data-testid="drawer-coordinar" onclick={() => go('/coordinar')}>Continuar con mi pedido</button>
					<button type="button" class="enl" data-testid="drawer-seguir" onclick={closeCart}>Seguir viendo</button>
				</footer>
			{/if}
		</div>
	</div>
{/if}

<style>
	.raiz {
		position: fixed;
		inset: 0;
		z-index: 50;
	}
	.velo {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		cursor: default;
		background: #3b162173;
		transition: opacity 0.26s;
	}
	/* Entra con calma y sale rápido; si se reabre a medio cerrar, sigue desde donde va. */
	.panel {
		position: absolute;
		inset: 12px 12px 12px auto;
		display: flex;
		overflow: hidden;
		border-radius: var(--r);
		flex-direction: column;
		width: min(calc(100vw - 48px), 460px);
		background: var(--marfil);
		outline: 0;
		touch-action: pan-y;
		transform: translateX(calc(100% + 14px));
		transition: transform 0.24s var(--panel);
	}
	.panel.si {
		transform: none;
		transition: transform 0.38s var(--panel);
	}
	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		padding: 16px 14px 10px 24px;
	}
	h2 {
		font-size: 30px;
		line-height: 1.15;
	}
	.equis {
		display: grid;
		place-items: center;
		width: 44px;
		height: 44px;
		border-radius: 50%;
		background: var(--fondo);
	}
	.cuerpo {
		position: relative;
		flex: 1;
		min-height: 0;
		padding: 0 24px;
		overflow: hidden auto;
		overscroll-behavior: contain;
	}
	.espera {
		height: 140px;
	}
	footer {
		display: grid;
		padding: 16px 24px max(12px, env(safe-area-inset-bottom));
		border-top: 1px solid var(--linea);
	}
	footer .boton {
		margin-top: 14px;
	}
	footer .enl {
		justify-self: center;
		margin-top: 4px;
	}
	@media (max-width: 480px) {
		.panel {
			width: calc(100vw - 24px);
		}
		.cuerpo {
			padding: 0 18px;
		}
		footer {
			padding-inline: 18px;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.panel,
		.panel.si {
			transition-duration: 0.12s;
		}
	}
</style>
