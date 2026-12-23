<script lang="ts">
	import { onMount, untrack } from 'svelte';
	import type { Session, SupabaseClient } from '@supabase/supabase-js';
	import { beforeNavigate, goto, pushState, replaceState } from '$app/navigation';
	import { page } from '$app/state';
	import type { CatalogProduct } from '#lib/catalog/types.ts';
	import { adminClient, supabaseUrl } from '../client.ts';
	import { checkAccess, type AccessState } from '../access.ts';
	import { adminCatalog, loadAdminRaw, reorderFamilies, type AdminDb } from '../data.ts';
	import { draftFromRaw, emptyDraft } from '../form.ts';
	import type { UploadedImage } from '../images.ts';
	import { dropFicha, fichaOf, loadFichas, newFicha, productFichaId, readPhoto, sortFichas, storeFicha, worthKeeping, type Ficha } from '../fichas-store.ts';
	import { notices } from '#lib/ui/notice.svelte.ts';
	import {
		CategoryError,
		categoryTabs,
		createCategory,
		deleteCategory,
		moveCategory,
		productCounts,
		sortedCategories,
		updateCategory,
		type CategoryDb
	} from '../categories.ts';
	import { buildEntries, loadAuditPage, mergeAuditRows, type AuditEntry, type AuditRow } from '../audit.ts';
	import { loadComplaints, saveComplaintResponse, pendingCount, type Complaint } from '../complaints.ts';
	import { loadAnalytics, type AnalyticsSummary } from '../analytics.ts';
	import {
		loadSingleton,
		patchSingleton,
		type OpsDb,
		type SingletonRow,
		type SingletonTable
	} from '../ops.ts';
	import type { AdminRaw, ModuleKey, ProductDraft, SectionKey } from '../types.ts';
	import { unsaved } from '../unsaved.svelte.ts';
	import { humanError, technicalDetail } from '../errors.ts';
	import { notify } from '../notify.ts';
	import { leaveCopy } from '../copy.ts';
	import { closeTopModal, modal, modalOpen } from '../dialog.ts';
	import AccessDenied from './AccessDenied.svelte';
	import AdminNotice from './AdminNotice.svelte';
	import AdminShell from './AdminShell.svelte';
	import ActivitySection from './ActivitySection.svelte';
	import AuditSection from './AuditSection.svelte';
	import ComplaintsSection from './ComplaintsSection.svelte';
	import QuotesSection from './QuotesSection.svelte';
	import CartSection from './CartSection.svelte';
	import CatalogSection from './CatalogSection.svelte';
	import CategoriesSection from './CategoriesSection.svelte';
	import ChangePasswordDialog from './ChangePasswordDialog.svelte';
	import ConfirmDialog from './ConfirmDialog.svelte';
	import ContentSection from './ContentSection.svelte';
	import CoverSection from './CoverSection.svelte';
	import DeliverySection from './DeliverySection.svelte';
	import ErrorCard from './ErrorCard.svelte';
	import FichaEditor from './ficha/Ficha.svelte';
	import LoadingScreen from './LoadingScreen.svelte';
	import LoginScreen from './LoginScreen.svelte';
	import ProductEditor from './ProductEditor.svelte';
	import SectionIntro from './SectionIntro.svelte';
	import Spinner from './Spinner.svelte';
	import TotpChallenge from './TotpChallenge.svelte';
	import TotpEnroll from './TotpEnroll.svelte';

	type Phase = 'loading' | 'login' | 'checking' | 'error' | 'access';
	type View = SectionKey;
	/** Sesión terminada con cambios sin guardar: se vuelve a entrar encima del panel, sin perderlos. */
	type Relogin = { mode: 'login' } | { mode: 'challenge'; factorId: string };

	const sectionTitles: Record<View, string> = {
		catalog: 'Catálogo',
		cart: 'Entregas',
		cover: 'Portada',
		analytics: 'Actividad',
		settings: 'Contenido de la web',
		audit: 'Auditoría',
		'cart-advanced': 'Formulario de entrega',
		complaints: 'Reclamos',
		quotes: 'Cotizaciones',
		categories: 'Categorías'
	};
	/**
	 * Pantallas técnicas fuera del menú (las usa el desarrollador con un enlace directo):
	 * `/admin#contenido`, `#auditoria`, `#formulario`, `#contrasena` y `#cerrar-sesion`.
	 */
	const hashViews: Record<string, View> = { '#contenido': 'settings', '#auditoria': 'audit', '#formulario': 'cart-advanced', '#reclamos': 'complaints', '#cotizaciones': 'quotes', '#categorias': 'categories' };
	const views = Object.keys(sectionTitles) as View[];
	/** Antigüedad máxima de los datos antes de volver a leerlos al entrar en una sección. */
	const CATALOG_FRESH_MS = 60_000;
	const STATS_FRESH_MS = 120_000;
	const AUDIT_FRESH_MS = 30_000;
	const COMPLAINTS_FRESH_MS = 30_000;

	const client: SupabaseClient = adminClient();
	const db = client as unknown as AdminDb;
	const ops = client as unknown as OpsDb;
	const categoryDb = client as unknown as CategoryDb;

	let phase = $state<Phase>('loading');
	let errorMessage = $state('');
	let errorDetail = $state('');
	let access = $state<AccessState>({ mode: 'denied' });
	let userId = $state<string | null>(null);
	let email = $state('');
	let relogin = $state<Relogin | null>(null);
	let signingOut = false;

	let view = $state<View>('catalog');
	let raw = $state<AdminRaw | null>(null);
	let loadError = $state<string | null>(null);
	let catalogLoadedAt = 0;
	let catalogRequest = 0;
	let module = $state<ModuleKey>('materials');
	let query = $state('');
	/** El editor de pestañas ya no está a la vista: solo lo abre el desarrollador con `#edicion-completa`. */
	let fullEditor = $state(false);
	/** Edición completa (pestañas): lo guardado, lo escrito en la ficha y las fotos que ya subió. */
	let editing = $state.raw<{ initial: ProductDraft; start: ProductDraft; uploads: UploadedImage[]; ficha: Ficha } | null>(null);
	/** Productos nuevos y cambios sin publicar de esta cuenta, guardados en este equipo. */
	let fichas = $state.raw<Ficha[]>([]);
	let ficha = $state.raw<{ value: Ficha; greeting: string | null } | null>(null);
	/** `false` si el navegador no deja guardar borradores (modo privado). */
	let fichasPersist = $state(true);
	let changingPassword = $state(false);
	let settingsRow = $state<SingletonRow | null>(null);
	let availabilityRow = $state<SingletonRow | null>(null);
	let opsError = $state<string | null>(null);
	let opsErrorDetail = $state('');
	let opsErrorTitle = $state('No se pudo cargar la configuración');
	/** Sube al pulsar «Catálogo» estando en Catálogo: vuelve a Materiales sin filtros. */
	let catalogReset = $state(0);

	let complaints = $state<Complaint[] | null>(null);
	let complaintsError = $state<string | null>(null);
	let complaintsLoadedAt = 0;
	let complaintsLoading = false;
	const pendingComplaints = $derived(pendingCount(complaints ?? []));
	let auditRows: AuditRow[] = [];
	let auditEntries = $state<AuditEntry[] | null>(null);
	let auditError = $state<string | null>(null);
	let auditErrorDetail = $state('');
	let auditRefreshing = $state(false);
	let auditHasMore = $state(false);
	let auditBefore: string | null = null;
	let auditLoadingMore = $state(false);
	let auditUpdatedAt = $state<Date | null>(null);

	let analytics = $state<AnalyticsSummary | null>(null);
	let analyticsError = $state<string | null>(null);
	let analyticsErrorDetail = $state('');
	let analyticsRefreshing = $state(false);
	let analyticsUpdatedAt = $state<Date | null>(null);

	// `_hiddenProductIds`: productos eliminados que desaparecen de la grilla antes de la lectura real.
	let hiddenSlugs = $state<ReadonlySet<string>>(new Set());
	let reloadTimer: ReturnType<typeof setTimeout> | undefined;
	let reloadPending = false;

	/** Diálogo propio para salir con cambios sin guardar (antes `window.confirm`). */
	let leaveResolve = $state<((ok: boolean) => void) | null>(null);

	const allowed = $derived(phase === 'access' && access.mode === 'allowed');
	let showLoader = $state(true);
	const pageTitle = $derived(
		allowed ? `${sectionTitles[view]} · Expresiones Eternas` : 'Expresiones · Administración'
	);
	const catalog = $derived(raw === null ? null : adminCatalog(raw, supabaseUrl));
	const products = $derived<readonly CatalogProduct[] | null>(
		catalog === null ? null : catalog.products.filter((product) => !hiddenSlugs.has(product.id))
	);
	/** Pestañas del catálogo y opciones del editor: salen de la tabla de categorías. */
	const tabs = $derived(raw === null ? [] : categoryTabs(raw.categories));
	/** Categoría que se ve en el catálogo: si la elegida ya no existe (se eliminó), la primera. */
	const currentModule = $derived(tabs.length === 0 || tabs.some((tab) => tab.slug === module) ? module : tabs[0].slug);
	const categoryCounts = $derived(raw === null ? new Map<string, number>() : productCounts(raw.families, raw.categories));
	const activeCounts = $derived(
		raw === null ? new Map<string, number>() : productCounts(raw.families.filter((family) => family.active), raw.categories)
	);
	const visibleCount = $derived(
		(products ?? []).filter((product) => product.attributes.mergedInto === undefined).length
	);

	// ── Acceso y sesión ──────────────────────────────────────────────────────────

	async function runCheck(session: Session) {
		phase = 'checking';
		userId = session.user.id;
		email = session.user.email ?? '';
		try {
			access = await checkAccess(client as never, session.user.id);
			phase = 'access';
			if (access.mode === 'allowed') {
				void loadCatalog(true);
				void preloadSettings();
				void recoverFichas(session.user.id);
			}
		} catch (caught) {
			console.error('[admin] no se pudo comprobar el acceso', caught);
			errorMessage = humanError(caught, 'comprobar tu acceso');
			errorDetail = technicalDetail(caught);
			phase = 'error';
		}
	}

	async function recheck() {
		const { data } = await client.auth.getSession();
		if (data.session) await runCheck(data.session);
		else phase = 'login';
	}

	function resetData() {
		raw = null;
		catalogLoadedAt = 0;
		editing = null;
		ficha = null;
		fichas = [];
		changingPassword = false;
		settingsRow = null;
		availabilityRow = null;
		complaints = null;
		complaintsError = null;
		complaintsLoadedAt = 0;
		auditRows = [];
		auditEntries = null;
		auditUpdatedAt = null;
		analytics = null;
		analyticsUpdatedAt = null;
		view = 'catalog';
		relogin = null;
	}

	/** Cierra la sesión solo en este dispositivo; funciona también sin conexión. */
	async function signOut() {
		if (!(await confirmLeave())) return;
		signingOut = true;
		try {
			await client.auth.signOut({ scope: 'local' });
		} catch (caught) {
			// Sin red, la sesión local ya se borró: se sigue cerrando en pantalla.
			console.warn('[admin] cierre de sesión sin respuesta del servidor', caught);
		} finally {
			signingOut = false;
		}
		unsaved.clear();
		resetData();
		userId = null;
		phase = 'login';
	}

	/** Tras volver a entrar encima del panel: si es la misma cuenta y tiene acceso, se sigue donde estaba. */
	async function resumeAfterRelogin(session: Session) {
		if (session.user.id !== userId) {
			// Otra cuenta: no se mezclan datos ni borradores.
			unsaved.clear();
			resetData();
			await runCheck(session);
			return;
		}
		try {
			const next = await checkAccess(client as never, session.user.id);
			if (next.mode === 'allowed') {
				relogin = null;
				notify.success('Volviste a entrar. Tus cambios sin guardar siguen aquí.');
			} else if (next.mode === 'challenge') relogin = { mode: 'challenge', factorId: next.factorId };
			else {
				unsaved.clear();
				resetData();
				access = next;
			}
		} catch (caught) {
			notify.error(humanError(caught, 'comprobar tu acceso'));
		}
	}

	// ── Catálogo ─────────────────────────────────────────────────────────────────

	/** Lee el catálogo si no hay copia o si tiene más de un minuto (`force` siempre lee). */
	async function loadCatalog(force = false) {
		if (!force && raw !== null && Date.now() - catalogLoadedAt < CATALOG_FRESH_MS) return;
		const request = ++catalogRequest;
		loadError = null;
		try {
			const fresh = await loadAdminRaw(ops);
			// Una respuesta vieja que llega tarde no pisa a una más nueva.
			if (request !== catalogRequest) return;
			raw = fresh;
			catalogLoadedAt = Date.now();
			reloadPending = false;
			hiddenSlugs = new Set();
		} catch (caught) {
			if (request !== catalogRequest) return;
			if (raw === null) loadError = humanError(caught, 'leer el catálogo');
			else
				notify.error(humanError(caught, 'actualizar el catálogo'), {
					label: 'Reintentar',
					run: () => void loadCatalog(true)
				});
		}
	}

	/** Cada guardado sube la versión varias veces: se espera ~1 s antes de leer de nuevo. */
	function scheduleReload(delay = 1000) {
		clearTimeout(reloadTimer);
		reloadPending = true;
		reloadTimer = setTimeout(() => void loadCatalog(true), delay);
	}

	// ── Fichas: productos nuevos, cambios sin publicar y edición ─────────────────

	const shownProducts = $derived(
		(products ?? [])
			.filter((product) => product.attributes.mergedInto === undefined)
			.sort((a, b) => a.sortOrder - b.sortOrder || (a.name.toLowerCase() < b.name.toLowerCase() ? -1 : 1))
	);

	async function recoverFichas(user: string) {
		try {
			const saved = await loadFichas(user);
			if (user === userId) fichas = saved;
		} catch (caught) {
			console.warn('[admin] este navegador no deja guardar borradores', caught);
			fichasPersist = false;
		}
	}
	/** Guarda el borrador, o lo quita si ya no tiene nada propio. */
	async function keepFicha(value: Ficha): Promise<void> {
		if (value.user !== userId) {
			// La sesión terminó con la ficha abierta: se guarda para cuando esa cuenta vuelva a entrar.
			if (worthKeeping(value)) await storeFicha(value).catch(() => {});
			return;
		}
		if (!worthKeeping(value)) {
			if (fichas.some((item) => item.id === value.id)) forget(value.id);
			return;
		}
		fichas = sortFichas([value, ...fichas.filter((item) => item.id !== value.id)]);
		await storeFicha(value).catch((caught) => {
			console.warn('[admin] no se pudo guardar el borrador', caught);
			if (fichasPersist) notify.error('Este equipo no pudo guardar el borrador. Publícalo antes de cerrar el panel.');
			fichasPersist = false;
		});
	}
	function forget(id: string) {
		fichas = fichas.filter((item) => item.id !== id);
		void dropFicha(id).catch(() => {});
	}

	function addProduct() {
		if (userId === null || raw === null) return;
		const category = ficha?.value.draft.category ?? currentModule;
		ficha = { value: newFicha(userId, emptyDraft(category)), greeting: null };
	}

	/** Un borrador por foto, en el catálogo abierto. Devuelve cuántas se pudieron leer. */
	async function addPhotos(files: File[], open: boolean): Promise<number> {
		if (userId === null || raw === null) return 0;
		const user = userId;
		const category = ficha?.value.draft.category ?? currentModule;
		if (open) notify.info(files.length === 1 ? 'Leyendo la foto…' : `Leyendo ${files.length} fotos…`);
		const now = Date.now();
		const created: Ficha[] = [];
		const problems: string[] = [];
		for (const [index, file] of files.entries()) {
			try {
				// La primera foto queda arriba.
				created.push(newFicha(user, emptyDraft(category), await readPhoto(file), now - index));
			} catch (caught) {
				problems.push(caught instanceof Error ? caught.message : 'No se pudo leer la imagen seleccionada.');
			}
			if (user !== userId) return 0;
		}
		for (const value of created) void keepFicha(value);
		if (problems.length > 0) notify.error(problems.length === 1 ? `Una foto no se pudo usar. ${problems[0]}` : `${problems.length} fotos no se pudieron usar. ${problems[0]}`);
		else if (open && notices.current) notices.dismiss(notices.current.id);
		if (open && created[0] && ficha === null) {
			ficha = { value: created[0], greeting: created.length > 1 ? `${created.length} fotos listas. Ponles nombre y precio` : null };
		}
		return created.length;
	}

	async function openFicha(id: string) {
		const saved = fichas.find((item) => item.id === id);
		if (saved) {
			ficha = { value: saved, greeting: null };
			return;
		}
		// Recién guardado: se espera la lectura real para no abrir una copia vieja (falso conflicto).
		if (reloadPending) {
			clearTimeout(reloadTimer);
			await loadCatalog(true);
		}
		if (raw === null || userId === null) return;
		const draft = raw.families.map((family) => family.slug).filter((slug) => productFichaId(slug) === id).map((slug) => draftFromRaw(raw!, slug))[0];
		if (draft) ficha = { value: fichaOf(userId, $state.snapshot(draft) as ProductDraft), greeting: null };
	}

	function published(value: Ficha) {
		const { name, category, isNew } = value.draft;
		forget(value.id);
		module = category;
		query = '';
		scheduleReload();
		const next = isNew ? fichas.find((item) => item.draft.isNew && item.draft.category === category) : undefined;
		if (next) {
			ficha = { value: next, greeting: `«${name.trim()}» publicado. Sigue con el siguiente` };
			return;
		}
		ficha = null;
		const visible = value.draft.isActive;
		notices.show(visible ? `«${name.trim()}» ya está en tu tienda.` : `«${name.trim()}» quedó guardado y oculto.`, {
			tone: 'success',
			durationMs: 7000,
			...(isNew ? { actionLabel: 'Agregar otro', onAction: addProduct } : {})
		});
	}

	function discardFicha(value: Ficha) {
		forget(value.id);
		ficha = null;
		if (!worthKeeping(value)) return;
		notices.show(value.draft.isNew ? `Eliminaste «${value.draft.name.trim() || 'Sin nombre'}».` : 'Descartaste los cambios.', {
			tone: 'info',
			durationMs: 7000,
			actionLabel: 'Deshacer',
			onAction: () => void keepFicha(value)
		});
	}

	async function reloadFicha(value: Ficha) {
		const fresh = await loadAdminRaw(ops);
		raw = fresh;
		catalogLoadedAt = Date.now();
		reloadPending = false;
		forget(value.id);
		const draft = draftFromRaw(fresh, value.draft.slug);
		if (draft && userId !== null) ficha = { value: fichaOf(userId, $state.snapshot(draft) as ProductDraft), greeting: 'Esto es lo último guardado' };
		else {
			ficha = null;
			notify.error('El producto ya no existe en el catálogo.');
		}
	}

	/** Editor de pestañas, con lo escrito en la ficha. */
	function openFull(value: Ficha, start: ProductDraft, uploads: UploadedImage[]) {
		const saved = value.draft.isNew || raw === null ? null : draftFromRaw(raw, value.draft.slug);
		// La revisión es la que se abrió en la ficha: si otra persona cambió el producto, la base lo avisa.
		editing = { initial: saved ?? emptyDraft(value.draft.category), start, uploads, ficha: value };
		ficha = null;
	}

	async function reloadEditing(): Promise<ProductDraft | null> {
		const slug = editing?.start.slug;
		const fresh = await loadAdminRaw(ops);
		raw = fresh;
		catalogLoadedAt = Date.now();
		if (editing) forget(editing.ficha.id);
		return slug ? draftFromRaw(fresh, slug) : null;
	}

	function finished(result: 'created' | 'updated' | 'deleted') {
		if (editing !== null) {
			// «Duplicar» dentro del editor crea otro producto: el borrador de este se conserva.
			if (result !== 'created' || editing.ficha.draft.isNew) forget(editing.ficha.id);
			if (result === 'deleted') hiddenSlugs = new Set([...hiddenSlugs, editing.start.slug]);
		}
		editing = null;
		notify.success(
			result === 'created'
				? 'Producto creado.'
				: result === 'deleted'
					? 'Producto eliminado.'
					: 'Producto actualizado.'
		);
		scheduleReload();
	}

	async function createCatalog(name: string): Promise<string | null> {
		const known = new Set(raw?.categories.map((item) => item.slug));
		const problem = await createNewCategory(name);
		const created = raw?.categories.find((item) => !known.has(item.slug));
		if (problem === null && created) {
			module = created.slug;
			query = '';
		}
		return problem;
	}

	async function reorder(globalSlugs: string[]) {
		const previous = raw;
		if (raw !== null) {
			const order = new Map(globalSlugs.map((slug, index) => [slug, (index + 1) * 10]));
			raw = {
				...raw,
				families: raw.families.map((family) => ({
					...family,
					sort_order: order.get(family.slug) ?? family.sort_order
				}))
			};
		}
		try {
			// El orden local ya es el guardado: no hace falta volver a leer todo el catálogo.
			await reorderFamilies(db, globalSlugs);
		} catch (caught) {
			raw = previous;
			notify.error(humanError(caught, 'guardar el orden'));
		}
	}

	// ── Categorías ──────────────────────────────────────────────────────────────

	/** Ejecuta un cambio de categorías; devuelve el mensaje de error o `null` si salió bien. */
	async function categoryAction(action: () => Promise<void>, done: string): Promise<string | null> {
		try {
			await action();
			notify.success(done);
			return null;
		} catch (caught) {
			return caught instanceof CategoryError ? caught.message : humanError(caught, 'guardar la categoría');
		}
	}
	function putCategory(saved: AdminRaw['categories'][number]) {
		if (raw === null) return;
		raw = { ...raw, categories: raw.categories.map((item) => (item.id === saved.id ? saved : item)) };
	}
	const createNewCategory = (name: string) =>
		categoryAction(async () => {
			if (raw === null) return;
			const created = await createCategory(categoryDb, name, raw.categories);
			raw = { ...raw, categories: [...raw.categories, created] };
		}, 'Categoría creada.');
	const renameCategory = (id: string, name: string) =>
		categoryAction(async () => {
			putCategory(await updateCategory(categoryDb, id, { name: name.replace(/\s+/g, ' ').trim() }, 'cambiar el nombre'));
		}, 'Nombre guardado.');
	const showCategory = (id: string, active: boolean) =>
		categoryAction(async () => {
			putCategory(await updateCategory(categoryDb, id, { active }, active ? 'mostrar la categoría' : 'ocultar la categoría'));
		}, active ? 'La categoría ya se ve en la tienda.' : 'La categoría quedó oculta.');
	const moveCategoryBy = (id: string, delta: -1 | 1) =>
		categoryAction(async () => {
			if (raw === null) return;
			const sorted = sortedCategories(raw.categories);
			for (const change of moveCategory(sorted, sorted.findIndex((item) => item.id === id), delta))
				putCategory(await updateCategory(categoryDb, change.id, { sort_order: change.sort_order }, 'guardar el orden'));
		}, 'Orden guardado.');
	const removeCategory = (id: string) =>
		categoryAction(async () => {
			await deleteCategory(categoryDb, id);
			if (raw !== null) raw = { ...raw, categories: raw.categories.filter((item) => item.id !== id) };
		}, 'Categoría eliminada.');

	// ── Configuración (portada, entrega, contenido) ─────────────────────────────

	let settingsRequest = 0;
	async function preloadSettings() {
		const request = ++settingsRequest;
		try {
			const row = await loadSingleton(ops, 'site_settings');
			if (request !== settingsRequest) return;
			settingsRow = row;
		} catch {
			// «Cambiar portada» vuelve a intentarlo y avisa si falla.
		}
	}

	/** Abre una pantalla de configuración leyendo siempre la fila vigente. */
	async function openSettingsData(settings: boolean, availability: boolean) {
		const request = ++settingsRequest;
		opsError = null;
		if (settings) settingsRow = null;
		// Primero los textos y después los días de entrega, cada uno con su mensaje (como el original).
		let failing = 'No se pudo cargar la configuración';
		let action = 'leer la configuración';
		try {
			const s = settings ? await loadSingleton(ops, 'site_settings') : settingsRow;
			failing = 'No se pudieron cargar los días de entrega';
			action = 'leer los días de entrega';
			const a = availability ? await loadSingleton(ops, 'availability') : availabilityRow;
			if (request !== settingsRequest) return;
			settingsRow = s;
			availabilityRow = a;
		} catch (caught) {
			if (request !== settingsRequest) return;
			opsErrorTitle = failing;
			opsError = humanError(caught, action);
			opsErrorDetail = technicalDetail(caught);
		}
	}

	/** Vuelve a leer las filas sin desmontar la pantalla (para «Ver lo último y conservar mis cambios»). */
	async function refreshRows(settings: boolean, availability: boolean) {
		const s = settings ? await loadSingleton(ops, 'site_settings') : null;
		const a = availability ? await loadSingleton(ops, 'availability') : null;
		if (s) {
			settingsRow = s;
		}
		if (a) availabilityRow = a;
	}

	/** Antes de publicar Entrega: si otra persona cambió alguna de las dos filas, no se escribe nada. */
	async function precheckDelivery() {
		const [s, a] = await Promise.all([
			loadSingleton(ops, 'site_settings'),
			loadSingleton(ops, 'availability')
		]);
		if (s.updatedAt !== settingsRow?.updatedAt || a.updatedAt !== availabilityRow?.updatedAt)
			throw Object.assign(new Error('La configuración cambió desde que la abriste.'), {
				code: '40001'
			});
	}

	/** Guarda una fila única con control de versión y deja la copia local al día. */
	async function saveRow(
		table: SingletonTable,
		mutate: (data: Record<string, unknown>) => Record<string, unknown>
	) {
		const expected =
			table === 'site_settings' ? settingsRow?.updatedAt : availabilityRow?.updatedAt;
		const saved = await patchSingleton(ops, table, mutate, expected);
		if (table === 'site_settings') {
			settingsRow = saved;
		} else availabilityRow = saved;
	}

	// ── Reclamos ────────────────────────────────────────────────────────────────

	async function loadClaims(force = false) {
		if (complaintsLoading) return;
		if (!force && complaints !== null && Date.now() - complaintsLoadedAt < COMPLAINTS_FRESH_MS) return;
		complaintsLoading = true;
		try {
			complaints = await loadComplaints(ops);
			complaintsLoadedAt = Date.now();
			complaintsError = null;
		} catch (caught) {
			if (complaints === null) complaintsError = humanError(caught, 'leer los reclamos');
			else notify.error(humanError(caught, 'actualizar los reclamos'), { label: 'Reintentar', run: () => void loadClaims(true) });
		} finally {
			complaintsLoading = false;
		}
	}

	/** Devuelve el mensaje de error, o `null` si la respuesta quedó guardada. */
	async function saveClaim(id: string, response: string): Promise<string | null> {
		try {
			const saved = await saveComplaintResponse(ops, id, response);
			complaints = (complaints ?? []).map((item) => (item.id === id ? saved : item));
			notify.success('Respuesta guardada. Recuerda enviarla al cliente por correo.');
			return null;
		} catch (caught) {
			return humanError(caught, 'guardar la respuesta');
		}
	}

	// ── Auditoría y Actividad ───────────────────────────────────────────────────

	function familyNames() {
		return new Map((raw?.families ?? []).map((family) => [family.id, family.name]));
	}

	function rebuildAudit() {
		auditEntries = buildEntries(auditRows, {
			familyNames: familyNames(),
			currentUserId: userId,
			currentEmail: email
		});
	}

	async function loadAudit(force = false) {
		if (
			!force &&
			auditEntries !== null &&
			auditUpdatedAt !== null &&
			Date.now() - auditUpdatedAt.getTime() < AUDIT_FRESH_MS
		)
			return;
		if (auditRefreshing) return;
		auditRefreshing = true;
		auditError = null;
		try {
			const result = await loadAuditPage(ops);
			auditRows = result.rows;
			auditBefore = result.before;
			auditHasMore = result.hasMore;
			auditUpdatedAt = new Date();
			rebuildAudit();
		} catch (caught) {
			if (auditEntries === null) {
				auditError = humanError(caught, 'leer el historial');
				auditErrorDetail = technicalDetail(caught);
			} else
				notify.error(humanError(caught, 'actualizar el historial'), {
					label: 'Reintentar',
					run: () => void loadAudit(true)
				});
		} finally {
			auditRefreshing = false;
		}
	}

	async function loadMoreAudit() {
		if (auditLoadingMore || !auditHasMore) return;
		auditLoadingMore = true;
		try {
			const result = await loadAuditPage(ops, { before: auditBefore });
			auditRows = mergeAuditRows(auditRows, result.rows);
			auditBefore = result.before ?? auditBefore;
			auditHasMore = result.hasMore;
			rebuildAudit();
		} catch (caught) {
			notify.error(humanError(caught, 'cargar los cambios anteriores'));
		} finally {
			auditLoadingMore = false;
		}
	}

	async function loadStats(force = false) {
		if (
			!force &&
			analytics !== null &&
			analyticsUpdatedAt !== null &&
			Date.now() - analyticsUpdatedAt.getTime() < STATS_FRESH_MS
		)
			return;
		if (analyticsRefreshing) return;
		analyticsRefreshing = true;
		analyticsError = null;
		try {
			if (raw === null) await loadCatalog();
			analytics = await loadAnalytics(
				ops,
				new Map((raw?.families ?? []).map((family) => [family.slug, family.name])),
				new Date(),
				new Map((raw?.categories ?? []).map((item) => [item.slug, item.name]))
			);
			analyticsUpdatedAt = new Date();
		} catch (caught) {
			if (analytics === null) {
				analyticsError = humanError(caught, 'leer las métricas');
				analyticsErrorDetail = technicalDetail(caught);
			} else
				notify.error(humanError(caught, 'actualizar las métricas'), {
					label: 'Reintentar',
					run: () => void loadStats(true)
				});
		} finally {
			analyticsRefreshing = false;
		}
	}

	// ── Navegación ──────────────────────────────────────────────────────────────

	/** Entra en una vista y carga lo que necesita (como las rutas del original). */
	function go(next: View, push = true) {
		view = next;
		if (push) pushView(next);
		if (next === 'cart') void openSettingsData(false, true);
		else if (next === 'cart-advanced') void openSettingsData(true, true);
		else if (next === 'settings' || next === 'cover') void openSettingsData(true, false);
		else if (next === 'audit') {
			if (raw === null) void loadCatalog();
			void loadAudit();
		} else if (next === 'analytics') {
			if (raw === null) void loadCatalog();
			void loadStats();
		}
		else if (next === 'complaints') void loadClaims();
		else if (next === 'categories') void loadCatalog();
		else if (next === 'catalog') void loadCatalog();
	}

	async function select(section: SectionKey) {
		if (view === section) return;
		if (!(await confirmLeave())) return;
		go(section);
	}

	/** Enlaces directos del desarrollador (no aparecen en el menú). */
	function followHash() {
		if (!allowed) return;
		const hash = location.hash.toLowerCase();
		if (hash === '') return;
		history.replaceState(history.state, '', location.pathname + location.search);
		if (hash in hashViews) void select(hashViews[hash]);
		else if (hash === '#edicion-completa') fullEditor = true;
		else if (hash === '#contrasena') changingPassword = true;
		else if (hash === '#cerrar-sesion') void signOut();
	}
	$effect(() => {
		// Para el puntito del menú: cuántas hojas esperan respuesta.
		if (allowed) untrack(() => void loadClaims());
	});
	$effect(() => {
		if (allowed) untrack(followHash);
	});

	function confirmLeave(): Promise<boolean> {
		if (!unsaved.dirty) return Promise.resolve(true);
		leaveResolve?.(false);
		return new Promise((resolve) => (leaveResolve = resolve));
	}

	function answerLeave(ok: boolean) {
		const resolve = leaveResolve;
		leaveResolve = null;
		resolve?.(ok);
	}

	/**
	 * Botón atrás del teléfono (y del navegador): primero cierra el diálogo o editor abierto,
	 * después vuelve a la sección anterior; solo sale del panel desde la primera pantalla.
	 */
	let historyReady = false;
	/**
	 * Entrada que el propio panel acaba de añadir: `pushState` es asíncrono y, hasta que `page.state`
	 * la refleja, no se reacciona (evita bucles de navegación).
	 */
	let ownEntry: string | null = null;
	function pushView(next: View) {
		ownEntry = next;
		void pushState('', { adminView: next });
	}
	/** Se queda en la sección actual reponiendo la entrada que el botón atrás acaba de quitar. */
	function stayHere() {
		pushView(view);
	}
	$effect(() => {
		if (!allowed) {
			historyReady = false;
			return;
		}
		if (!historyReady) {
			historyReady = true;
			// Entrada de reserva debajo de la primera pantalla: atrás con un diálogo abierto en Catálogo
			// lo cierra en vez de salir del panel.
			void replaceState('', { adminView: untrack(() => view) });
			pushView(untrack(() => view));
		}
	});
	$effect(() => {
		const target = page.state.adminView as View | undefined;
		// Solo reacciona a los cambios del historial; lo demás se lee sin crear dependencias.
		untrack(() => {
			if (!allowed || !historyReady || target === undefined || !views.includes(target)) return;
			if (ownEntry !== null) {
				if (target === ownEntry) ownEntry = null;
				return;
			}
			if (modalOpen() || leaveResolve !== null) {
				// Se queda en esta sección: se repone la entrada y se cierra lo de encima.
				stayHere();
				if (leaveResolve !== null) answerLeave(false);
				else closeTopModal();
				return;
			}
			// Entrada de reserva de la misma sección: el siguiente atrás ya sale del panel.
			if (target === view) return;
			if (unsaved.dirty) {
				// Se queda y pregunta; si acepta salir, `go` añade la entrada de la sección elegida.
				stayHere();
				void confirmLeave().then((ok) => {
					if (ok) go(target);
				});
				return;
			}
			go(target, false);
		});
	});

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
					if (signingOut || phase === 'loading') return;
					if (allowed && unsaved.dirty) {
						// Sesión cerrada en otra pestaña o vencida: no se pierde lo escrito.
						relogin = { mode: 'login' };
						return;
					}
					if (allowed) notify.info('Tu sesión terminó. Vuelve a entrar para seguir.');
					resetData();
					phase = 'login';
					userId = null;
				} else if (event === 'SIGNED_IN') {
					if (relogin !== null) void resumeAfterRelogin(session);
					else if (session.user.id !== userId) void runCheck(session);
				}
			}, 0);
		});
		return () => {
			subscription.subscription.unsubscribe();
			clearTimeout(reloadTimer);
		};
	});

	beforeNavigate(({ willUnload, cancel, to }) => {
		if (willUnload || !unsaved.dirty || !to || to.url.pathname === location.pathname) return;
		cancel();
		void confirmLeave().then((ok) => {
			if (ok) {
				unsaved.clear();
				void goto(to.url);
			}
		});
	});
</script>

<svelte:window
	onhashchange={followHash}
	onbeforeunload={(event) => {
		if (unsaved.dirty) {
			event.preventDefault();
			event.returnValue = true;
		}
	}}
/>
<svelte:head><title>{pageTitle}</title></svelte:head>

{#if showLoader}
	<LoadingScreen ondone={() => (showLoader = false)} />
{/if}
{#if phase === 'loading' || phase === 'checking'}
	<!-- La carga se muestra arriba, encima de todo; si tarda más que el tope, queda un indicador simple. -->
	{#if !showLoader}
		<div class="flex min-h-screen items-center justify-center gap-3 bg-canvas text-body-lg text-ink" role="status">
			<Spinner /> Comprobando tu acceso…
		</div>
	{/if}
{:else if phase === 'login'}
	<LoginScreen {client} />
{:else if phase === 'error'}
	<ErrorCard
		title="No se pudo comprobar el acceso"
		message={errorMessage}
		detail={errorDetail}
		onretry={() => void recheck()}
		secondaryLabel="Cerrar sesión"
		onsecondary={() => void signOut()}
	/>
{:else if access.mode === 'denied'}
	<AccessDenied {email} onretry={() => void recheck()} onsignout={() => void signOut()} />
{:else if access.mode === 'enroll'}
	<TotpEnroll {client} onverified={() => void recheck()} onsignout={() => void signOut()} />
{:else if access.mode === 'challenge'}
	<TotpChallenge
		{client}
		factorId={access.factorId}
		onverified={() => void recheck()}
		onsignout={() => void signOut()}
	/>
{:else}
	<div class="ee ee-root">
	<AdminShell
		section={view}
		{view}
		pending={pendingComplaints}
		blocked={ficha !== null || editing !== null || relogin !== null}
		onselect={(section) => void select(section)}
		onhome={() => {
							module = tabs.find((tab) => tab.slug === 'materials')?.slug ?? tabs[0]?.slug ?? 'materials';
				query = '';
				catalogReset += 1;
		}}
		onadd={addProduct}
	>
		{#if view === 'catalog'}
			<CatalogSection
				{products}
				categories={tabs}
				error={products === null ? loadError : null}
				module={currentModule}
				{query}
				resetKey={catalogReset}
				onmodule={(value) => {
					module = value;
					query = '';
				}}
				onquery={(value) => (query = value)}
				onretry={() => void loadCatalog(true)}
				{fichas}
				{supabaseUrl}
				covered={ficha !== null || editing !== null || relogin !== null}
				onopen={(id) => void openFicha(id)}
				onadd={addProduct}
				onphotos={(files) => void addPhotos(files, true)}
				oncreatecatalog={createCatalog}
				onreorder={reorder}
			/>
		{:else if view === 'cart' || view === 'cover'}
			{@const row = view === 'cart' ? availabilityRow : settingsRow}
			{#if opsError !== null}
				<div class="module-header"><div><div class="kicker">{view === 'cart' ? 'Días, horarios y cierres' : 'Lo primero que ven tus clientes'}</div><h1 class="admin-section-title" tabindex="-1">{sectionTitles[view]}</h1></div></div>
				<div class="stack">
					<div class="block" role="alert" data-testid="ops-error">
						<h2>{opsErrorTitle}</h2>
						<p class="caption">{opsError}</p>
						<button type="button" class="lift full" onclick={() => void openSettingsData(view === 'cover', view === 'cart')}>Reintentar</button>
					</div>
				</div>
			{:else if row === null}
				<div class="module-header"><div><div class="kicker">{view === 'cart' ? 'Días, horarios y cierres' : 'Lo primero que ven tus clientes'}</div><h1 class="admin-section-title" tabindex="-1">{sectionTitles[view]}</h1></div></div>
				<div class="stack"><div class="block"><p class="caption" role="status">Cargando…</p></div></div>
			{:else if view === 'cart' && availabilityRow !== null}
				<DeliverySection
					availability={availabilityRow.data}
					onsave={(mutate) => saveRow('availability', mutate)}
					onrefresh={() => refreshRows(false, true)}
				/>
			{:else if settingsRow !== null}
				<CoverSection
					data={settingsRow.data}
					bucket={client.storage.from('catalog') as never}
					{supabaseUrl}
					onsave={(mutate) => saveRow('site_settings', mutate)}
				/>
			{/if}
		{:else if view === 'cart-advanced'}
			{#if opsError !== null}
				<div class="admin-page">
					<SectionIntro title={sectionTitles['cart-advanced']} />
					<ErrorCard
						title={opsErrorTitle}
						message={opsError}
						detail={opsErrorDetail}
						onretry={() => void openSettingsData(true, true)}
						fullPage={false}
					/>
				</div>
			{:else if settingsRow === null || availabilityRow === null}
				<div class="admin-page">
					<SectionIntro title={sectionTitles['cart-advanced']} />
					<div class="flex min-h-[300px] items-center justify-center"><Spinner size={36} /></div>
				</div>
			{:else}
				<CartSection
					settings={settingsRow.data}
					availability={availabilityRow.data}
					onsavesettings={(mutate) => saveRow('site_settings', mutate)}
					onsaveavailability={(mutate) => saveRow('availability', mutate)}
					onprecheck={precheckDelivery}
					onrefresh={() => refreshRows(true, true)}
				/>
			{/if}
		{:else if view === 'settings'}
			{#if opsError !== null}
				<div class="admin-page">
					<SectionIntro title={sectionTitles.settings} />
					<ErrorCard
						title="No se pudo cargar la configuración"
						message={opsError}
						detail={opsErrorDetail}
						onretry={() => void openSettingsData(true, false)}
						fullPage={false}
					/>
				</div>
			{:else if settingsRow === null}
				<div class="admin-page">
					<SectionIntro title={sectionTitles.settings} />
					<div class="flex min-h-[300px] items-center justify-center"><Spinner size={36} /></div>
				</div>
			{:else}
				<!-- Sin `{#key}`: tras publicar llega la fila nueva sin plegar secciones ni mover el scroll. -->
				<ContentSection
					data={settingsRow.data}
					onsave={(mutate) => saveRow('site_settings', mutate)}
					onrefresh={() => refreshRows(true, false)}
				/>
			{/if}
		{:else if view === 'analytics'}
			<ActivitySection summary={analytics} error={analyticsError} {products} onretry={() => void loadStats(true)} />
		{:else if view === 'complaints'}
			<ComplaintsSection {complaints} error={complaintsError} onretry={() => void loadClaims(true)} onsave={saveClaim} />
					{:else if view === 'categories'}
				<CategoriesSection
					categories={raw?.categories ?? null}
					counts={categoryCounts}
					{activeCounts}
					error={raw === null ? loadError : null}
					onretry={() => void loadCatalog(true)}
					oncreate={createNewCategory}
					onrename={renameCategory}
					onactive={showCategory}
					onmove={moveCategoryBy}
					ondelete={removeCategory}
				/>
			{:else if view === 'quotes'}
			<QuotesSection db={ops} {supabaseUrl} />
		{:else if view === 'audit'}
			<AuditSection
				entries={auditEntries}
				error={auditError}
				errorDetail={auditErrorDetail}
				refreshing={auditRefreshing}
				onrefresh={() => void loadAudit(true)}
				onmore={() => void loadMoreAudit()}
				hasMore={auditHasMore}
				loadingMore={auditLoadingMore}
				updatedAt={auditUpdatedAt}
			/>
		{/if}
	</AdminShell>
	{#if editing}
		{#key editing}
			<ProductEditor
				initial={editing.initial}
				start={editing.start}
				uploads={editing.uploads}
				{db}
				bucket={client.storage.from('catalog') as never}
				{supabaseUrl}
				categories={tabs}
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
				if (changed) notify.success('Contraseña actualizada.');
			}}
		/>
	{/if}
	</div>
	{#if ficha !== null}
		{#key ficha}
			<FichaEditor
				initial={ficha.value}
				greeting={ficha.greeting}
				{db}
				bucket={client.storage.from('catalog') as never}
				{supabaseUrl}
				categories={tabs}
				products={shownProducts}
				{fichas}
				slugs={raw?.families.map((family) => family.slug) ?? []}
				persistent={fichasPersist}
				onchange={keepFicha}
				onclose={() => (ficha = null)}
				onopen={(id) => void openFicha(id)}
				onadd={addProduct}
				oncreate={(value, greeting) => {
					void keepFicha(value);
					ficha = { value, greeting };
				}}
				onphotos={addPhotos}
				onpublished={published}
				ondiscard={discardFicha}
				ondeleted={(value) => {
					forget(value.id);
					ficha = null;
					hiddenSlugs = new Set([...hiddenSlugs, value.draft.slug]);
					notify.success('Producto eliminado.');
					scheduleReload();
				}}
				onfull={fullEditor ? openFull : undefined}
				onreload={reloadFicha}
			/>
		{/key}
	{/if}
	{#if relogin !== null}
		<!-- Sesión terminada con cambios sin guardar: se entra de nuevo sin salir del panel. -->
		<div
			class="fixed inset-0 z-[85] overflow-y-auto bg-canvas/95"
			role="dialog"
			aria-modal="true"
			aria-label="Vuelve a entrar"
			data-testid="admin-relogin"
			use:modal
		>
			<p
				class="mx-4 mt-6 max-w-[460px] sm:mx-auto rounded-card border border-border bg-pink-soft px-5 py-4 text-body-lg text-rose-deep"
				role="alert"
			>
				Tu sesión terminó. Vuelve a entrar con la misma cuenta: tus cambios sin guardar siguen aquí.
			</p>
			{#if relogin.mode === 'login'}
				<LoginScreen {client} />
			{:else}
				<TotpChallenge
					{client}
					factorId={relogin.factorId}
					onverified={() => {
						void client.auth.getSession().then(({ data }) => {
							if (data.session) void resumeAfterRelogin(data.session);
						});
					}}
					onsignout={() => void signOut()}
				/>
			{/if}
		</div>
	{/if}
{/if}

{#if leaveResolve !== null}
	<ConfirmDialog
		title={leaveCopy.title}
		message={leaveCopy.message}
		cancelLabel={leaveCopy.keep}
		confirmLabel={leaveCopy.discard}
		danger
		oncancel={() => answerLeave(false)}
		onconfirm={() => answerLeave(true)}
	/>
{/if}
<AdminNotice />
