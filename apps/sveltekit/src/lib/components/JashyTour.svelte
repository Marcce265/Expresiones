<script lang="ts">
	import { tick } from 'svelte';
	import Icon from './Icon.svelte';
	import { cardPlacement, spotlightRect, type Rect } from '#lib/ui/guide.ts';
	import { tour } from '#lib/ui/tour.svelte.ts';

	let screen = $state({ width: 0, height: 0 });
	let rect = $state<Rect | null>(null);
	let card = $state<HTMLDivElement | null>(null);

	const step = $derived(tour.open ? (tour.steps[tour.index] ?? null) : null);

	/** Primer elemento visible con la marca `data-guide` (los ocultos por CSS miden cero). */
	function measure(): void {
		const width = window.innerWidth;
		const height = window.innerHeight;
		screen = { width, height };
		const key = step?.target;
		if (!key) {
			rect = null;
			return;
		}
		let found: Rect | null = null;
		for (const element of document.querySelectorAll<HTMLElement>(`[data-guide="${key}"]`)) {
			const box = element.getBoundingClientRect();
			if (box.width > 0 && box.height > 0) {
				found = { left: box.left, top: box.top, width: box.width, height: box.height };
				break;
			}
		}
		rect = spotlightRect(found, { width, height });
	}

	$effect(() => {
		void step;
		if (!tour.open) return;
		measure();
		void tick().then(() => card?.focus());
	});

	const placement = $derived(cardPlacement(rect, screen));
	const portrait = $derived(placement.mobile ? 96 : 136);
</script>

<svelte:window onresize={() => tour.open && measure()} onkeydown={(event) => event.key === 'Escape' && tour.open && tour.close('dismissed')} />

{#if tour.open && step}
	<div class="fixed inset-0 z-[80]" data-testid="jashy-tour" role="presentation">
		{#if rect}
			<!-- Sombra del 72 % con un hueco redondeado sobre el elemento resaltado. -->
			<div
				class="pointer-events-none absolute rounded-[18px] border-[2.5px] border-white/90 shadow-[0_0_0_9999px_rgba(0,0,0,0.72)]"
				style:left={`${rect.left}px`}
				style:top={`${rect.top}px`}
				style:width={`${rect.width}px`}
				style:height={`${rect.height}px`}
				data-testid="jashy-tour-spotlight"
			></div>
			<div class="absolute inset-0"></div>
		{:else}
			<div class="absolute inset-0 bg-black/72" data-testid="jashy-tour-spotlight"></div>
		{/if}
		<div
			bind:this={card}
			class="absolute flex items-end outline-none"
			style:left={placement.mobile || !placement.onRight ? `${placement.horizontalInset}px` : undefined}
			style:right={placement.mobile || placement.onRight ? `${placement.horizontalInset}px` : undefined}
			style:top={placement.atTop ? `${placement.verticalInset}px` : undefined}
			style:bottom={placement.atTop ? undefined : `${placement.verticalInset}px`}
			style:max-width={placement.mobile ? 'none' : '520px'}
			style:max-height={`${screen.height * (placement.mobile ? 0.56 : 0.62)}px`}
			role="dialog"
			aria-modal="true"
			aria-label={`Jashy. Paso ${tour.index + 1} de ${tour.steps.length}. ${step.title}. ${step.message}`}
			tabindex="-1"
			data-testid="jashy-guide"
		>
			<div
				class={[
					'min-w-0 flex-1 self-stretch overflow-y-auto border border-border bg-surface shadow-[0_10px_28px_rgba(0,0,0,0.32)]',
					placement.mobile ? 'rounded-[18px] pt-[10px] pr-[10px] pb-3 pl-[14px]' : 'rounded-[24px] pt-4 pr-[14px] pb-[18px] pl-5'
				]}
			>
				<div class="flex items-center">
					<p class="flex-1 text-label-md tracking-[0.45px] text-pink-strong uppercase" data-testid="jashy-tour-counter">
						Jashy · Guía {tour.index + 1}/{tour.steps.length}
					</p>
					<button
						type="button"
						class="flex h-10 w-10 items-center justify-center"
						aria-label="Cerrar guía de Jashy"
						title="Cerrar guía de Jashy"
						onclick={() => tour.close('dismissed')}
					>
						<Icon name="close_rounded" size={19} />
					</button>
				</div>
				<h2 class={placement.mobile ? 'text-title-md' : 'text-title-lg'}>{step.title}</h2>
				<p class="mt-[5px] text-body-md">{step.message}</p>
				<div class="mt-3 flex flex-wrap items-center gap-[6px]">
					<button
						type="button"
						class="min-h-12 rounded-full px-[15px] text-[13.5px] font-semibold text-rose"
						onclick={() => tour.close('doNotDisturb')}>No molestar</button
					>
					{#if tour.index > 0}
						<button
							type="button"
							class="min-h-12 rounded-full border border-border px-6 text-[13.5px] font-semibold"
							onclick={() => tour.previous()}>Atrás</button
						>
					{/if}
					<button type="button" class="btn-filled min-h-12 px-6 py-2 text-[13.5px]" onclick={() => tour.next()}>
						{tour.index === tour.steps.length - 1 ? 'Listo' : 'Siguiente'}
					</button>
				</div>
			</div>
			<img
				src={step.image}
				alt="Jashy, asistente de Expresiones"
				class="shrink-0 object-contain object-bottom"
				style:width={`${portrait}px`}
				style:height={`${portrait}px`}
			/>
		</div>
	</div>
{/if}
