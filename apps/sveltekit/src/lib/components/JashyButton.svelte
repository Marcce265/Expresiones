<script lang="ts">
	import Icon from './Icon.svelte';

	interface Props {
		/** Consejos de la sección actual. */
		tips: readonly string[];
		/** Sobre la barra inferior (768 a 1023 px); las pantallas apiladas no la tienen. */
		raised?: boolean;
	}
	let { tips, raised = true }: Props = $props();

	let expanded = $state(false);
	let tipIndex = $state(0);
	const message = $derived(tips[tipIndex % Math.max(tips.length, 1)] ?? '');

	function toggle(): void {
		if (!expanded) tipIndex = (tipIndex + 1) % Math.max(tips.length, 1);
		expanded = !expanded;
	}
	function nextTip(): void {
		tipIndex = (tipIndex + 1) % Math.max(tips.length, 1);
	}
</script>

<div
	class={['fixed right-4 bottom-4 z-40 flex flex-col items-end', raised ? 'md:bottom-[84px] lg:bottom-4' : '']}
	data-testid="jashy"
>
	{#if expanded}
		<div
			class="mb-[14px] w-[180px] rounded-[20px] border border-border bg-surface pt-[14px] pr-[10px] pb-4 pl-[14px] shadow-[0_8px_20px_rgba(0,0,0,0.157)] md:w-[210px]"
			role="status"
		>
			<div class="flex items-center">
				<p class="flex-1 text-label-lg text-pink-strong">Consejo de Jashy 💕</p>
				<button type="button" class="text-muted" aria-label="Ocultar" onclick={toggle}>
					<Icon name="close_rounded" size={18} />
				</button>
			</div>
			<p class="mt-[6px] text-body-sm leading-[1.45]">{message}</p>
			{#if tips.length > 1}
				<button
					type="button"
					class="mt-2 flex items-center gap-1 rounded-md px-[2px] py-[3px] text-[11px] font-bold text-pink-strong"
					onclick={nextTip}
				>
					<Icon name="auto_awesome_rounded" size={12} />
					Otro tip ✨
				</button>
			{/if}
		</div>
	{/if}
	<button
		type="button"
		class={[
			'flex items-end justify-center rounded-3xl transition-[width,height] duration-[180ms] ease-out',
			expanded ? 'h-[102px] w-[102px] md:h-[128px] md:w-[128px]' : 'h-[76px] w-[76px] md:h-[92px] md:w-[92px]'
		]}
		data-guide="jashy"
		aria-label={expanded ? 'Cerrar ayuda de Jashy' : 'Abrir ayuda de Jashy'}
		title={expanded ? 'Cerrar ayuda de Jashy' : 'Abrir ayuda de Jashy'}
		onclick={toggle}
	>
		<img
			src="/images/jashy_chibi_assistant_256.webp"
			alt=""
			width="256"
			height="256"
			decoding="async"
			class="h-full w-full object-contain object-bottom"
		/>
	</button>
</div>
