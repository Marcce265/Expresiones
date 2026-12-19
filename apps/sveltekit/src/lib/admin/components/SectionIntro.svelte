<script lang="ts">
	interface Props {
		eyebrow?: string;
		title: string;
		description?: string;
		/** Obsoleto: todas las secciones usan el mismo título (se conserva para no romper llamadas). */
		compact?: boolean;
	}
	let { eyebrow, title, description = '' }: Props = $props();
</script>

<div>
	{#if eyebrow}<p class="text-label-md font-medium tracking-[1.15px] text-muted uppercase">
			{eyebrow}
		</p>{/if}
	<!-- El panel enfoca este título al cambiar de sección (lector de pantalla y teclado). -->
	<h1 class="admin-section-title mt-[7px] font-display text-headline-md outline-none" tabindex="-1">
		{title}
	</h1>
	{#if description.trim() !== ''}
		<p class="mt-[7px] max-w-[68ch] text-body-md leading-[1.45] text-muted">{description}</p>
	{/if}
</div>
