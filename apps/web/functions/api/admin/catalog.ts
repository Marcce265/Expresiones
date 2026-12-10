import { z } from 'zod';
import type { CatalogContext } from '../../catalog-runtime';
import { adminImageResolver } from '../../admin/catalog-media';
import { authorizeAdmin } from './session';
import {
  blankVariant,
  initialDraft,
  readDraft,
  slug,
  snapshotSchema,
  validateDraft,
  type Draft,
  type Snapshot,
} from '../../admin/catalog-fields';
import {
  alert,
  catalogLink,
  dashboard,
  editor,
  moduleList,
  page,
} from '../../admin/catalog-view';

type Rpc = NonNullable<Awaited<ReturnType<typeof authorizeAdmin>>['rpc']>;
const orderActions = ['first', 'up', 'down', 'last'];
const stateActions = ['hide', 'restore', 'delete'];
const editorActions =
  /^(?:save|add-variant|(?:remove|toggle|up|down)-variant\.\d{1,3}|move-variant\.\d{1,3}\.\d{1,3}|(?:add|remove)-tier\.(?:family|\d+)(?:\.\d+)?)$/u;
const conflict =
  'Otra sesión cambió el catálogo. Abre la versión actual en otra pestaña y compara antes de guardar.';
const notices = {
  saved: 'Producto guardado.',
  reordered: 'Orden guardado.',
  hidden: 'Producto oculto.',
  restored: 'Producto restaurado.',
  deleted: 'Producto eliminado.',
} as const;

function view(rpc: Rpc, supabaseOrigin?: string) {
  const resolve = adminImageResolver(supabaseOrigin);
  return async (id: string | null) => {
    const result = await rpc('admin_get_catalog_v1', { family_slug: id });
    if (!result.ok) throw new Error();
    const snapshot = snapshotSchema.parse(await result.json());
    for (const item of snapshot.items) item.image = resolve(item.image);
    if (snapshot.editor) {
      snapshot.editor.image = resolve(snapshot.editor.image);
      for (const variant of snapshot.editor.variants)
        variant.image = resolve(variant.image);
    }
    return snapshot;
  };
}
type Read = ReturnType<typeof view>;

function fail(message: string, status: number, cookies: string[] = []) {
  return page(
    '<h1>Catálogo administrativo</h1>' + alert(message),
    status,
    cookies,
  );
}

function moduleId(snapshot: Snapshot, requested: string | null) {
  return (
    moduleList(snapshot).find(({ id }) => id === requested)?.id ??
    moduleList(snapshot)[0]?.id ??
    ''
  );
}

function redirect(location: string, cookies: string[]) {
  const headers = new Headers({
    Location: location,
    'Cache-Control': 'no-store, private',
  });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(null, { status: 303, headers });
}

export async function readForm(request: Request, limit = 1024 * 1024) {
  if (
    !request.headers
      .get('content-type')
      ?.toLowerCase()
      .startsWith('application/x-www-form-urlencoded') ||
    Number(request.headers.get('content-length')) > limit ||
    !request.body
  )
    return null;
  const decoder = new TextDecoder('utf-8', { fatal: true });
  const reader = request.body.getReader();
  let bytes = 0;
  let form = '';
  try {
    for (;;) {
      const chunk = await reader.read();
      if (chunk.done) return new URLSearchParams(form + decoder.decode());
      bytes += chunk.value.byteLength;
      if (bytes > limit) {
        await reader.cancel();
        return null;
      }
      form += decoder.decode(chunk.value, { stream: true });
    }
  } catch {
    return null;
  } finally {
    reader.releaseLock();
  }
}

const messages: Record<string, [number, string]> = {
  '40001': [409, conflict],
  '23505': [
    422,
    'El identificador, el SKU o la cantidad mínima ya está en uso. Revisa los campos.',
  ],
  '22023': [422, 'Revisa los datos y la confirmación antes de guardar.'],
  '23514': [422, 'Uno de los valores está fuera del rango permitido.'],
  '22003': [422, 'Uno de los valores numéricos está fuera de rango.'],
  P0002: [404, 'La familia ya no existe.'],
  '42501': [403, 'Tu sesión administrativa ya no tiene acceso.'],
};

async function rejected(result: Response) {
  const detail = z
    .object({ code: z.string() })
    .safeParse(await result.json().catch(() => null));
  return (
    (detail.success ? messages[detail.data.code] : undefined) ??
    ([
      503,
      'Supabase no confirmó el guardado. Recarga la versión guardada antes de reintentar.',
    ] as const)
  );
}

function changeDraft(draft: Draft, action: string) {
  if (action === 'add-variant') {
    if (draft.variants.length < 1000) draft.variants.push(blankVariant());
    return true;
  }
  const [kind, destination, index] = action.split('.');
  const from = Number(destination);
  const variant = draft.variants[from];
  if (kind === 'remove-variant') {
    if (!variant) return false;
    draft.variants.splice(from, 1);
    return true;
  }
  if (kind === 'toggle-variant') {
    if (!variant) return false;
    variant.values['isActive'] =
      variant.values['isActive'] === 'true' ? 'false' : 'true';
    return true;
  }
  if (
    kind === 'up-variant' ||
    kind === 'down-variant' ||
    kind === 'move-variant'
  ) {
    const to =
      kind === 'move-variant'
        ? Number(index)
        : from + (kind === 'up-variant' ? -1 : 1);
    if (!variant || !draft.variants[to] || from === to) return false;
    draft.variants.splice(from, 1);
    draft.variants.splice(to, 0, variant);
    return true;
  }
  const tiers =
    destination === 'family'
      ? draft.tiers
      : draft.variants[Number(destination)]?.tiers;
  if (!tiers) return false;
  if (kind === 'add-tier' && tiers.length < 1000) tiers.push({});
  else if (kind === 'remove-tier' && tiers[Number(index)])
    tiers.splice(Number(index), 1);
  else return false;
  return true;
}

export function reorderedIds(
  snapshot: Snapshot,
  category: string,
  id: string,
  action: string,
) {
  const all = snapshot.items.filter((entry) => entry.category === category);
  const visible = all.filter((entry) => !entry.merged).map((entry) => entry.id);
  const from = visible.indexOf(id);
  if (from < 0) return null;
  const to = {
    first: 0,
    up: from - 1,
    down: from + 1,
    last: visible.length - 1,
  }[action];
  if (to === undefined || to < 0 || to >= visible.length || to === from)
    return null;
  visible.splice(from, 1);
  visible.splice(to, 0, id);
  let visibleIndex = 0;
  return all.map((entry) =>
    entry.merged ? entry.id : visible[visibleIndex++]!,
  );
}

async function processEditor(
  rpc: Rpc,
  read: Read,
  cookies: string[],
  form: URLSearchParams,
  action: string,
  version: number,
) {
  const reference = form.get('reference') || '';
  if (reference && !slug.safeParse(reference).success)
    return fail('Identificador incorrecto.', 400, cookies);
  const snapshot = await read(reference || null);
  let draft: Draft;
  try {
    draft = readDraft(form);
  } catch {
    return fail('El borrador supera el límite del formulario.', 413, cookies);
  }
  const render = (message = '', status = 200) =>
    page(
      editor(snapshot, draft, reference, version, message, true),
      status,
      cookies,
      true,
    );
  if (action !== 'save')
    return changeDraft(draft, action)
      ? render()
      : render('No se pudo cambiar esa fila del borrador.', 400);
  const payload = validateDraft(draft);
  if ('message' in payload) return render(payload.message, 422);
  if (snapshot.version !== version) return render(conflict, 409);
  const result = await rpc('admin_edit_catalog_v1', {
    expected_version: version,
    previous_slug: reference || null,
    payload: payload.family,
  });
  if (!result.ok) {
    const [status, message] = await rejected(result);
    return render(message, status);
  }
  return redirect(
    catalogLink({ edit: payload.family.id, notice: 'saved' }),
    cookies,
  );
}

async function post(rpc: Rpc, read: Read, cookies: string[], request: Request) {
  const form = await readForm(request);
  const rawVersion = form?.get('version');
  const version = Number(rawVersion);
  if (
    !form ||
    !rawVersion ||
    !/^\d+$/u.test(rawVersion) ||
    !Number.isSafeInteger(version)
  )
    return fail('El formulario administrativo es inválido.', 400, cookies);
  const action = form.get('action') ?? '';
  if (editorActions.test(action))
    return processEditor(rpc, read, cookies, form, action, version);

  const id = slug.safeParse(form.get('id'));
  if (!id.success) return fail('Identificador incorrecto.', 400, cookies);
  if (stateActions.includes(action)) {
    const result = await rpc('admin_change_catalog_state_v1', {
      expected_version: version,
      family_slug: id.data,
      operation: action,
      confirmation: form.get('confirmation'),
    });
    if (!result.ok) {
      const [status, message] = await rejected(result);
      const current = await read(id.data);
      return page(
        editor(
          current,
          initialDraft(current.editor, moduleId(current, null)),
          id.data,
          version,
          message,
          true,
        ),
        status,
        cookies,
        true,
      );
    }
    const next =
      action === 'delete'
        ? { category: form.get('category') ?? '', notice: 'deleted' }
        : { edit: id.data, notice: action === 'hide' ? 'hidden' : 'restored' };
    return redirect(catalogLink(next as Record<string, string>), cookies);
  }

  if (orderActions.includes(action)) {
    const current = await read(null);
    const category = form.get('category') ?? '';
    const render = (message: string, status: number) =>
      page(
        dashboard(current, category, '', 'all', true, message),
        status,
        cookies,
      );
    if (version !== current.version) return render(conflict, 409);
    const items = reorderedIds(current, category, id.data, action);
    if (!items) return render('Ese movimiento no está disponible.', 422);
    const response = await rpc('admin_set_family_order_v1', {
      expected_version: version,
      category_slug: category,
      family_slugs: items,
    });
    if (!response.ok) {
      const [status, message] = await rejected(response);
      return render(message, status);
    }
    return redirect(
      catalogLink({ category, view: 'order', notice: 'reordered' }),
      cookies,
    );
  }
  return fail('Acción administrativa inválida.', 400, cookies);
}

async function get(read: Read, cookies: string[], url: URL) {
  const id = url.searchParams.get('edit');
  if (id !== null && !slug.safeParse(id).success)
    return fail('Identificador incorrecto.', 400, cookies);
  const snapshot = await read(id);
  const category = moduleId(snapshot, url.searchParams.get('category'));
  const requestedNotice = url.searchParams.get('notice') ?? '';
  const message = Object.hasOwn(notices, requestedNotice)
    ? notices[requestedNotice as keyof typeof notices]
    : '';
  if (id && !snapshot.editor)
    return fail('El producto no existe.', 404, cookies);
  const mode = url.searchParams.get('view');
  if (id || mode === 'new')
    return page(
      editor(
        snapshot,
        initialDraft(snapshot.editor, category),
        id ?? '',
        snapshot.version,
        message,
        false,
      ),
      200,
      cookies,
      true,
    );
  const requested = url.searchParams.get('status');
  const status =
    requested === 'active' || requested === 'inactive' ? requested : 'all';
  return page(
    dashboard(
      snapshot,
      category,
      (url.searchParams.get('q') ?? '').slice(0, 160),
      status,
      mode === 'order',
      message,
    ),
    200,
    cookies,
  );
}

async function handle(context: CatalogContext, write: boolean) {
  const { request } = context;
  const url = new URL(request.url);
  if (
    (write && request.headers.get('origin') !== url.origin) ||
    request.headers.get('sec-fetch-site') === 'cross-site'
  )
    return fail('Origen no autorizado.', 403);
  try {
    const auth = await authorizeAdmin(context);
    if (!auth.rpc) {
      const status = auth.status ?? 403;
      return fail(
        status === 503
          ? 'El acceso está temporalmente indisponible.'
          : 'Entra al panel y verifica tu identidad para acceder al catálogo.',
        status,
        auth.cookies,
      );
    }
    const read = view(auth.rpc, context.env.CATALOG_SUPABASE_URL);
    return write
      ? await post(auth.rpc, read, auth.cookies, request)
      : await get(read, auth.cookies, url);
  } catch {
    return fail('El catálogo está temporalmente indisponible.', 503);
  }
}

export const onRequestGet = (context: CatalogContext) => handle(context, false);
export const onRequestPost = (context: CatalogContext) => handle(context, true);
