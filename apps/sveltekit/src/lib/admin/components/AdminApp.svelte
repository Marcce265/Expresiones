<script lang="ts">
	import { onMount } from 'svelte';
	import type { Session, SupabaseClient } from '@supabase/supabase-js';
	import AppNotice from '#lib/components/AppNotice.svelte';
	import { notices } from '#lib/ui/notice.svelte.ts';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { adminClient, supabaseUrl } from '../client.ts';
	import { checkAccess, friendlyAuthMessage, type AccessState } from '../access.ts';
	import { adminCatalog, loadAdminRaw, reorderFamilies, type AdminDb } from '../data.ts';
	import { draftFromRaw, emptyDraft } from '../form.ts';
	import { routeAdminSearch } from '../search.ts';
	import { buildEntries, loadAuditRows, type AuditEntry } from '../audit.ts';
	import { loadAnalytics, type AnalyticsSummary } from '../analytics.ts';
	import { loadSingleton, patchSingleton, type OpsDb, type SingletonRow, type SingletonTable } from '../ops.ts';
	import type { AdminRaw, ModuleKey, ProductDraft, SectionKey } from '../types.ts';
	import AccessDenied from './AccessDenied.svelte';
	import AdminShell from './AdminShell.svelte';
	import AnalyticsSection from './AnalyticsSection.svelte';
	import AuditSection from './AuditSection.svelte';
	import CartSection from './CartSection.svelte';
	import ContentSection from './ContentSection.svelte';
	import HeroEditorDialog from './HeroEditorDialog.svelte';
	import Spinner from './Spinner.svelte';
	import SubScreen from './SubScreen.svelte';
	import CatalogSection from './CatalogSection.svelte';
	import ChangePasswordDialog from './ChangePasswordDialog.svelte';
	import { resolveHeroImage } from '#lib/catalog/images.ts';
	import { effectiveText } from '../settings.ts';
	import ErrorCard from './ErrorCard.svelte';
	import HomeSection from './HomeSection.svelte';
	import LoadingScreen from './LoadingScreen.svelte';
	import LoginScreen from './LoginScreen.svelte';
	import ProductEditor from './ProductEditor.svelte';
	import TotpChallenge from './TotpChallenge.svelte';
	import TotpEnroll from './TotpEnroll.svelte';

	type Phase = 'loading' | 'login' | 'checking' | 'error' | 'access';
	type View = SectionKey | 'settings' | 'analytics';

	const client: SupabaseClient = adminClient();
	const db = client as unknown as AdminDb;
	const ops = client as unknown as OpsDb;

	let phase = $state<Phase>('loading');
	let errorMessage = $state('');
	let access = $state<AccessState>({ mode: 'denied' });
	let userId = $state<string | null>(null);
	let email = $state('');

	let view = $state<View>('home');
	let raw = $state<AdminRaw | null>(null);
	let loadError = $state<string | null>(null);
	let module = $state<ModuleKey>('materials');
	let query = $state('');
	let editing = $state<ProductDraft | null>(null);
	let changingPassword = $state(false);
	let texts = $state<Record<string, string>>({});
	let settingsRow = $state<SingletonRow | null>(null);
	let availabilityRow = $state<SingletonRow | null>(null);
	let opsError = $state<string | null>(null);
	let heroOpen = $state(false);
	let auditEntries = $state<AuditEntry[] | null>(null);
	let auditError = $state<string | null>(null);
	let auditRefreshing = $state(false);
	let analytics = $state<AnalyticsSummary | null>(null);
	let analyticsError = $state<string | null>(null);
	let reloadTimer: ReturnType<typeof setTimeout> | undefined;

	const catalog = $derived(raw === null ? null : adminCatalog(raw, supabaseUrl));
	const products = $derived<readonly CatalogProduct[] | null>(catalog?.products ?? null);
	const visibleCount = $derived((products ?? []).filter((product) => product.attributes.mergedInto === undefined).length);

	async function runCheck(session: Session) {
		phase = 'checking';
		userId = session.user.id;
		email = session.user.email ?? '';
		try {
			access = await checkAccess(client as never, session.user.id);
			phase = 'access';
			if (access.mode === 'allowed') {
				void loadCatalog();
				void loadTexts();
			}
		} catch (caught) {
			console.error('[admin] no se pudo comprobar el acceso', caught);
			errorMessage = friendlyAuthMessage(caught);
			phase = 'error';
		}
	}

	async function recheck() {
		const { data } = await client.auth.getSession();
		if (data.session) await runCheck(data.session);
		else phase = 'login';
	}

	async function signOut() {
		await client.auth.signOut();
		raw = null;
		editing = null;
		view = 'home';
		phase = 'login';
		userId = null;
	}

	async function loadCatalog() {
		loadError = null;
		try {
			raw = await loadAdminRaw(db);
		} catch (caught) {
			loadError = caught instanceof Error ? caught.message : String(caught);
		}
	}

	/** Cada guardado sube la versión varias veces: se espera ~1 s antes de leer de nuevo. */
	function scheduleReload(delay = 1000) {
		clearTimeout(reloadTimer);
		reloadTimer = setTimeout(() => void loadCatalog(), delay);
	}

	function applyTexts(row: SingletonRow) {
		const values = (row.data['texts'] ?? {}) as Record<string, unknown>;
		texts = Object.fromEntries(Object.entries(values).map(([key, value]) => [key, String(value)]));
	}

	async function loadTexts() {
		try {
			const row = await loadSingleton(ops, 'site_settings');
			settingsRow = row;
			applyTexts(row);
		} catch {
			// La portada usa los textos de fábrica si no se pueden leer.
		}
	}

	/** Abre una pantalla de configuración leyendo siempre la fila vigente. */
	async function openSettingsData(settings: boolean, availability: boolean) {
		opsError = null;
		try {
			const [s, a] = await Promise.all([settings ? loadSingleton(ops, 'site_settings') : Promise.resolve(settingsRow), availability ? loadSingleton(ops, 'availability') : Promise.resolve(availabilityRow)]);
			settingsRow = s;
			availabilityRow = a;
			if (s) applyTexts(s);
		} catch (caught) {
			opsError = caught instanceof Error ? caught.message : String(caught);
		}
	}

	/** Guarda una fila única con control de versión y deja la copia local al día. */
	async function saveRow(table: SingletonTable, mutate: (data: Record<string, unknown>) => Record<string, unknown>) {
		const expected = table === 'site_settings' ? settingsRow?.updatedAt : availabilityRow?.updatedAt;
		const saved = await patchSingleton(ops, table, mutate, expected);
		if (table === 'site_settings') {
			settingsRow = saved;
			applyTexts(saved);
		} else availabilityRow = saved;
	}

	async function loadAudit() {
		auditRefreshing = true;
		auditError = null;
		try {
			const rows = await loadAuditRows(ops);
			const names = new Map((raw?.families ?? []).map((family) => [family.id, family.name]));
			auditEntries = buildEntries(rows, { familyNames: names, currentUserId: userId, currentEmail: email });
		} catch (caught) {
			auditError = caught instanceof Error ? caught.message : String(caught);
		} finally {
			auditRefreshing = false;
		}
	}

	async function loadStats() {
		analyticsError = null;
		analytics = null;
		try {
			if (raw === null) await loadCatalog();
			analytics = await loadAnalytics(ops, new Map((raw?.families ?? []).map((family) => [family.slug, family.name])));
		} catch (caught) {
			analyticsError = caught instanceof Error ? caught.message : String(caught);
		}
	}

	/** Entra en una vista y carga lo que necesita (como las rutas del original). */
	function go(next: View) {
		view = next;
		if (next === 'cart') void openSettingsData(true, true);
		else if (next === 'settings') void openSettingsData(true, false);
		else if (next === 'audit') {
			if (raw === null) void loadCatalog();
			void loadAudit();
		} else if (next === 'analytics') void loadStats();
		else if (next === 'catalog') void loadCatalog();
	}

	function openEditor(slug: string | null) {
		if (slug === null) {
			editing = emptyDraft(module);
			return;
		}
		if (raw === null) return;
		editing = draftFromRaw(raw, slug);
	}

	async function reloadEditing(): Promise<ProductDraft | null> {
		const slug = editing?.slug;
		const fresh = await loadAdminRaw(db);
		raw = fresh;
		return slug ? draftFromRaw(fresh, slug) : null;
	}

	function finished(result: 'created' | 'updated' | 'deleted') {
		editing = null;
		notices.show(result === 'created' ? 'Producto creado.' : result === 'deleted' ? 'Producto eliminado.' : 'Producto actualizado.');
		if (result === 'deleted' && raw !== null) {
			// El producto desaparece al instante; la lectura real llega tras el debounce.
		}
		scheduleReload();
	}

	async function reorder(globalSlugs: string[]) {
		const previous = raw;
		if (raw !== null) {
			const order = new Map(globalSlugs.map((slug, index) => [slug, (index + 1) * 10]));
			raw = { ...raw, families: raw.families.map((family) => ({ ...family, sort_order: order.get(family.slug) ?? family.sort_order })) };
		}
		try {
			await reorderFamilies(db, globalSlugs);
			scheduleReload();
		} catch (caught) {
			raw = previous;
			notices.show(`No se pudo guardar el orden: ${caught instanceof Error ? caught.message : caught}`);
		}
	}

	function search(rawQuery: string) {
		const route = routeAdminSearch(rawQuery);
		if (!route) return;
		if (route.target === 'catalog') {
			module = route.module ?? 'materials';
			query = route.query ?? '';
			view = 'catalog';
			void loadCatalog();
		} else if (route.target === 'hero') {
			view = 'home';
			heroOpen = true;
		} else go(route.target);
	}

	function select(section: SectionKey) {
		if (view === section) return;
		go(section);
	}

	onMount(() => {
		void (async () => {
			const { data } = await client.auth.getSession();
			if (data.session) await runCheck(data.session);
			else phase = 'login';
		})();
		const { data: subscription } = client.auth.onAuthStateChange((event, session) => {
			// No se llama a Supabase dentro del callback (bloquea el cliente): se difiere.
			setTimeout(() => {
				if (event === 'SIGNED_OUT' || !session) {
					if (phase !== 'loading') phase = 'login';
					userId = null;
				} else if (event === 'SIGNED_IN' && session.user.id !== userId) {
					void runCheck(session);
				}
			}, 0);
		});
		return () => {
			subscription.subscription.unsubscribe();
			clearTimeout(reloadTimer);
		};
	});

	const sectionFor = $derived<SectionKey>(view === 'settings' || view === 'analytics' ? 'home' : view);
</script>

<svelte:head><title>Expresiones · Administración</title></svelte:head>

{#if phase === 'loading' || phase === 'checking'}
	<LoadingScreen />
{:else if phase === 'login'}
	<LoginScreen {client} />
{:else if phase === 'error'}
	<ErrorCard title="No se pudo comprobar el acceso" message={errorMessage} onretry={() => void recheck()} />
{:else if access.mode === 'denied'}
	<AccessDenied {email} onretry={() => void recheck()} onsignout={() => void signOut()} />
{:else if access.mode === 'enroll'}
	<TotpEnroll {client} onverified={() => void recheck()} onsignout={() => void signOut()} />
{:else if access.mode === 'challenge'}
	<TotpChallenge {client} factorId={access.factorId} onverified={() => void recheck()} onsignout={() => void signOut()} />
{:else}
{#if view === 'settings'}
	<SubScreen title="Contenido de la web" onback={() => (view = 'home')}>
		{#if opsError !== null}
			<ErrorCard title="No se pudo cargar la configuración" message={opsError} onretry={() => go('settings')} fullPage={false} />
		{:else if settingsRow === null}
			<div class="flex min-h-[300px] items-center justify-center"><Spinner size={36} /></div>
		{:else}
			{#key settingsRow.updatedAt}
				<ContentSection data={settingsRow.data} onsave={(mutate) => saveRow('site_settings', mutate)} />
			{/key}
		{/if}
	</SubScreen>
{:else if view === 'analytics'}
	<SubScreen title="Actividad del catálogo" onback={() => (view = 'home')}>
		<AnalyticsSection summary={analytics} error={analyticsError} onretry={() => void loadStats()} />
	</SubScreen>
{:else}
	<AdminShell
		{email}
		section={sectionFor}
		{view}
		showFab={view === 'catalog'}
		onselect={select}
		onsettings={() => go('settings')}
		oncapacity={() => select('cart')}
		onanalytics={() => go('analytics')}
		onpassword={() => (changingPassword = true)}
		onsignout={() => void signOut()}
		onnew={() => openEditor(null)}
	>
		{#if view === 'home'}
			<HomeSection
				description={effectiveText(texts, 'admin.homeDescription')}
				heroTitle={effectiveText(texts, 'home.title')}
				heroSubtitle={effectiveText(texts, 'home.subtitle')}
				heroImage={resolveHeroImage(effectiveText(texts, 'home.heroImage'))}
				productCount={visibleCount}
				onsearch={search}
				onhero={() => (heroOpen = true)}
				oncatalog={() => select('catalog')}
				oncart={() => select('cart')}
				onsettings={() => go('settings')}
				onanalytics={() => go('analytics')}
			/>
		{:else if view === 'catalog'}
			<CatalogSection
				{products}
				error={loadError}
				{module}
				{query}
				onmodule={(value) => {
					module = value;
					query = '';
				}}
				onquery={(value) => (query = value)}
				onretry={() => void loadCatalog()}
				onedit={openEditor}
				onreorder={reorder}
			/>
		{:else if view === 'cart'}
			{#if opsError !== null}
				<ErrorCard title="No se pudo cargar la configuración" message={opsError} onretry={() => go('cart')} fullPage={false} />
			{:else if settingsRow === null || availabilityRow === null}
				<div class="flex min-h-[300px] items-center justify-center"><Spinner size={36} /></div>
			{:else}
				{#key `${settingsRow.updatedAt}|${availabilityRow.updatedAt}`}
					<CartSection
						settings={settingsRow.data}
						availability={availabilityRow.data}
						onsavesettings={(mutate) => saveRow('site_settings', mutate)}
						onsaveavailability={(mutate) => saveRow('availability', mutate)}
					/>
				{/key}
			{/if}
		{:else if view === 'audit'}
			<AuditSection entries={auditEntries} error={auditError} refreshing={auditRefreshing} onrefresh={() => void loadAudit()} />
		{/if}
	</AdminShell>
{/if}
	{#if editing}
		{#key editing.slug + String(editing.isNew)}
			<ProductEditor
				initial={editing}
				{db}
				bucket={client.storage.from('catalog') as never}
				{supabaseUrl}
				reload={reloadEditing}
				onfinish={finished}
				onclose={() => (editing = null)}
			/>
		{/key}
	{/if}
	{#if changingPassword}
		<ChangePasswordDialog
			{client}
			onclose={(changed) => {
				changingPassword = false;
				if (changed) notices.show('Contraseña actualizada.');
			}}
		/>
	{/if}
{/if}

{#if heroOpen && settingsRow !== null}
	{#key settingsRow.updatedAt}
		<HeroEditorDialog
			data={settingsRow.data}
			bucket={client.storage.from('catalog') as never}
			{supabaseUrl}
			onsave={(mutate) => saveRow('site_settings', mutate)}
			onclose={(saved) => {
				heroOpen = false;
				if (saved) notices.show('Portada actualizada.');
			}}
		/>
	{/key}
{/if}
<AppNotice />
