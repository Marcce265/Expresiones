<script lang="ts">
	import { iconPaths, type IconName } from '#lib/icons/paths.ts';

	interface Props {
		name: IconName;
		size?: number;
		class?: string;
		label?: string;
	}

	let { name, size = 24, class: className = '', label }: Props = $props();
</script>

<svg
	class={['shrink-0', className]}
	width={size}
	height={size}
	viewBox="0 0 24 24"
	fill="currentColor"
	aria-hidden={label ? undefined : 'true'}
	aria-label={label}
	role={label ? 'img' : undefined}
	focusable="false"
>
	<path d={iconPaths[name]} />
</svg>
