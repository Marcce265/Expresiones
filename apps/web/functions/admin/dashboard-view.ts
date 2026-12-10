import { adminNavigation, escape, icon } from './admin-shell';

const catalog = '/api/admin/catalog';
const settings = '/api/admin/settings?section=';
const defaults = {
  description:
    'Administra el catálogo, el carrito, las entregas y el contenido de la tienda desde un solo lugar.',
  eyebrow: 'Portada pública',
  title: 'Encuentra lo que necesitas',
  subtitle:
    'Materiales, colores y acabados para crear detalles que expresan más.',
};
const fallback = '/admin/panel-hero.webp';
const shortcuts = [
  [
    'Catálogo',
    'grid',
    catalog,
    'Edita imágenes, textos, precios, stock y variantes.',
  ],
  [
    'Carrito y entrega',
    'bag',
    settings + 'delivery',
    'Configura formulario, ubicaciones, mapas y calendarios de entrega.',
  ],
  [
    'Días de entrega',
    'calendar',
    settings + 'capacity',
    'Ajusta fechas, horarios de recojo y capacidad.',
  ],
  [
    'Auditoría',
    'history',
    settings + 'audit',
    'Revisa los últimos cambios del panel.',
  ],
] as const;
export type Dashboard = {
  version: number;
  productCount: number;
  email?: string | null | undefined;
  cover: {
    [Key in keyof typeof defaults | 'image']?: string | null | undefined;
  };
};

function coverEditor(
  version: number,
  image: string,
  content: typeof defaults,
  open: boolean,
) {
  return `<dialog class="panel-cover-dialog" aria-labelledby="panel-cover-heading" data-cover-dialog${open ? ' data-show' : ''}>
    <div class="panel-dialog-heading"><h2 id="panel-cover-heading">Editar portada e inicio</h2>
    <button type="button" aria-label="Cerrar editor de portada" data-close-cover>${icon('close', 22)}</button></div>
    <p class="panel-description">Cambia la bienvenida del administrador y la portada que verán tus clientes.</p>
    <form method="post" action="/api/admin/dashboard" enctype="multipart/form-data" data-cover-form>
      <input type="hidden" name="version" value="${version}">
      <img class="panel-cover-preview" src="${escape(image)}" alt="Vista previa de la portada pública" data-fallback="${fallback}">
      <label class="panel-cover-file">Cambiar imagen de portada
        <input type="file" accept="image/jpeg,image/png,image/webp">
      </label>
      <p class="panel-selected-file" data-selected hidden>Imagen elegida: <span></span>
        <button type="button" data-clear-file>Quitar selección</button></p>
      <fieldset>
        <label class="panel-cover-field">Descripción del modo administrador<textarea name="description" maxlength="250" rows="2" required>${escape(content.description)}</textarea></label>
        <label class="panel-cover-field">Etiqueta de la portada pública<input name="eyebrow" value="${escape(content.eyebrow)}" maxlength="250" required></label>
        <label class="panel-cover-field">Título de la portada pública<input name="title" value="${escape(content.title)}" maxlength="250" required></label>
        <label class="panel-cover-field">Descripción de la portada pública<textarea name="subtitle" maxlength="250" rows="3" required>${escape(content.subtitle)}</textarea></label>
      </fieldset>
      <p class="panel-cover-error" role="alert" hidden></p><p role="status" hidden></p>
      <div class="panel-cover-actions">
        <button type="button" class="panel-outline" data-close-cover>Cancelar</button>
        <button type="submit" class="store-button">Guardar cambios</button>
      </div>
    </form>
  </dialog>`;
}
export function dashboardPage(
  model: Dashboard,
  cookies: string[],
  { saved = false, edit = false } = {},
) {
  const content = {
    description: model.cover.description || defaults.description,
    eyebrow: model.cover.eyebrow || defaults.eyebrow,
    title: model.cover.title || defaults.title,
    subtitle: model.cover.subtitle || defaults.subtitle,
  };
  const image = model.cover.image || fallback;
  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store, private',
    'Content-Security-Policy':
      "default-src 'none'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'; style-src 'self'; script-src 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self' blob:; font-src 'self'",
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Robots-Tag': 'noindex, nofollow',
  });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  const cards = shortcuts
    .map(([title, symbol, url, description]) => {
      const count = model.productCount;
      const countLabel =
        symbol === 'grid'
          ? `${count} ${count === 1 ? 'producto' : 'productos'}. `
          : '';
      return `<a href="${escape(url)}"><span class="panel-shortcut-icon">${icon(symbol, 22)}</span><span><strong>${title}</strong><small>${countLabel}${description}</small></span><span class="panel-shortcut-arrow">${icon('arrow', 17)}</span></a>`;
    })
    .join('');
  return new Response(
    `<!doctype html><html lang="es-PE"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Administración | Expresiones</title><link rel="stylesheet" href="/admin/panel.css"></head>
<body class="admin-panel">${adminNavigation('home', model.email)}
  <main class="panel-workspace" id="contenido" tabindex="-1"><div class="panel-content">
    <p class="panel-kicker">Administración de Expresiones</p>
    <h1>Modo administrador</h1><p class="panel-description">${escape(content.description)}</p>
    <form class="panel-search" role="search" aria-label="Buscar en el panel" action="${catalog}">
      <label for="panel-query" class="visually-hidden">¿Qué quieres editar?</label>${icon('search', 22)}
      <input id="panel-query" name="q" type="search" maxlength="160" placeholder="¿Qué quieres editar? Ej.: fecha, producto o portada">
      <button type="submit" aria-label="Buscar en el panel">${icon('arrow', 22)}</button>
    </form>
    <div class="panel-chips">
      <button type="button" data-open-cover>Editar portada</button>
      <a href="${catalog}">Buscar producto</a>
      <a href="${settings}capacity">Configurar fechas</a>
      <a href="${settings}delivery">Formulario del carrito</a>
    </div>
    <p role="status" data-panel-note${saved ? '' : ' hidden'}>${saved ? 'Portada actualizada.' : ''}</p>
    <section class="panel-hero" aria-labelledby="panel-hero-title">
      <div class="panel-hero-copy">
        <p class="panel-kicker">${escape(content.eyebrow)}</p><h2 id="panel-hero-title">${escape(content.title)}</h2>
        <p class="panel-description">${escape(content.subtitle)}</p>
        <button type="button" class="panel-outline" data-open-cover>${icon('edit', 17)} Editar portada</button>
      </div>
      <div class="panel-hero-image"><img src="${escape(image)}" alt="" data-fallback="${fallback}"><button type="button" aria-label="Cambiar imagen de portada" data-open-cover>${icon('edit', 22)}</button></div>
    </section>
    <section aria-labelledby="panel-shortcuts"><h2 id="panel-shortcuts" class="panel-shortcuts-title">Accesos rápidos</h2><div class="panel-shortcuts">${cards}</div></section>
  </div></main>
  ${coverEditor(model.version, image, content, edit)}
  <script type="module" src="/admin/imaging/panel.mjs"></script>
</body></html>`,
    { status: 200, headers },
  );
}
