<script lang="ts">
	import { onMount } from 'svelte';
	import LeafletMap from './LeafletMap.svelte';
	import NiceSelect from './NiceSelect.svelte';
	import { loadStreets } from '#lib/checkout/calles.ts';
	import { loadShalomDirectory } from '#lib/checkout/directory.ts';
	import {
		agencyLimit,
		destinationAgencies,
		displayName,
		estimateTransit,
		formatTitleCase,
		isTight,
		limitLabel,
		localityLabel,
		shortTransit,
		sortedOptions,
		type ShalomAgency
	} from '#lib/checkout/shalom.ts';

	/** `ShalomDestinationPicker`: departamento, provincia y distrito, lista de agencias y mapa. */
	interface Props {
		selectedId: string;
		showError: boolean;
		onSelect: (agency: ShalomAgency | null) => void;
	}
	let { selectedId, showError, onSelect }: Props = $props();

	let all = $state.raw<readonly ShalomAgency[]>([]);
	let status = $state<'loading' | 'ready' | 'error'>('loading');
	let area = $state<[string | null, string | null, string | null] | null>(null);
	let showMobileMap = $state(false);
	let width = $state(0);
	let list = $state<HTMLUListElement | null>(null);

	const destinations = $derived(destinationAgencies(all));
	const mapAgencies = $derived(all.filter((agency) => agency.isPublic && agency.canReceive && agency.latitude !== null && agency.longitude !== null));
	const selected = $derived(selectedId === '' ? null : (destinations.find((agency) => agency.id === selectedId) ?? null));
	const department = $derived(area ? area[0] : (selected?.department ?? null));
	const province = $derived(area ? area[1] : (selected?.province ?? null));
	const district = $derived(area ? area[2] : (selected?.district ?? null));
	const inDepartment = $derived(destinations.filter((agency) => agency.department === department));
	const inProvince = $derived(inDepartment.filter((agency) => agency.province === province));
	/** Primero las que reciben paquetes más grandes: es lo que más problemas evita. */
	const matches = $derived(
		inProvince.filter((agency) => agency.district === district).sort((a, b) => (agencyLimit(b.receives)?.kg ?? 0) - (agencyLimit(a.receives)?.kg ?? 0))
	);
	const departmentOptions = $derived(sortedOptions(destinations.map((agency) => agency.department)));
	const provinceOptions = $derived(sortedOptions(inDepartment.map((agency) => agency.province)));
	const districtOptions = $derived(sortedOptions(inProvince.map((agency) => agency.district)));
	const wide = $derived(width >= 760);

	async function load(): Promise<void> {
		status = 'loading';
		try {
			all = await loadShalomDirectory();
			status = 'ready';
			const catalog = destinationAgencies(all);
			if (selectedId !== '' && !catalog.some((agency) => agency.id === selectedId)) onSelect(null);
		} catch {
			status = 'error';
		}
	}
	onMount(() => {
		void load();
	});

	// Las calles de la agencia se traen al elegirla: cuando se abre el mapa ya están.
	$effect(() => {
		if (selectedId !== '') void loadStreets(selectedId).catch(() => undefined);
	});

	function changeArea(next: [string | null, string | null, string | null]): void {
		if (list) list.scrollTop = 0;
		area = next;
		if (selectedId !== '') onSelect(null);
	}
</script>

<div class="envio" bind:clientWidth={width} data-testid="shalom-picker">
	{#if status === 'error'}
		<p>No pudimos cargar las agencias Shalom.</p>
		<button type="button" class="enl" onclick={() => void load()}>Reintentar</button>
	{:else if status === 'loading'}
		<div class="espera carga">Cargando agencias Shalom...</div>
	{:else}
		<p class="etiqueta">¿A dónde enviamos tu pedido?</p>
		<div class="zona">
			<NiceSelect label="Departamento" value={department} options={departmentOptions} format={formatTitleCase} onchange={(value) => changeArea([value, null, null])} />
			<NiceSelect label="Provincia" value={province} options={provinceOptions} format={formatTitleCase} onchange={(value) => changeArea([department, value, null])} />
			<NiceSelect label="Distrito" value={district} options={districtOptions} format={formatTitleCase} onchange={(value) => changeArea([department, province, value])} />
		</div>

		<div class={['lado', wide && 'ancho']}>
			<div data-invalid={showError ? '' : undefined}>
				{#if matches.length === 0}
					<p class="apunte">{district === null ? 'Elige departamento, provincia y distrito para ver las agencias.' : 'No encontramos agencias de destino en este distrito.'}</p>
				{:else}
					<p class="etiqueta">{matches.length === 1 ? 'Agencia' : `${matches.length} agencias`} en {formatTitleCase(district ?? '')}</p>
					<ul bind:this={list} role="radiogroup" aria-label="Agencias Shalom" data-testid="agency-results">
						{#each matches as agency (agency.id)}
							{@const isSelected = agency.id === selectedId}
							<li>
								<label class={['elegible', isSelected && 'si']}>
									<input type="radio" name="shalom-agency" class="solo" value={agency.id} checked={isSelected} onchange={() => onSelect(agency)} />
									<span class="arriba">
										<b>{formatTitleCase(displayName(agency))}</b>
										<small class="num">{shortTransit(estimateTransit({ department: agency.department, locality: localityLabel(agency), latitude: agency.latitude, longitude: agency.longitude }))}</small>
									</span>
									<small>{formatTitleCase(agency.address !== '' ? agency.address : localityLabel(agency))}</small>
									<small class={['tope', isTight(agency.receives) && 'chico']} data-testid="agency-limit"><b>{limitLabel(agency.receives)}</b>{#if isTight(agency.receives)}. Si pesa más, elige otra agencia cercana{/if}</small>
								</label>
							</li>
						{/each}
					</ul>
				{/if}
				{#if showError}
					<p class="mal" role="alert">{matches.length > 0 ? 'Toca una agencia Shalom de la lista para continuar.' : 'Elige la agencia Shalom donde recogerás tu pedido.'}</p>
				{/if}
			</div>
			{#snippet mapBox()}
				<LeafletMap
					mode="shalom"
					height={360}
					selected={selected && selected.latitude !== null
						? {
								id: selected.id,
								name: formatTitleCase(displayName(selected)),
								locality: formatTitleCase(localityLabel(selected)),
								latitude: selected.latitude,
								longitude: selected.longitude
							}
						: null}
					agencies={mapAgencies}
				/>
			{/snippet}
			{#if wide}
				{@render mapBox()}
			{:else}
				<div>
					<button type="button" class="enl" aria-expanded={showMobileMap} onclick={() => (showMobileMap = !showMobileMap)}>{showMobileMap ? 'Ocultar mapa' : 'Ver mapa'}</button>
					{#if showMobileMap}<div class="mapa">{@render mapBox()}</div>{/if}
				</div>
			{/if}
		</div>
	{/if}
</div>

<style>
	.envio {
		padding-top: 24px;
		animation: store-sube 0.28s var(--sale) both;
	}
	.carga {
		display: grid;
		place-items: center;
		height: 110px;
	}
	.etiqueta {
		margin-bottom: 8px;
		font-weight: 700;
	}
	.zona {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 14px;
	}
	.lado {
		display: grid;
		/* Sin mínimo: ningún texto largo puede ensanchar la tarjeta. */
		grid-template-columns: minmax(0, 1fr);
		gap: 14px 24px;
		margin-top: 22px;
	}
	.ancho {
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
	}
	ul {
		display: grid;
		gap: 8px;
		max-height: 330px;
		overflow-y: auto;
		scrollbar-width: thin;
		scrollbar-color: var(--oro) transparent;
	}
	label {
		position: relative;
		display: block;
		padding: 12px 16px;
		cursor: pointer;
	}
	label:has(:focus-visible) {
		outline: 2px solid var(--vino);
		outline-offset: -2px;
	}
	.arriba {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 12px;
	}
	.arriba small {
		flex-shrink: 0;
	}
	b {
		font-weight: 800;
	}
	small {
		display: block;
		font-size: 15px;
		line-height: 1.4;
		color: var(--suave);
	}
	.tope {
		margin-top: 4px;
		color: #2c6e4b;
	}
	.tope.chico {
		color: #8a4b00;
	}
	.mapa {
		margin-top: 8px;
	}
	@media (max-width: 640px) {
		.zona {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.zona > :global(:first-child) {
			grid-column: 1 / -1;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.envio {
			animation-name: store-aparece;
		}
	}
</style>
