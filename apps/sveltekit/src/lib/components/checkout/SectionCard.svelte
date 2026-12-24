<script lang="ts">
	import type { Snippet } from 'svelte';

	/** Paso del formulario: número dorado, título y contenido. */
	interface Props {
		number: string;
		title: string;
		description: string;
		testid?: string;
		children: Snippet;
	}
	let { number, title, description, testid, children }: Props = $props();
</script>

<section data-testid={testid}>
	<h2 class="subtitulo"><span aria-hidden="true">{number}</span>{title}</h2>
	{#if description}<p class="apunte">{description}</p>{/if}
	<div>{@render children()}</div>
</section>

<style>
	section {
		min-width: 0;
	}
	h2 {
		display: flex;
		align-items: center;
	}
	h2 span {
		display: grid;
		flex: none;
		place-items: center;
		width: 34px;
		height: 34px;
		margin-right: 12px;
		border-radius: 50%;
		background: var(--vino);
		color: #fff;
		font: 800 16px/1 var(--font-body);
	}
	.apunte {
		margin: 4px 0 0 46px;
	}
	@media (max-width: 760px) {
		.apunte {
			margin-left: 0;
		}
	}
	div {
		margin-top: 18px;
	}
</style>
