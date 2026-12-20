<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths.ts';

	interface Props {
		selected: string;
		onSelect: (category: string) => void;
	}
	let { selected, onSelect }: Props = $props();

	const chips: { key: string; label: string; icon: IconName }[] = [
		{ key: 'materials', label: 'Materiales', icon: 'auto_awesome_rounded' },
		{ key: 'korean_paper', label: 'Papel Coreano', icon: 'layers_rounded' }
	];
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
