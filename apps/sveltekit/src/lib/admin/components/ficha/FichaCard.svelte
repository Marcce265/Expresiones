<script lang="ts">
	import type { FichaCard } from '../../fichas-cards.ts';
	import FichaIcon from './FichaIcon.svelte';

	interface Props {
		card: FichaCard;
		displayName: string;
		/** Oculto, Agotado o Destacado; los disponibles no llevan aviso. */
		label?: string | null;
		onopen: () => void;
	}
	let { card, displayName, label = null, onopen }: Props = $props();
	let failed = $state(false);
	$effect(() => {
		void card.image;
		failed = false;
	});
</script>

<article class="fc" data-product={card.slug ?? card.id} data-testid="admin-product-card">
	<div class="im">
		{#if card.image && !failed}<img src={card.image} alt="" loading="lazy" decoding="async" draggable="false" style={card.style} onerror={() => (failed = true)} />{:else}<FichaIcon name="camara" size={34} />{/if}
		{#if card.badge}<span class="badge" data-testid="ficha-badge">{card.badge}</span>{/if}
		{#if label}<span class="badge estado" data-testid="admin-product-badges">{label}</span>{/if}
	</div>
	<h3>{displayName}</h3>
	<p data-testid="admin-product-price">{#if card.price}<b>{card.price}</b> <span>{card.detail}</span>{:else}Sin precio{/if}</p>
	<button type="button" class="abrir" aria-label="Editar {card.name}" onclick={onopen}></button>
</article>

<style>
	.fc {
		position: relative;
		min-width: 0;
	}
	.im {
		position: relative;
		aspect-ratio: 1;
		border-radius: 18px;
		overflow: hidden;
		background: var(--petalo);
		color: var(--rosa);
		display: grid;
		place-items: center;
		box-shadow: 0 1px 2px #80523718, 0 4px 14px #80523714;
	}
	img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		max-width: none;
		object-fit: cover;
	}
	h3 {
		margin-top: 9px;
		font-size: 0.94rem;
		font-weight: 700;
		line-height: 1.25;
		overflow-wrap: anywhere;
	}
	p {
		color: var(--suave);
		font-size: 0.875rem;
		font-weight: 600;
	}
	p b {
		color: var(--rosa);
		font-size: 1rem;
		font-weight: 800;
	}
	.badge {
		position: absolute;
		left: 8px;
		top: 8px;
		padding: 3px 11px;
		border-radius: 99px;
		background: var(--texto);
		color: #fff;
		font-size: 0.8rem;
		font-weight: 700;
	}
	.badge.estado {
		top: auto;
		bottom: 8px;
		background: #fff;
		color: var(--texto);
	}
	/* Toda la tarjeta abre la ficha. */
	.abrir {
		position: absolute;
		inset: 0;
		width: 100%;
		border-radius: 18px;
	}
	@media (hover: hover) {
		.im {
			transition: transform 0.15s;
		}
		.fc:hover .im {
			transform: translateY(-3px);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.im {
			transition: none;
		}
	}
</style>
