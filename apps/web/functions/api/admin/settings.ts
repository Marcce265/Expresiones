import { alert, page } from '../../admin/catalog-view';
import {
  auditRows,
  blankException,
  blankSwitch,
  documentFor,
  deliveryDocuments,
  readDraft,
  savedDraft,
  settingsSnapshot,
  type Draft,
  type Section,
} from '../../admin/settings-fields';
import {
  auditView,
  navigation,
  sections,
  settingsEditor,
  settingsLink,
} from '../../admin/settings-view';
import type { CatalogContext } from '../../catalog-runtime';
import { readForm } from './catalog';
import { authorizeAdmin } from './session';

const unavailable =
  'No se pudo conectar con Supabase. Puedes reintentar con los datos ingresados.';
const conflict =
  'El escaparate cambió en otra sesión. Abre una versión actual en otra pestaña y compara los cambios.';
type Reply = (message?: string, status?: number) => Response;

function revision(raw: string | null) {
  const value = Number(raw);
  return raw && /^\d+$/u.test(raw) && Number.isSafeInteger(value) && value > 0
    ? value
    : null;
}

function draftAction(section: Section, draft: Draft, action: string) {
  if (section === 'settings') return false;
  if (action === 'add') {
    if (
      (section === 'checkout' || section === 'delivery') &&
      draft.fields.length < 40
    )
      draft.fields.push(blankSwitch());
    else if (section === 'capacity' && draft.exceptions.length < 365)
      draft.exceptions.push(blankException());
    else return false;
    return true;
  }
  const operation = /^(remove|up|down)\.(\d{1,3})$/u.exec(action);
  if (!operation) return false;
  const index = Number(operation[2]);
  const rows =
    section === 'checkout' || section === 'delivery'
      ? draft.fields
      : draft.exceptions;
  if (!rows[index]) return false;
  if (operation[1] === 'remove') {
    rows.splice(index, 1);
    return true;
  }
  if (section !== 'checkout' && section !== 'delivery') return false;
  const target = index + (operation[1] === 'up' ? -1 : 1);
  const item = draft.fields[index],
    adjacent = draft.fields[target];
  if (!item || !adjacent) return false;
  draft.fields[index] = adjacent;
  draft.fields[target] = item;
  return true;
}

async function rejected(response: Response, render: Reply) {
  const detail = (await response.json().catch(() => null)) as {
    code?: string;
    message?: string;
  } | null;
  if (detail?.code === '40001') return render(conflict, 409);
  if (detail?.code === '42501')
    return render('Tu sesión administrativa ya no tiene acceso.', 403);
  if (detail?.code === '22023')
    return render(
      detail.message?.slice(0, 250) || 'Revisa los datos antes de publicar.',
      422,
    );
  return render(unavailable, 503);
}

async function handle(context: CatalogContext, post: boolean) {
  const { request } = context;
  const url = new URL(request.url);
  const name = url.searchParams.get('section') ?? 'settings';
  const section = Object.hasOwn(sections, name) ? (name as Section) : null;
  const active =
    section === 'audit' ? 'history' : section === 'settings' ? 'home' : 'bag';
  let cookies: string[] = [];
  const fail = (message: string, status: number) =>
    page(
      (section ? navigation(section) : '<h1>Configuración</h1>') +
        alert(message),
      status,
      cookies,
      false,
      false,
      'Configuración',
      active,
    );
  if (
    (post && request.headers.get('origin') !== url.origin) ||
    request.headers.get('sec-fetch-site') === 'cross-site'
  )
    return fail('Origen no autorizado.', 403);

  try {
    const auth = await authorizeAdmin(context);
    cookies = auth.cookies;
    if (!auth.rpc)
      return fail(
        auth.status === 503
          ? unavailable
          : 'Entra al panel y verifica tu identidad.',
        auth.status ?? 403,
      );
    if (!section) return fail('Esta sección no existe.', 404);
    const { rpc } = auth;
    if (section === 'audit') {
      if (post) return fail('La auditoría solo se puede consultar.', 405);
      const raw = url.searchParams.get('before');
      const before = revision(raw);
      if (raw !== null && !before)
        return fail('Página de auditoría inválida.', 400);
      const response = await rpc('admin_list_audit_v1', { before_id: before });
      if (!response.ok)
        return rejected(response, (message = unavailable, status = 503) =>
          fail(message, status),
        );
      return page(
        auditView(auditRows.parse(await response.json()), before ?? undefined),
        200,
        cookies,
        false,
        false,
        sections.audit,
        active,
      );
    }

    const target = section === 'capacity' ? 'capacity' : 'settings';
    const [response, schedule] = await Promise.all([
      rpc('admin_get_storefront_document_v1', { target }),
      section === 'delivery'
        ? rpc('admin_get_storefront_document_v1', { target: 'capacity' })
        : null,
    ]);
    if (!response.ok)
      return rejected(response, (message = unavailable, status = 503) =>
        fail(message, status),
      );
    const { version, data, images } = settingsSnapshot.parse(
      await response.json(),
    );
    const draft = savedDraft(data);
    if (schedule) {
      if (!schedule.ok)
        return rejected(schedule, (message = unavailable, status = 503) =>
          fail(message, status),
        );
      const stored = settingsSnapshot.parse(await schedule.json());
      if (stored.version !== version) return fail(conflict, 409);
      const current = savedDraft(stored.data);
      draft.slots = current.slots;
      draft.weekdays = current.weekdays;
      draft.weekdaySlots = current.weekdaySlots;
    }
    const render = (rev: number, dirty: boolean, message = '', status = 200) =>
      page(
        settingsEditor(section, draft, images, rev, message, dirty, status),
        status,
        cookies,
        true,
        false,
        sections[section],
        active,
        section === 'delivery',
      );
    if (!post)
      return render(
        version,
        false,
        url.searchParams.get('saved') === '1' ? 'Cambios publicados.' : '',
      );
    const form = await readForm(request, 192 * 1024);
    const submitted = revision(form?.get('version') ?? null);
    if (!form || !submitted)
      return fail('El formulario administrativo es inválido.', 400);
    const retry: Reply = (message = '', status = 200) =>
      render(submitted, true, message, status);
    try {
      readDraft(form, section, draft);
      const action = form.get('action');
      if (action !== 'save')
        return action && draftAction(section, draft, action)
          ? retry()
          : retry('La acción del formulario no es válida.', 400);
      if (submitted !== version) return retry(conflict, 409);
      const result = await (
        section === 'delivery'
          ? rpc('admin_save_delivery_v1', {
              expected_version: submitted,
              ...deliveryDocuments(draft),
            })
          : rpc('admin_save_storefront_document_v1', {
              target,
              expected_version: submitted,
              payload: documentFor(section, draft),
            })
      ).catch(() => null);
      if (!result) return retry(unavailable, 503);
      if (!result.ok) return rejected(result, retry);
      const headers = new Headers({
        Location: settingsLink(section, { saved: '1' }),
        'Cache-Control': 'no-store, private',
      });
      for (const cookie of cookies) headers.append('Set-Cookie', cookie);
      return new Response(null, { status: 303, headers });
    } catch (error) {
      if (error instanceof RangeError) return retry(error.message, 422);
      return retry(unavailable, 503);
    }
  } catch {
    return fail(unavailable, 503);
  }
}

export const onRequestGet = (context: CatalogContext) => handle(context, false);
export const onRequestPost = (context: CatalogContext) => handle(context, true);
