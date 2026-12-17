<script lang="ts">
	import StoreFooter from './StoreFooter.svelte';

	interface Props {
		title: string;
		note?: string;
	}
	let { title, note = 'Esta pantalla se construye en una fase posterior.' }: Props = $props();
</script>

<svelte:head><title>{title} · Expresiones</title></svelte:head>

<div class="mx-auto max-w-storefront px-5 pt-3 pb-9">
	<h1 class="font-display text-headline-lg">{title}</h1>
	<p class="mt-2 text-body-md text-muted">{note}</p>
</div>
<StoreFooter />
