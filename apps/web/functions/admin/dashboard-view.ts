import { escape } from './catalog-view';

const dashboardUrl = '/api/admin/dashboard?view=panel';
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
const paths = {
  home: 'M3 10.5 12 3l9 7.5M5 9.5V21h5v-6h4v6h5V9.5',
  grid: 'M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z',
  bag: 'M5 8h14l1 13H4zM9 10V6a3 3 0 0 1 6 0v4',
  history: 'M3 12a9 9 0 1 1 2.6 6.4M3 7v5h5m4-5v5l3 2',
  search: 'M17 10.5a6.5 6.5 0 1 1-13 0 6.5 6.5 0 0 1 13 0Zm-2 5 5 5',
  calendar: 'M4 5h16v15H4zM4 9h16M8 3v4m8-4v4m-8 6h1m3 0h1m3 0h1m-9 3h1m3 0h1',
  settings:
    'M12 9a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm-2-6h4l.7 2.4 1.9 1.1L19 6l2 3.5-1.8 1.8v2L21 15l-2 3.5-2.4-.5-1.9 1.1L14 21h-4l-.7-2.4-1.9-1.1L5 18l-2-3.5 1.8-1.8v-2L3 9l2-3.5 2.4.5 1.9-1.1L10 3Z',
  edit: 'm4 16 11-11 4 4L8 20H4Zm9-9 4 4m0-8 1-1 4 4-1 1',
  arrow: 'M4 12h15m-6-6 6 6-6 6',
  shield: 'M12 22s7-3 7-10V5l-7-3-7 3v7c0 7 7 10 7 10Z',
  close: 'm6 6 12 12M6 18 18 6',
} as const;
function icon(name: keyof typeof paths, size = 19) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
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
    settings + 'checkout',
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
const nav = [
  ['Inicio', 'home', dashboardUrl],
  ['Catálogo', 'grid', catalog],
  ['Carrito', 'bag', settings + 'checkout'],
  ['Auditoría', 'history', settings + 'audit'],
] as const;
export type Dashboard = {
  version: number;
  productCount: number;
  email?: string | null | undefined;
  cover: {
    [Key in keyof typeof defaults | 'image']?: string | null | undefined;
  };
};

function headingLink(
  label: string,
  symbol: keyof typeof paths,
  destination: string,
) {
  return `<a href="${escape(destination)}" aria-label="${label}" title="${label}">${icon(symbol)}</a>`;
}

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
<body class="admin-panel"><a class="panel-skip" href="#contenido">Saltar al contenido</a>
  <header class="panel-top">
    <a class="panel-brand" href="${dashboardUrl}"><strong>Expresiones</strong><span>Administración</span></a>
    <div class="panel-top-actions">
      ${headingLink('Contenido de la web', 'settings', settings + 'settings')}
      ${headingLink('Días de entrega', 'calendar', settings + 'capacity')}
      ${headingLink('Actividad del catálogo', 'history', settings + 'audit')}
      <a class="panel-account" href="/admin/?view=cuenta" aria-label="Cuenta administrativa" title="Cuenta administrativa">${escape(model.email?.slice(0, 1).toUpperCase() || 'A')}</a>
    </div>
  </header>
  <aside class="panel-rail">
    <div class="panel-identity"><span aria-hidden="true">🌸</span><p><strong>Expresiones</strong><small>Modo administrador</small></p></div>
    <nav aria-label="Navegación administrativa">${nav.map(([label, symbol, url]) => `<a href="${escape(url)}"${symbol === 'home' ? ' aria-current="page"' : ''}>${icon(symbol)} ${label}</a>`).join('')}</nav>
    <div class="panel-protected">${icon('shield')}<p><strong>Sesión protegida</strong>${model.email ? `<small>${escape(model.email)}</small>` : ''}</p></div>
  </aside>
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
      <a href="${settings}checkout">Formulario del carrito</a>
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
