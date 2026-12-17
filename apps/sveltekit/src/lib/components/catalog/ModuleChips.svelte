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

<div class="flex gap-2 overflow-x-auto pb-[2px] [scrollbar-width:none]" role="group" aria-label="Secciones del catálogo">
	{#each chips as chip (chip.key)}
		{@const isSelected = selected === chip.key}
		<button
			type="button"
			aria-pressed={isSelected}
			class={[
				'flex shrink-0 items-center rounded-[20px] border px-[14px] py-[8.5px]',
				isSelected
					? 'border-rose bg-rose text-white shadow-[0_1px_3px_rgba(0,0,0,0.2)]'
					: 'border-border bg-surface text-ink'
			]}
			onclick={() => onSelect(chip.key)}
		>
			<Icon name={chip.icon} size={16} />
			<span class={['ml-[6px] text-[13px]', isSelected ? 'font-bold' : 'font-semibold']}>{chip.label}</span>
		</button>
	{/each}
</div>
