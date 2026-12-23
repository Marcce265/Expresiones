<script lang="ts">
	import { tick } from 'svelte';
	import { validateCategoryName, type CategoryTab } from '../../categories.ts';
	import FichaIcon from './FichaIcon.svelte';

	export interface CatalogTab extends CategoryTab {
		count: number;
		image: string | null;
		style: string;
	}
	interface Props {
		tabs: readonly CatalogTab[];
		current: string;
		onselect: (slug: string) => void;
		/** Crea el catálogo; devuelve el mensaje de error o `null`. */
		oncreate: (name: string) => Promise<string | null>;
	}
	let { tabs, current, onselect, oncreate }: Props = $props();

	let naming = $state(false);
	let name = $state('');
	let problem = $state<string | null>(null);
	let busy = $state(false);
	let input: HTMLInputElement | undefined = $state();
	let opener: HTMLButtonElement | undefined = $state();

	async function open() {
		naming = true;
		name = '';
		problem = null;
		await tick();
		input?.focus();
	}
	async function cancel() {
		naming = false;
		problem = null;
		await tick();
		opener?.focus();
	}
	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		problem = validateCategoryName(name, tabs.map((tab) => tab.name));
		if (problem) return;
		busy = true;
		problem = await oncreate(name);
		busy = false;
		if (problem === null) naming = false;
	}
</script>

<div class="cats">
	<div class="lista" role="group" aria-label="Catálogos" data-testid="admin-category-tabs">
		{#each tabs as tab (tab.slug)}
			<button type="button" class="cat" aria-pressed={current === tab.slug} data-category={tab.slug} onclick={() => onselect(tab.slug)}>
				<span class="m">{#if tab.image}<img src={tab.image} alt="" style={tab.style} onerror={(event) => ((event.currentTarget as HTMLElement).style.visibility = 'hidden')} />{:else}<FichaIcon name="caja" />{/if}</span>
				<span>{tab.name}<small>{tab.count} {tab.count === 1 ? 'producto' : 'productos'}{tab.active ? '' : ' · oculto'}</small></span>
			</button>
		{/each}
	</div>
	{#if naming}
		<form class="cat nuevo" onsubmit={submit}>
			<input bind:this={input} bind:value={name} maxlength="60" placeholder="Nombre…" aria-label="Nombre del catálogo nuevo" aria-invalid={problem ? 'true' : undefined} data-testid="new-catalog-name" onkeydown={(event) => event.key === 'Escape' && void cancel()} />
			<button type="submit" aria-label="Crear catálogo" disabled={busy}><FichaIcon name="mas" /></button>
			<button type="button" aria-label="Cancelar" onclick={() => void cancel()}><FichaIcon name="x" /></button>
		</form>
	{:else}
		<button type="button" class="cat nuevo" bind:this={opener} data-testid="new-catalog" onclick={() => void open()}><FichaIcon name="mas" />Catálogo nuevo</button>
	{/if}
</div>
{#if problem}<p class="problema" role="alert">{problem}</p>{/if}

<style>
	.cats {
		display: flex;
		gap: 10px;
		overflow-x: auto;
		padding: 4px 4px 12px;
		margin: 14px -4px 2px;
		scrollbar-width: none;
	}
	.lista {
		display: contents;
	}
	.cat {
		flex: none;
		display: flex;
		align-items: center;
		justify-content: flex-start;
		gap: 10px;
		min-height: 62px;
		padding: 7px 18px 7px 7px;
		border-radius: 18px;
		background: #fff;
		box-shadow: 0 1px 2px #80523718, 0 4px 14px #80523714;
		font-size: 1rem;
		font-weight: 800;
		text-align: left;
		line-height: 1.25;
	}
	small {
		display: block;
		font-weight: 600;
		font-size: 0.8125rem;
		color: var(--suave);
	}
	.m {
		position: relative;
		width: 48px;
		height: 48px;
		border-radius: 13px;
		overflow: hidden;
		background: var(--petalo);
		color: var(--rosa);
		display: grid;
		place-items: center;
	}
	.m img {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
		max-width: none;
		object-fit: cover;
	}
	.cat[aria-pressed='true'] {
		background: var(--rosa);
		color: #fff;
	}
	.cat[aria-pressed='true'] small {
		color: #ffe3e8;
	}
	.cat.nuevo {
		background: none;
		box-shadow: none;
		border: 2px dashed var(--rosa-pastel);
		color: var(--vino);
		padding: 7px 18px;
	}
	form.cat.nuevo {
		padding-right: 6px;
	}
	form input {
		width: 150px;
		font-size: 1rem;
		font-weight: 800;
		background: none;
		outline: 0;
	}
	form button {
		width: 44px;
		height: 44px;
		border-radius: 99px;
	}
	.problema {
		color: var(--error);
		font-weight: 700;
		font-size: 0.875rem;
		padding: 0 4px 10px;
	}
</style>
