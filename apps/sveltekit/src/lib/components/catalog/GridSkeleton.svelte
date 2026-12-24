<script lang="ts">
	let { count = 8 }: { count?: number } = $props();
</script>

<!-- Mismo tamaño que las tarjetas: al llegar el catálogo nada salta. -->
<div class="rejilla" aria-hidden="true" data-testid="catalog-skeleton">
	{#each { length: count } as _, index (index)}
		<div><div class="espera foto"></div><div class="espera l"></div><div class="espera l corta"></div></div>
	{/each}
</div>

<style>
	.rejilla {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		gap: 30px 16px;
	}
	.foto {
		aspect-ratio: 1;
		border-radius: var(--r);
	}
	.l {
		width: 78%;
		height: 15px;
		margin: 18px 0 11px;
	}
	.corta {
		width: 46%;
		margin: 0 0 5px;
	}
	@media (min-width: 761px) and (max-width: 1080px) {
		.rejilla {
			grid-template-columns: repeat(3, minmax(0, 1fr));
		}
	}
	@media (max-width: 760px) {
		.rejilla {
			grid-template-columns: repeat(2, minmax(0, 1fr));
			gap: 22px 10px;
		}
	}
</style>
