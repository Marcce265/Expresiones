<script lang="ts">
	interface Props {
		checked: boolean;
		label: string;
		description: string;
		onchange: (value: boolean) => void;
	}
	let { checked, label, description, onchange }: Props = $props();
</script>

<div class="flex items-center gap-4 py-2 transition-colors hover:bg-[#fbf6f6] focus-within:bg-[#fbf6f6]">
	<div class="min-w-0 flex-1">
		<p class="text-[14px] leading-[1.4] font-semibold">{label}</p>
		<p class="text-[12px] leading-[1.4] text-muted">{description}</p>
	</div>
	<button
		type="button"
		role="switch"
		aria-checked={checked}
		aria-label={label}
		class={['relative h-8 w-[52px] shrink-0 rounded-full border-2 transition-colors duration-150', checked ? 'border-rose bg-rose' : 'border-border bg-border']}
		onclick={() => onchange(!checked)}
	>
		<span
			class={['absolute top-1/2 -translate-y-1/2 rounded-full transition-all duration-150', checked ? 'left-[22px] h-6 w-6 bg-white' : 'left-1.5 h-4 w-4 bg-muted']}
		></span>
	</button>
</div>
