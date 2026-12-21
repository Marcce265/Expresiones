<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { fallbackHeroImage } from '#lib/catalog/images.ts';
	import { categoryIcons, defaultCategories } from '#lib/catalog/categories.ts';
	import type { CatalogCategory } from '#lib/catalog/types.ts';

	interface Props {
		title: string;
		subtitle: string;
		searchHint: string;
		heroImage: string;
		/** Texto actual de la búsqueda (controlado por la página). */
		query: string;
		showHero: boolean;
		loading: boolean;
		onInput: (value: string) => void;
		onSubmit: (value: string) => void;
		onClear: () => void;
		/** Categorías públicas con productos, en el orden de la dueña. */
		categories?: readonly CatalogCategory[];
	}
	let { title, subtitle, searchHint, heroImage, query, showHero, loading, onInput, onSubmit, onClear, categories = defaultCategories }: Props = $props();

	// Texto escrito en el campo; el filtrado de la página va con retraso, el envío no.
	let typed = $state('');
	$effect(() => {
		typed = query;
	});
	let heroSrc = $state('');
	$effect(() => {
		heroSrc = heroImage;
	});

	// Palabra clave en cursiva rosada: «crear y expresar» o, si no está, la última palabra.
	const headline = $derived.by(() => {
		const text = title;
		const accent = 'crear y expresar';
		const at = text.toLowerCase().indexOf(accent);
		if (at >= 0) {
			return { before: text.slice(0, at), accent: text.slice(at, at + accent.length), after: text.slice(at + accent.length) };
		}
		const trimmed = text.trim();
		const lastSpace = trimmed.lastIndexOf(' ');
		if (lastSpace > 0 && lastSpace < trimmed.length - 1) {
			return { before: trimmed.slice(0, lastSpace + 1), accent: trimmed.slice(lastSpace + 1), after: '' };
		}
		return { before: trimmed, accent: '', after: '' };
	});
</script>

<div class="intro-wrap">
<div class="intro" class:single={!showHero}>
	<div class="intro-copy flex flex-col justify-center rounded-2xl border border-border bg-surface">
		{#if loading}
			<div class="space-y-3" aria-hidden="true">
				<div class="h-9 w-3/4 animate-pulse rounded-lg bg-card-edge"></div>
				<div class="h-4 w-full animate-pulse rounded bg-card-edge"></div>
			</div>
		{:else}
			<h1 class="headline font-display font-medium text-ink">
				{headline.before}{#if headline.accent}<em class="font-normal text-pink-strong">{headline.accent}</em>{/if}{headline.after}
			</h1>
			<p class="subtitle mt-2 text-muted">{subtitle}</p>
		{/if}

		<form
			class="search mt-[18px] flex h-[46px] max-w-[460px] items-center rounded-full surface-sunken focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-rose"
			role="search"
			onsubmit={(event) => {
				event.preventDefault();
				onSubmit(typed);
			}}
		>
			<Icon name="search_rounded" size={19} class="mr-2 ml-[14px] text-muted" />
			<input
				type="search"
				name="q"
				value={typed}
				maxlength="80"
				placeholder={loading ? '' : searchHint}
				autocomplete="off"
				aria-label="Buscar productos"
				class="search-input min-w-0 flex-1 bg-transparent py-3 text-[12.5px] leading-[1.45] text-ink outline-none placeholder:text-muted"
				oninput={(event) => {
					typed = event.currentTarget.value;
					onInput(typed);
				}}
			/>
			{#if typed !== ''}
				<button type="button" class="flex h-8 w-8 items-center justify-center text-ink" aria-label="Limpiar búsqueda" onclick={onClear}>
					<Icon name="close_rounded" size={16} />
				</button>
			{/if}
			<button
				type="submit"
				class="btn-search m-1 h-9 min-w-[78px] rounded-full bg-rose px-4 text-[11.5px] font-bold text-crema shadow-[var(--flotante)]"
			>
				Buscar
			</button>
		</form>

		<div class="popular mt-[13px] flex flex-wrap items-center gap-[7px]">
			<span class="text-[10px] leading-[1.45] text-muted">Popular:</span>
			<button type="button" class="chip-soft px-[11px] py-[6px] text-[10.5px] leading-none" onclick={() => onSubmit('Limpiapipas')}>
				Limpiapipas
			</button>
			{#each categories as category (category.slug)}
				<a href={`/catalogo?categoria=${encodeURIComponent(category.slug)}`} class="chip-soft gap-[5px] px-[11px] py-[6px] text-[10.5px] leading-none">
					<Icon name={categoryIcons(category.slug).filled} size={12.5} />
					{category.name}
				</a>
			{/each}
		</div>
	</div>

	{#if showHero}
		<div class="intro-hero relative overflow-hidden rounded-2xl bg-card-edge">
			<!-- Sin dirección no se dibuja la imagen: evita el onerror en línea que la CSP bloquea. -->
			{#if heroSrc !== ''}
			<img
				src={heroSrc}
				alt="Estantes con limpiapipas de colores en el local de Expresiones"
				width="1200"
				height="800"
				fetchpriority="high"
				decoding="async"
				class="absolute inset-0 h-full w-full object-cover"
				onerror={() => {
					if (heroSrc !== fallbackHeroImage) heroSrc = fallbackHeroImage;
				}}
			/>
			{/if}
			<div class="absolute inset-0 bg-gradient-to-b from-transparent to-black/20"></div>
		</div>
	{/if}
</div>

</div>

<style>
	.intro-wrap {
		container-type: inline-size;
	}
	.intro {
		display: grid;
		grid-template-columns: 1fr;
		gap: 16px;
	}
	.intro-copy {
		padding: 22px 22px 24px;
	}
	.headline {
		font-size: 30px;
		line-height: 1.12;
		letter-spacing: -0.35px;
	}
	.subtitle {
		font-size: 14px;
		line-height: 1.42;
	}
	.intro-hero {
		aspect-ratio: 1.48;
	}
	/* Ancho útil >= 940 px: texto y foto lado a lado (55/45, mínimo 350 px). */
	@container (min-width: 940px) {
		.intro {
			grid-template-columns: 55fr 45fr;
			column-gap: 18px;
			row-gap: 0;
			min-height: 350px;
		}
		.intro-copy {
			padding: 19px 30px;
		}
		.headline {
			font-size: 33px;
			letter-spacing: -0.45px;
		}
		.subtitle {
			font-size: 12.5px;
			display: -webkit-box;
			-webkit-line-clamp: 2;
			line-clamp: 2;
			-webkit-box-orient: vertical;
			overflow: hidden;
		}
		.search {
			margin-top: 16px;
		}
		.popular {
			margin-top: 11px;
		}
		.intro-hero {
			aspect-ratio: auto;
		}
		.intro.single {
			grid-template-columns: 1fr;
			min-height: 0;
		}
	}
</style>
