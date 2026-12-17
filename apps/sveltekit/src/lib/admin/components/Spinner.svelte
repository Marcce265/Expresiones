<script lang="ts">
	interface Props {
		size?: number;
		light?: boolean;
	}
	let { size = 18, light = false }: Props = $props();
</script>

<span
	class={['inline-block animate-spin rounded-full border-2 border-t-transparent', light ? 'border-white' : 'border-rose']}
	style:width="{size}px"
	style:height="{size}px"
	role="progressbar"
	aria-label="Cargando"
></span>
