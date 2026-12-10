export const dashboardUrl = '/api/admin/dashboard?view=panel';
const catalog = '/api/admin/catalog';
const settings = '/api/admin/settings?section=';

export function escape(value: unknown) {
  return String(value ?? '').replace(
    /[&<>"']/gu,
    (tag) =>
      ({
        '&': '&amp;',
        '<': '&lt;',
        '>': '&gt;',
        '"': '&quot;',
        "'": '&#39;',
      })[tag]!,
  );
}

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
  photo: 'M3 6h5l2-2h4l2 2h5v14H3zM15 13a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  eye: 'M2 12s4-6 10-6 10 6 10 6-4 6-10 6-10-6-10-6Zm13 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  trash: 'M4 7h16M9 7V4h6v3m3 0-1 13H7L6 7m4 3v7m4-7v7',
  up: 'm6 15 6-6 6 6',
  down: 'm6 9 6 6 6-6',
  pin: 'M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Zm-4 0a3 3 0 1 1-6 0 3 3 0 0 1 6 0Z',
  clock: 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0Zm-10-6v6l4 2',
  user: 'M16 7a4 4 0 1 1-8 0 4 4 0 0 1 8 0ZM4 21v-2a5 5 0 0 1 5-5h6a5 5 0 0 1 5 5v2Z',
  truck: 'M3 6h11v11H3zm11 4h4l3 3v4h-7M8 18a2 2 0 1 1-4 0m16 0a2 2 0 1 1-4 0',
} as const;
export function icon(name: keyof typeof paths, size = 19) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${paths[name]}"/></svg>`;
}
const nav = [
  ['Inicio', 'home', dashboardUrl],
  ['Catálogo', 'grid', catalog],
  ['Carrito', 'bag', settings + 'delivery'],
  ['Auditoría', 'history', settings + 'audit'],
] as const;

export type AdminSection = (typeof nav)[number][1];

function headingLink(
  label: string,
  symbol: keyof typeof paths,
  destination: string,
) {
  return `<a href="${escape(destination)}" aria-label="${label}" title="${label}">${icon(symbol)}</a>`;
}

export function adminNavigation(
  current: AdminSection,
  email?: string | null,
  protectedSession = true,
) {
  return `<a class="panel-skip" href="#contenido">Saltar al contenido</a>
  <header class="panel-top">
    <a class="panel-brand" href="${dashboardUrl}"><strong>Expresiones</strong><span>Administración</span></a>
    <div class="panel-top-actions">
      ${headingLink('Contenido de la web', 'settings', settings + 'settings')}
      ${headingLink('Días de entrega', 'calendar', settings + 'capacity')}
      ${headingLink('Actividad del catálogo', 'history', settings + 'audit')}
      <a class="panel-account" href="/admin/?view=cuenta" aria-label="Cuenta administrativa" title="Cuenta administrativa">${escape(email?.slice(0, 1).toUpperCase() || 'A')}</a>
    </div>
  </header>
  <aside class="panel-rail">
    <div class="panel-identity"><span aria-hidden="true">🌸</span><p><strong>Expresiones</strong><small>Modo administrador</small></p></div>
    <nav aria-label="Navegación administrativa">${nav.map(([label, symbol, url]) => `<a href="${escape(url)}"${symbol === current ? ' aria-current="page"' : ''}>${icon(symbol)} ${label}</a>`).join('')}</nav>
    ${protectedSession ? `<div class="panel-protected">${icon('shield')}<p><strong>Sesión protegida</strong>${email ? `<small>${escape(email)}</small>` : ''}</p></div>` : ''}
  </aside>`;
}
