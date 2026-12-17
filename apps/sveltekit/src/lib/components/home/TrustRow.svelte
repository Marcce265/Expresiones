<script lang="ts">
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths.ts';

	const items: { icon: IconName; title: string; description: string }[] = [
		{
			icon: 'check_rounded',
			title: 'Cotiza sin registro',
			description: 'Selecciona tus materiales y coordina directo sin contraseñas.'
		},
		{
			icon: 'percent_rounded',
			title: 'Precios por volumen',
			description: 'Escalas automáticas por mayor en limpiapipas, cintas y accesorios.'
		},
		{
			icon: 'local_shipping_outlined',
			title: 'Recojo y envíos Shalom',
			description: 'Recojo en nuestro local de Huancayo o envío seguro a todo el Perú.'
		}
	];
</script>

<div class="trust-wrap" data-testid="trust-row">
<ul class="trust grid gap-[10px]">
	{#each items as item (item.title)}
		<li class="flex items-center gap-[13px] rounded-[14px] border border-border bg-surface px-[15px] py-[13px]">
			<span class="flex h-[38px] w-[38px] shrink-0 items-center justify-center rounded-full bg-pink-soft text-rose-deep">
				<Icon name={item.icon} size={18} />
			</span>
			<div class="min-w-0">
				<p class="truncate text-[12.5px] leading-[1.24] font-bold">{item.title}</p>
				<p class="mt-[3px] line-clamp-2 text-[11px] leading-[1.35] text-muted">{item.description}</p>
			</div>
		</li>
	{/each}
</ul>
</div>

<style>
	.trust-wrap {
		container-type: inline-size;
	}
	.trust {
		grid-template-columns: 1fr;
	}
	/* Ancho útil >= 900 px: tres tarjetas en una fila de 88 px. */
	@container (min-width: 900px) {
		.trust {
			grid-template-columns: repeat(3, 1fr);
			column-gap: 14px;
			height: 88px;
		}
	}
</style>
