<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';

	interface Props {
		value: string;
		placeholder: string;
		onInput: (value: string) => void;
		onSubmit: (value: string) => void;
		onClear: () => void;
	}
	let { value = $bindable(), placeholder, onInput, onSubmit, onClear }: Props = $props();
</script>

<div
	class="flex min-h-[54px] items-center rounded-full surface-sunken focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-rose"
>
	<span class="flex w-12 shrink-0 justify-center text-muted" aria-hidden="true"><Icon name="search_rounded" size={24} /></span>
	<input
		type="search"
		class="min-w-0 flex-1 bg-transparent py-4 text-body-lg outline-none placeholder:text-muted [&::-webkit-search-cancel-button]:hidden"
		{placeholder}
		aria-label="Buscar en el catálogo"
		autocomplete="off"
		bind:value
		oninput={() => onInput(value)}
		onkeydown={(event) => {
			if (event.key === 'Enter') onSubmit(value);
		}}
	/>
	{#if value !== ''}
		<button
			type="button"
			class="mr-1 flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-ink"
			aria-label="Limpiar búsqueda"
			title="Limpiar búsqueda"
			onclick={onClear}
		>
			<Icon name="close_rounded" size={24} />
		</button>
	{/if}
</div>
