<script lang="ts" module>
	/** Fondos pastel del HTML aprobado para productos sin foto. */
	export const palettes: readonly (readonly [string, string])[] = [
		['#f9e1e3', '#f4ccd4'],
		['#f8e9d9', '#efd4b8'],
		['#eaf0dc', '#d4e1bd'],
		['#f1e8f6', '#e3d3ef'],
		['#faefd9', '#f6deaa'],
		['#e4edf5', '#cbdfee'],
		['#f9e8e1', '#f3cdbb']
	];
	/** Emoji por módulo, como el borrador nuevo del HTML (`['🌷','💌','👑'][cat]`); las categorías nuevas usan 🎁. */
	export const moduleEmoji: Record<string, string> = { materials: '🌷', korean_paper: '💌', crowns: '👑' };
	/** Emojis del selector del HTML aprobado (el tono es su posición módulo 7). */
	export const emojiOptions = ['🧶', '🎀', '🌿', '📿', '🪡', '💡', '🌸', '🎁', '💌', '📜', '👑', '💎', '👸', '🌷', '🌻', '💐', '🌹', '✨', '🦋', '✂️'];

	/** Emoji y tono de un producto: los elegidos (`attributes`) o los del módulo e identificador. */
	export function productLook(product: { id: string; category: string; attributes: Record<string, string> }): { emoji: string; tone: number } {
		const tone = product.attributes.tone;
		return {
			emoji: product.attributes.emoji || (moduleEmoji[product.category] ?? '🎁'),
			tone: tone !== undefined && tone !== '' && Number.isInteger(Number(tone)) ? Number(tone) % palettes.length : toneFor(product.id)
		};
	}

	/** Tono estable a partir del identificador (el HTML guarda `tone` por producto). */
	export function toneFor(key: string): number {
		let hash = 0;
		for (const char of key) hash = (hash * 31 + char.charCodeAt(0)) >>> 0;
		return hash % palettes.length;
	}
</script>

<script lang="ts">
	interface Props {
		src: string | null;
		label: string;
		emoji?: string;
		tone?: number;
		/** `true`: el nombre ya se lee al lado (miniaturas), la imagen es decorativa. */
		decorative?: boolean;
	}
	let { src, label, emoji = '🌷', tone = 0, decorative = false }: Props = $props();
	const colors = $derived(palettes[tone] ?? palettes[0]);
	let failed = $state(false);
	$effect(() => {
		void src;
		failed = false;
	});
</script>

<div
	class="photo"
	style:--a={colors[0]}
	style:--b={colors[1]}
	role={decorative ? undefined : 'img'}
	aria-label={decorative ? undefined : label || 'Producto'}
	aria-hidden={decorative ? 'true' : undefined}
>
	{#if src && !failed}
		<img alt="" draggable="false" {src} loading="lazy" decoding="async" onerror={() => (failed = true)} />
	{:else}
		<span class="emoji" aria-hidden="true">{emoji}</span><i class="spark"></i><i class="spark s2"></i><i class="spark s3"></i>
	{/if}
</div>
