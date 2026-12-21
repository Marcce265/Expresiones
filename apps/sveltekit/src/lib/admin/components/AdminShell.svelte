<script lang="ts">
	import { tick, type Snippet } from 'svelte';
	import EeIcon from './ee/EeIcon.svelte';
	import ramoHoja from '../assets/marca-ramo-hoja.webp';
	import type { SectionKey } from '../types.ts';

	interface Props {
		section: SectionKey;
		/** Pantalla actual: al cambiar vuelve al principio. */
		view: string;
		onselect: (section: SectionKey) => void;
		/** «Catálogo» pulsado estando ya en Catálogo: vuelve a Materiales sin filtros. */
		onhome: () => void;
		/** Botón «Nuevo producto» (solo en Catálogo). */
		onadd: () => void;
		/** Hojas de reclamación sin responder (puntito en el menú). */
		pending?: number;
		/** `true` mientras hay un editor encima: el panel de fondo no recibe foco ni clics. */
		blocked?: boolean;
		children: Snippet;
	}
	let { section, view, onselect, onhome, onadd, blocked = false, pending = 0, children }: Props = $props();

	/** Rutas del HTML aprobado; las pantallas técnicas se tratan como «del menú». */
	const titles: Partial<Record<SectionKey, string>> = {
		cover: 'Portada',
		analytics: 'Actividad',
		settings: 'Contenido',
		audit: 'Auditoría',
		'cart-advanced': 'Formulario',
		complaints: 'Reclamos',
		quotes: 'Cotizaciones',
		categories: 'Categorías'
	};
	const slot = $derived(section === 'catalog' ? 0 : section === 'quotes' ? 1 : section === 'cart' ? 2 : 3);
	const area = $derived(slot === 3 ? (titles[section] ?? 'Menú') : 'Menú');

	let open = $state(false);
	let wrap: HTMLElement | undefined = $state();
	let menuButton: HTMLButtonElement | undefined = $state();
	let firstView = true;

	let main = $state<HTMLElement | null>(null);

	function hideQuick(restoreFocus = false) {
		open = false;
		if (restoreFocus) menuButton?.focus({ preventScroll: true });
	}

	/** Al cambiar de sección: vuelve arriba y, si nadie tiene el foco, lo pone en el título. */
	$effect(() => {
		void view;
		open = false;
		window.scrollTo(0, 0);
		if (firstView) {
			firstView = false;
			return;
		}
		// Algunas secciones pintan su título cuando terminan de cargar: se espera hasta 3 s.
		let observer: MutationObserver | undefined;
		let timer: ReturnType<typeof setTimeout> | undefined;
		// El título que recibió el foco: si la sección lo vuelve a pintar al terminar de cargar,
		// el foco cae en <body> y se pasa al título nuevo. Nunca se le quita a un diálogo o control.
		let focused: HTMLElement | null = null;
		const focusTitle = () => {
			const title = main?.querySelector<HTMLElement>('.admin-section-title');
			if (!title) return false;
			const active = document.activeElement;
			if (!active || active === document.body || !main?.contains(active)) {
				title.focus({ preventScroll: true });
				focused = title;
			}
			return true;
		};
		void tick().then(() => {
			if (!main) return;
			let seen = focusTitle();
			observer = new MutationObserver(() => {
				if (!seen) {
					seen = focusTitle();
					return;
				}
				const active = document.activeElement;
				if (focused && !focused.isConnected && (!active || active === document.body)) focusTitle();
			});
			observer.observe(main, { childList: true, subtree: true });
			timer = setTimeout(() => observer?.disconnect(), 3000);
		});
		return () => {
			observer?.disconnect();
			clearTimeout(timer);
		};
	});

	function choose(key: SectionKey) {
		hideQuick();
		onselect(key);
	}

	function onQuick(event: MouseEvent) {
		const choice = (event.target as HTMLElement).closest<HTMLButtonElement>('button');
		if (!choice) return;
		hideQuick(true);
		if (choice.dataset.exit !== undefined) {
			if (section !== 'catalog') onselect('catalog');
		} else if (choice.dataset.to && choice.dataset.to !== section) onselect(choice.dataset.to as SectionKey);
	}

	function onWrapKey(event: KeyboardEvent) {
		if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(event.key)) return;
		event.preventDefault();
		open = true;
		void tick().then(() => {
			const items = [...(wrap?.querySelectorAll<HTMLButtonElement>('.quick button') ?? [])];
			const index = items.indexOf(document.activeElement as HTMLButtonElement);
			const next =
				event.key === 'Home'
					? 0
					: event.key === 'End'
						? items.length - 1
						: event.key === 'ArrowDown'
							? (index + 1) % items.length
							: index < 1
								? items.length - 1
								: index - 1;
			items[next]?.focus({ preventScroll: true });
		});
	}
</script>

<svelte:document
	onpointerdown={(event) => {
		if (open && wrap && !wrap.contains(event.target as Node)) hideQuick();
	}}
	onfocusin={(event) => {
		if (open && wrap && !wrap.contains(event.target as Node)) hideQuick();
	}}
	onkeydown={(event) => {
		if (event.key === 'Escape' && open) {
			event.preventDefault();
			hideQuick(true);
		}
	}}
/>

<div inert={blocked} data-testid="admin-shell">
	<main class={['ee-main', (section === 'analytics' || section === 'complaints') && 'activity']} data-testid="admin-main" bind:this={main}>
		{#key view}
			{@render children()}
		{/key}
	</main>
	<div class="fade"></div>
	<div class="dock">
		<nav class="dock-nav" aria-label="Menú principal" data-testid="admin-nav">
			<span class="flower" role="img" aria-label="Expresiones Eternas" style:background-image="url({ramoHoja})"></span>
			<button
				type="button"
				class:active={slot === 0}
				aria-current={slot === 0 ? 'page' : undefined}
				aria-label="Catálogo"
				onclick={() => {
					hideQuick();
					if (section === 'catalog') onhome();
					else onselect('catalog');
				}}><EeIcon name="grid" /><span class="txt">Catálogo</span></button
			>
			<button
				type="button"
				class:active={slot === 1}
				aria-current={slot === 1 ? 'page' : undefined}
				aria-label="Cotizaciones"
				data-testid="nav-quotes"
				onclick={() => choose('quotes')}><EeIcon name="quote" /><span class="txt">Cotizaciones</span></button
			>
			<button
				type="button"
				class:active={slot === 2}
				aria-current={slot === 2 ? 'page' : undefined}
				aria-label="Entregas"
				onclick={() => choose('cart')}><EeIcon name="truck" /><span class="txt">Entregas</span></button
			>
			<div class="more-wrap" bind:this={wrap} role="presentation" onkeydown={onWrapKey}>
				<button
					type="button"
					class="menu-button"
					class:active={slot === 3}
					bind:this={menuButton}
					aria-current={slot === 3 ? 'page' : undefined}
					aria-label={pending > 0 ? `Menú (${pending} reclamos sin responder)` : 'Menú'}
					aria-expanded={open}
					aria-controls="ee-quick"
					data-testid="admin-menu-button"
					onclick={() => (open ? hideQuick(true) : (open = true))}><EeIcon name="menu" /><span class="txt">{area}</span>{#if pending > 0}<i class="dot" aria-hidden="true" data-testid="menu-dot"></i>{/if}</button
				>
				<div class="quick" id="ee-quick" role="group" aria-label="Más opciones" hidden={!open} data-testid="admin-menu">
					<button type="button" data-to="categories" onclick={onQuick} aria-current={section === 'categories' ? 'page' : undefined} data-testid="nav-categories"><EeIcon name="sort" />Categorías</button>
					<button type="button" data-to="cover" onclick={onQuick} aria-current={section === 'cover' ? 'page' : undefined}><EeIcon name="cover" />Portada</button>
					<button type="button" data-to="analytics" onclick={onQuick} aria-current={section === 'analytics' ? 'page' : undefined}><EeIcon name="activity" />Actividad</button>
					<button type="button" data-to="complaints" onclick={onQuick} aria-current={section === 'complaints' ? 'page' : undefined}><EeIcon name="book" />Reclamos{#if pending > 0}<b class="count" data-testid="complaints-count">{pending}</b>{/if}</button>
					<button type="button" class="exit" data-exit onclick={onQuick}><EeIcon name="leave" />Salir</button>
				</div>
			</div>
		</nav>
	</div>
	<!-- Fuera de la barra: la barra queda centrada y «Nuevo producto» va a la derecha. -->
	{#if section === 'catalog'}
		<button type="button" class="add" aria-label="Nuevo producto" title="Nuevo producto" data-testid="admin-add" onclick={onadd}
			><EeIcon name="plus" /><span class="txt">Nuevo producto</span></button
		>
	{/if}
</div>
