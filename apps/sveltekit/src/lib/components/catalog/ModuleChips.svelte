<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import { categoryIcons, defaultCategories } from '#lib/catalog/categories.ts';
	import type { CatalogCategory } from '#lib/catalog/types.ts';

	interface Props {
		selected: string;
		onSelect: (category: string) => void;
		/** Categorías públicas con productos, en el orden de la dueña. */
		categories?: readonly CatalogCategory[];
	}
	let { selected, onSelect, categories = defaultCategories }: Props = $props();

	const chips = $derived(
		categories.map((category) => ({ key: category.slug, label: category.name, icon: categoryIcons(category.slug).filled }))
	);
</script>

<div class="-mx-5 -my-[10px] flex gap-2 overflow-x-auto px-5 py-[10px] [scrollbar-width:none]" role="group" aria-label="Secciones del catálogo">
	{#each chips as chip (chip.key)}
		{@const isSelected = selected === chip.key}
		<button
			type="button"
			aria-pressed={isSelected}
			class={[
				'flex shrink-0 items-center rounded-full px-[16px] py-[8.5px] transition-shadow',
				isSelected
					? 'bg-rose text-crema shadow-[var(--flotante)]'
					: 'surface-relief text-ink'
			]}
			onclick={() => onSelect(chip.key)}
		>
			<Icon name={chip.icon} size={16} />
			<span class={['ml-[6px] text-[13px]', isSelected ? 'font-bold' : 'font-semibold']}>{chip.label}</span>
		</button>
	{/each}
</div>
