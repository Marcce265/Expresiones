<script lang="ts">
	import {
		CATEGORY_NAME_MAX,
		canHide,
		hasProductsMessage,
		hideWarning,
		lastVisibleMessage,
		sortedCategories,
		validateCategoryName
	} from '../categories.ts';
	import type { RawCategory } from '../types.ts';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import EeIcon from './ee/EeIcon.svelte';
	import ModuleHeader from './ee/ModuleHeader.svelte';
	import { sheet } from './ee/sheet.ts';

	interface Props {
		categories: readonly RawCategory[] | null;
		/** Productos de cada categoría (por su identificador interno). */
		counts: ReadonlyMap<string, number>;
		activeCounts: ReadonlyMap<string, number>;
		error: string | null;
		onretry: () => void;
		/** Cada acción devuelve el mensaje de error, o `null` si quedó guardada. */
		oncreate: (name: string) => Promise<string | null>;
		onrename: (id: string, name: string) => Promise<string | null>;
		onactive: (id: string, active: boolean) => Promise<string | null>;
		onmove: (id: string, delta: -1 | 1) => Promise<string | null>;
		ondelete: (id: string) => Promise<string | null>;
	}
	let { categories, counts, activeCounts, error, onretry, oncreate, onrename, onactive, onmove, ondelete }: Props = $props();

	const list = $derived(sortedCategories(categories ?? []));
	/** Nombre en edición: `{ id: null }` es una categoría nueva. */
	let editing = $state<{ id: string | null; name: string } | null>(null);
	let problem = $state<string | null>(null);
	let busy = $state(false);
	let asking = $state<null | { kind: 'hide' | 'delete'; item: RawCategory; products: number }>(null);
	/** Aviso junto a la fila cuyo botón no se puede usar. */
	let hint = $state<{ id: string; text: string } | null>(null);

	const productsOf = (item: RawCategory) => counts.get(item.slug) ?? 0;
	const productsText = (count: number) => `${count} ${count === 1 ? 'producto' : 'productos'}`;

	function startNew() {
		editing = { id: null, name: '' };
		problem = null;
	}
	function startRename(item: RawCategory) {
		editing = { id: item.id, name: item.name };
		problem = null;
		hint = null;
	}
	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (!editing || busy) return;
		const others = list.filter((item) => item.id !== editing?.id).map((item) => item.name);
		problem = validateCategoryName(editing.name, others);
		if (problem) return;
		busy = true;
		const failed = editing.id === null ? await oncreate(editing.name) : await onrename(editing.id, editing.name);
		busy = false;
		if (failed) problem = failed;
		else editing = null;
	}

	async function run(action: () => Promise<string | null>, id: string) {
		if (busy) return;
		busy = true;
		hint = null;
		const failed = await action();
		busy = false;
		if (failed) hint = { id, text: failed };
	}

	function toggle(item: RawCategory) {
		hint = null;
		if (item.active) {
			if (!canHide(list, item.id, activeCounts)) {
				hint = { id: item.id, text: lastVisibleMessage };
				return;
			}
			const products = productsOf(item);
			if (products > 0) {
				asking = { kind: 'hide', item, products };
				return;
			}
		}
		void run(() => onactive(item.id, !item.active), item.id);
	}
	function remove(item: RawCategory) {
		hint = null;
		const products = productsOf(item);
		if (products > 0) {
			hint = { id: item.id, text: hasProductsMessage };
			return;
		}
		if (item.active && !canHide(list, item.id, activeCounts)) {
			hint = { id: item.id, text: lastVisibleMessage };
			return;
		}
		asking = { kind: 'delete', item, products };
	}
	function confirmed() {
		const current = asking;
		asking = null;
		if (!current) return;
		if (!canHide(list, current.item.id, activeCounts)) {
			hint = { id: current.item.id, text: lastVisibleMessage };
			return;
		}
		if (current.kind === 'hide') void run(() => onactive(current.item.id, false), current.item.id);
		else void run(() => ondelete(current.item.id), current.item.id);
	}
</script>

<div class="ee-page" data-testid="admin-categories">
	{#snippet addButton()}
		<button type="button" class="lift" data-testid="category-new" disabled={categories === null} onclick={startNew}><EeIcon name="plus" />Nueva categoría</button>
	{/snippet}
	<ModuleHeader kicker={categories === null ? '' : `${list.length} ${list.length === 1 ? 'categoría' : 'categorías'}`} title="Categorías" action={addButton} />
	{#if error && categories === null}
		<div class="stack">
			<div class="block" role="alert" data-testid="categories-error">
				<h2>No se pudieron cargar las categorías</h2>
				<p class="caption">{error}</p>
				<button type="button" class="lift full" onclick={onretry}>Reintentar</button>
			</div>
		</div>
	{:else if categories === null}
		<div class="stack"><div class="block"><p class="caption" role="status">Cargando las categorías…</p></div></div>
	{:else}
		<p class="caption claims-intro">
			Las categorías son las secciones donde van tus productos, por ejemplo «Cajas». Usa las flechas para cambiar el orden en que se ven.
		</p>
		<div class="stack cat-list" role="list" aria-label="Categorías">
			{#each list as item, index (item.id)}
				{@const products = productsOf(item)}
				<div class="block cat-row" role="listitem" data-testid="category-row" data-hidden={item.active ? undefined : 'true'}>
					<div class="cat-top">
						<b class="cat-name" data-testid="category-name">{item.name}</b>
						<span class="claim-status" data-status={item.active ? 'respondido' : 'pendiente'} data-testid="category-state">{item.active ? 'Visible' : 'Oculta'}</span>
					</div>
					<span class="caption cat-count" data-testid="category-count">{productsText(products)}</span>
					<div class="cat-actions">
						<button type="button" class="lift" aria-label="Subir {item.name}" data-act="up" disabled={index === 0 || busy} onclick={() => void run(() => onmove(item.id, -1), item.id)}><EeIcon name="up" />Subir</button>
						<button type="button" class="lift" aria-label="Bajar {item.name}" data-act="down" disabled={index === list.length - 1 || busy} onclick={() => void run(() => onmove(item.id, 1), item.id)}><EeIcon name="down" />Bajar</button>
						<button type="button" class="lift" aria-label="Renombrar {item.name}" data-act="rename" disabled={busy} onclick={() => startRename(item)}><EeIcon name="pencil" />Renombrar</button>
						<button type="button" class="lift" aria-label={item.active ? `Ocultar ${item.name} de la tienda` : `Mostrar ${item.name} en la tienda`} data-act="toggle" disabled={busy} onclick={() => toggle(item)}
							><EeIcon name={item.active ? 'eye' : 'open'} />{item.active ? 'Ocultar' : 'Mostrar'}</button
						>
						<button type="button" class="lift" aria-label="Eliminar {item.name}" data-act="delete" data-blocked={products > 0 ? 'true' : undefined} disabled={busy} onclick={() => remove(item)}><EeIcon name="trash" />Eliminar</button>
					</div>
					{#if hint?.id === item.id}
						<p class="error cat-hint" role="alert" data-testid="category-hint">{hint.text}</p>
					{/if}
				</div>
			{:else}
				<div class="block" data-testid="categories-empty">
					<h2>Aún no hay categorías</h2>
					<p class="caption">Crea la primera con «Nueva categoría».</p>
				</div>
			{/each}
		</div>
	{/if}
</div>

{#if editing}
	<dialog use:sheet={{ onclose: () => (editing = null) }} aria-labelledby="category-title" data-testid="category-dialog">
		<form onsubmit={submit} novalidate>
			<div class="row top">
				<div>
					<div class="kicker">Categorías</div>
					<h2 id="category-title">{editing.id === null ? 'Nueva categoría' : 'Renombrar categoría'}</h2>
				</div>
				<button type="button" class="close" aria-label="Cerrar" onclick={() => (editing = null)}><EeIcon name="x" /></button>
			</div>
			<label for="category-name-input"
				>Nombre de la categoría
				<input
					id="category-name-input"
					class="field"
					maxlength={CATEGORY_NAME_MAX}
					autocomplete="off"
					placeholder="Ej. Cajas"
					data-testid="category-name-input"
					aria-invalid={problem ? 'true' : undefined}
					bind:value={editing.name}
					oninput={() => (problem = null)}
				/></label
			>
			{#if problem}<span class="error" role="alert" data-testid="category-error">{problem}</span>{/if}
			<button type="submit" class="solid full" disabled={busy} data-testid="category-save">{busy ? 'Guardando…' : editing.id === null ? 'Crear categoría' : 'Guardar nombre'}</button>
		</form>
	</dialog>
{/if}

{#if asking}
	<ConfirmDialog
		title={asking.kind === 'hide' ? `¿Ocultar «${asking.item.name}»?` : `¿Eliminar «${asking.item.name}»?`}
		message={asking.kind === 'hide' ? (hideWarning(asking.products) ?? '') : 'Se borra para siempre. Como no tiene productos, no se pierde nada más.'}
		cancelLabel="No, dejarla"
		confirmLabel={asking.kind === 'hide' ? 'Sí, ocultar' : 'Sí, eliminar'}
		danger
		oncancel={() => (asking = null)}
		onconfirm={confirmed}
	/>
{/if}
