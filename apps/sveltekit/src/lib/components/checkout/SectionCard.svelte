<script lang="ts">
	import type { Snippet } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import type { IconName } from '#lib/icons/paths.ts';

	/** `_FormSectionCard`: icono numerado, título, descripción y contenido. */
	interface Props {
		number: string;
		icon: IconName;
		title: string;
		description: string;
		testid?: string;
		children: Snippet;
	}
	let { number, icon, title, description, testid, children }: Props = $props();
</script>

<section class="surface-relief min-w-0 rounded-[22px] p-[18px] min-[600px]:p-6" data-testid={testid}>
	<div class="flex items-start">
		<span class="flex h-11 w-11 shrink-0 items-center justify-center rounded-[14px] bg-pink-soft text-rose-deep">
			<span class="relative flex h-[22px] w-[22px]">
				<Icon name={icon} size={22} />
				<span class="absolute -right-[9px] -bottom-[9px] flex h-[19px] w-[19px] items-center justify-center rounded-full bg-rose text-[10px] font-bold text-[#fefaf4] shadow-(--flotante)">{number}</span>
			</span>
		</span>
		<div class="ml-[14px] min-w-0 flex-1">
			<h2 class="text-title-lg">{title}</h2>
			<p class="mt-1 text-body-sm text-muted">{description}</p>
		</div>
	</div>
	<div class="mt-[22px]">{@render children()}</div>
</section>
