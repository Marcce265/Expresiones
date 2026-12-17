<script lang="ts">
	import { onMount } from 'svelte';
	import Icon from '#lib/components/Icon.svelte';
	import LeafletMap from './LeafletMap.svelte';
	import { loadShalomDirectory } from '#lib/checkout/directory.ts';
	import {
		destinationAgencies,
		displayName,
		estimateTransit,
		formatTitleCase,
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
	const matches = $derived(inProvince.filter((agency) => agency.district === district));
	const departmentOptions = $derived(sortedOptions(destinations.map((agency) => agency.department)));
	const provinceOptions = $derived(sortedOptions(inDepartment.map((agency) => agency.province)));
	const districtOptions = $derived(sortedOptions(inProvince.map((agency) => agency.district)));
	const wide = $derived(width >= 760);
	const medium = $derived(width >= 560);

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

	function changeArea(next: [string | null, string | null, string | null]): void {
		if (list) list.scrollTop = 0;
		area = next;
		if (selectedId !== '') onSelect(null);
	}
</script>

{#snippet field(label: string, value: string | null, options: string[], change: (value: string | null) => void)}
	{@const enabled = options.length > 0}
	{@const current = value !== null && options.includes(value) ? value : ''}
	<label
		class={[
			'relative block h-[46px] rounded-input border border-border',
			enabled ? 'bg-surface' : 'bg-canvas'
		]}
	>
		<span class={['absolute -top-[9px] left-[10px] px-1 text-[12px] leading-4 text-muted', enabled ? 'bg-surface' : 'bg-canvas']}>{label}</span>
		<select
			class="h-full w-full appearance-none truncate rounded-input bg-transparent pr-9 pl-[14px] text-body-md disabled:cursor-default"
			class:text-muted={current === ''}
			disabled={!enabled}
			value={current}
			aria-label={label}
			onchange={(event) => change(event.currentTarget.value === '' ? null : event.currentTarget.value)}
		>
			<option value="" disabled hidden>Elegir</option>
			{#each options as option (option)}
				<option value={option}>{option}</option>
			{/each}
		</select>
		<Icon name="keyboard_arrow_down_rounded" size={24} class="pointer-events-none absolute top-1/2 right-[10px] -translate-y-1/2 text-muted" />
	</label>
{/snippet}

<div class="pt-[22px]" bind:clientWidth={width} data-testid="shalom-picker">
	{#if status === 'error'}
		<div class="flex items-center rounded-2xl border border-border bg-canvas p-4">
			<p class="flex-1 text-body-md">No pudimos cargar las agencias Shalom.</p>
			<button type="button" class="min-h-12 rounded-full px-4 text-[13.5px] font-semibold text-rose" onclick={() => void load()}>Reintentar</button>
		</div>
	{:else if status === 'loading'}
		<div class="flex h-[110px] items-center justify-center rounded-2xl bg-canvas text-body-md text-muted">Cargando agencias Shalom...</div>
	{:else}
		<div class="flex flex-col">
			<p class="text-title-sm font-bold">¿A dónde enviamos tu pedido?</p>
			<p class="mt-[2px] text-body-sm text-muted">Elige tu departamento, provincia y distrito.</p>
			<div class={['mt-3 grid gap-3', medium ? 'grid-cols-3' : 'grid-cols-2 gap-x-[10px]']}>
				<div class={medium ? '' : 'col-span-2'}>
					{@render field('Departamento', department, departmentOptions, (value) => changeArea([value, null, null]))}
				</div>
				{@render field('Provincia', province, provinceOptions, (value) => changeArea([department, value, null]))}
				{@render field('Distrito', district, districtOptions, (value) => changeArea([department, province, value]))}
			</div>

			<div class={['mt-5 flex', wide ? 'flex-row items-start gap-5' : 'flex-col gap-3']}>
				<div class={wide ? 'min-w-0 flex-[9_1_0%]' : ''}>
					<div class="flex items-center">
						<Icon name="store_mall_directory_outlined" size={18} class="mr-[6px] text-rose-deep" />
						<p class="min-w-0 flex-1 text-title-sm font-bold">
							{district !== null ? `Agencias en ${formatTitleCase(district)} (${matches.length})` : 'Agencias Shalom disponibles'}
						</p>
					</div>
					<div class="mt-[10px]">
						{#if matches.length === 0}
							<div
								class={['rounded-2xl border bg-surface px-4 py-[22px] text-center', showError ? 'border-error' : 'border-border']}
							>
								<span class="mx-auto flex h-11 w-11 items-center justify-center rounded-full bg-pink-soft text-rose-deep">
									<Icon name="pin_drop_outlined" size={22} />
								</span>
								<p class="mt-[10px] text-body-md font-semibold">
									{district === null
										? 'Elige tu departamento, provincia y distrito arriba'
										: 'No encontramos agencias de destino en este distrito.'}
								</p>
								<p class="mt-1 text-body-sm text-muted">Aquí verás las agencias para tocar la que te convenga.</p>
							</div>
						{:else}
							<ul
								bind:this={list}
								class={['flex flex-col gap-[10px]', matches.length > 3 ? 'h-[320px] overflow-y-auto pr-2' : '']}
								role="radiogroup"
								aria-label="Agencias Shalom"
								data-testid="agency-results"
							>
								{#each matches as agency (agency.id)}
									{@const isSelected = agency.id === selectedId}
									<li class="shrink-0">
										<label
											class={[
												'flex min-h-[100px] cursor-pointer items-center rounded-2xl border bg-surface py-3 pr-[14px] pl-2',
												isSelected ? 'border-[1.6px] border-rose bg-pink-soft/45' : 'border-border'
											]}
										>
											<input
												type="radio"
												name="shalom-agency"
												class="peer sr-only"
												value={agency.id}
												checked={isSelected}
												onchange={() => onSelect(agency)}
											/>
											<span class="mr-1 flex h-10 w-10 shrink-0 items-center justify-center text-rose">
												<Icon name={isSelected ? 'radio_button_checked' : 'radio_button_off'} size={22} class={isSelected ? '' : 'text-muted'} />
											</span>
											<span class="min-w-0 flex-1">
												<span class="flex items-center">
													<span class={['line-clamp-2 min-w-0 flex-1 text-title-sm font-bold', isSelected ? 'text-rose-deep' : 'text-ink']}>
														{formatTitleCase(displayName(agency))}
													</span>
													<span
														class={['ml-2 shrink-0 rounded-full px-2 py-[3px] text-[11px] font-semibold text-rose-deep', isSelected ? 'bg-surface' : 'bg-pink-soft']}
													>
														{shortTransit(estimateTransit({ department: agency.department, locality: localityLabel(agency), latitude: agency.latitude, longitude: agency.longitude }))}
													</span>
												</span>
												<span class="mt-1 block text-body-sm leading-[1.38] text-muted">
													{formatTitleCase(agency.address !== '' ? agency.address : localityLabel(agency))}
												</span>
											</span>
										</label>
									</li>
								{/each}
							</ul>
						{/if}
						{#if showError && matches.length > 0}
							<p class="mt-2 text-body-sm text-error">Toca una agencia Shalom de la lista para continuar.</p>
						{/if}
					</div>
				</div>
				{#snippet mapBox()}
					<LeafletMap
						mode="shalom"
						height={320}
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
					<div class="min-w-0 flex-[11_1_0%] pt-[30px]">{@render mapBox()}</div>
				{:else}
					<div class="flex flex-col">
						<div>
							<button
								type="button"
								class={[
									'inline-flex min-h-11 items-center gap-2 rounded-xl border px-[14px] py-[10px] text-[13.5px] font-semibold text-rose-deep',
									showMobileMap ? 'bg-pink-soft/50' : 'bg-surface'
								]}
								style:border-color="rgba(190, 68, 103, 0.45)"
								onclick={() => (showMobileMap = !showMobileMap)}
							>
								<Icon name={showMobileMap ? 'visibility_off_outlined' : 'map_outlined'} size={18} />
								{showMobileMap ? 'Ocultar mapa' : 'Ver mapa'}
							</button>
						</div>
						{#if showMobileMap}<div class="mt-3">{@render mapBox()}</div>{/if}
					</div>
				{/if}
			</div>
		</div>
	{/if}
</div>
