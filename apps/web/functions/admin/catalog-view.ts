import {
  adminNavigation,
  escape,
  icon,
  type AdminSection,
} from './admin-shell';
export { escape } from './admin-shell';
import { normalizeSearchText } from '../../src/lib/domain/search';
import {
  categories,
  states,
  type Draft,
  type Snapshot,
} from './catalog-fields';

export const catalogPath = '/api/admin/catalog';
const soles = new Intl.NumberFormat('es-PE', {
  style: 'currency',
  currency: 'PEN',
});
type Values = Draft['values'];

export function catalogLink(values: Record<string, string> = {}) {
  const query = new URLSearchParams(values).toString();
  return catalogPath + (query ? '?' + query : '');
}

const style = `
:root{font:15px/1.5 var(--body,system-ui),sans-serif;color:var(--ink,#292123);background:var(--canvas,#faf5f5)}
*{box-sizing:border-box}body{margin:0}a{color:#8f2949}button,select,input,textarea{font:inherit}
a:focus-visible,button:focus-visible,input:focus-visible,select:focus-visible,textarea:focus-visible{outline:3px solid #8f2949;outline-offset:3px}
.function-content{max-width:76rem;margin:auto;padding-block:0 2rem}
.function-content :is(h1,h2,p){margin:0 0 .8rem}.function-content h1{font:500 clamp(1.4rem,2.5vw,1.68rem)/1.2 var(--display,Georgia);overflow-wrap:anywhere}
.function-content nav,form.filters,.actions,.checks{display:flex;flex-wrap:wrap;align-items:center;gap:.65rem}
.function-content nav{margin-block:1rem}.function-content nav a,.button,button{display:inline-flex;min-height:44px;align-items:center;justify-content:center;border:1px solid #bda5ad;border-radius:.55rem;background:#fff;color:#79203c;padding:.45rem .8rem;text-decoration:none;cursor:pointer}
.function-content nav a[aria-current=page],.primary{background:#8a2848;color:#fff;border-color:#8a2848}button:disabled{opacity:.54;cursor:auto}
.filters{margin-top:1rem;padding:1rem;background:white;border:1px solid #e3d4d8;border-radius:.8rem}.filters label:first-child{flex:1;min-width:min(100%,12rem)}
label{display:grid;gap:.25rem;font-weight:600}input,textarea,select{width:100%;min-width:0;min-height:44px;border:1px solid #ad939b;border-radius:.45rem;background:white;color:inherit;padding:.45rem}.checks label{display:flex;align-items:center;gap:.35rem}input[type=checkbox]{width:1.3rem;min-height:auto;height:1.3rem}
textarea{min-height:6rem;resize:vertical}.note{color:#604d54;font-size:.9rem}.danger{color:#8a1f30}.message{padding:.75rem;border-left:4px solid #8a2848;background:#fff;margin-bottom:1rem}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,13rem),1fr));gap:1rem}
fieldset{margin:1rem 0 0;padding:1rem;min-width:0;border:1px solid #e3d4d8;border-radius:.8rem;background:#fff}legend{font-weight:750;padding-inline:.5rem}.row{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(100%,12rem),1fr));gap:.7rem;align-items:end;padding:.6rem 0}
table{width:100%;border-collapse:collapse;background:#fff}caption{text-align:left;margin-block:1rem .5rem}th,td{padding:.7rem;text-align:left;border-bottom:1px solid #e3d4d8;overflow-wrap:anywhere}tbody th{font-weight:650}
.table{overflow:auto;max-width:100%;margin-top:1rem}.table table{min-width:40rem}td>form{margin:0}
@media(max-width:42rem){
.table{overflow:visible}.table table{display:block;min-width:0;background:none}.table caption{display:block}
.table thead{position:absolute;inline-size:1px;block-size:1px;overflow:hidden;clip-path:inset(50%)}
.table tbody{display:block}.table tbody tr{display:grid;grid-template-columns:1fr 1fr;gap:.35rem .7rem;padding:.75rem;margin-block-end:.6rem;background:#fff;border:1px solid #e3d4d8;border-radius:.65rem}
.table tbody :is(th,td){padding:0;border:0}.table tbody :is(th,td:last-child){grid-column:1/-1}
.audit-table tbody td:nth-child(4){grid-column:1/-1}
}
.image-form{max-width:34rem}.image-form button{margin-top:.35rem}.admin-image-preview{display:block;max-width:100%;height:auto;max-height:20rem;object-fit:contain;object-position:left center}.editor-actions{margin-block:1rem}.variant{margin-bottom:1rem}details>summary{cursor:pointer;min-height:44px;padding:.5rem 0}.wide{grid-column:1/-1}
small{display:block;color:#604d54;overflow-wrap:anywhere}code{overflow-wrap:anywhere}
`;

const warning = `
const form=document.querySelector('form[data-editor]');
if(form){
 let dirty=form.hasAttribute('data-dirty');
 form.addEventListener('input',()=>{dirty=true});
 form.addEventListener('submit',()=>{dirty=false});
 addEventListener('beforeunload',event=>{if(dirty){event.preventDefault();event.returnValue=''}});
 const alert=document.querySelector('[role=alert]');
 alert?.focus();
}
`;

export function page(
  content: string,
  status: number,
  cookies: string[],
  editor = false,
  images = false,
  title = 'Catálogo administrativo',
  section: AdminSection = 'grid',
  map = false,
) {
  const nonce = crypto.randomUUID();
  const headers = new Headers({
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'no-store, private',
    'Content-Security-Policy':
      "default-src 'none'; base-uri 'self'; frame-ancestors 'none'; frame-src " +
      (map ? 'https://www.openstreetmap.org' : "'none'") +
      "; object-src 'none'; form-action 'self'; style-src 'nonce-" +
      nonce +
      "' 'self'; font-src 'self'; script-src 'nonce-" +
      nonce +
      "'" +
      (images
        ? " 'self' 'wasm-unsafe-eval'; connect-src 'self'; img-src 'self' blob:"
        : "; img-src 'self'"),
    'X-Content-Type-Options': 'nosniff',
    'Referrer-Policy': 'same-origin',
    'X-Robots-Tag': 'noindex, nofollow',
  });
  for (const cookie of cookies) headers.append('Set-Cookie', cookie);
  return new Response(
    `<!doctype html><html lang="es-PE"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>${escape(title)} | Expresiones</title>
<style nonce="${nonce}">${style}</style><link rel="stylesheet" href="/admin/panel.css"></head><body class="admin-panel">
${adminNavigation(section, null, status < 400)}
<div class="panel-workspace"><main class="function-content" id="contenido" tabindex="-1">${content}</main></div>${editor ? `<script nonce="${nonce}">${warning}</script>` : ''}
${editor ? `<script type="module" nonce="${nonce}" src="/admin/imaging/editors.mjs"></script>` : ''}
${images ? '<script type="module" src="/admin/imaging/controller.mjs"></script>' : ''}</body></html>`,
    { status, headers },
  );
}

export function alert(message: string) {
  return message
    ? `<p class="message" role="alert" tabindex="-1">${escape(message)}</p>`
    : '';
}

export function hidden(name: string, value: unknown) {
  return `<input type="hidden" name="${name}" value="${escape(value)}">`;
}

export function button(
  label: string,
  action: string,
  { primary = false, disabled = false, formNoValidate = false } = {},
) {
  return `<button name="action" value="${action}"${primary ? ' class="primary"' : ''}${disabled ? ' disabled' : ''}${formNoValidate ? ' formnovalidate' : ''}>${label}</button>`;
}

export function input(
  name: string,
  label: string,
  value: string | undefined,
  extra = '',
) {
  return `<label>${label}<input name="${name}" value="${escape(value)}" ${extra}></label>`;
}

function check(name: string, label: string, value: string | undefined) {
  return `<label><input type="checkbox" name="${name}" value="true"${value === 'true' ? ' checked' : ''}>${label}</label>`;
}

export function area(name: string, label: string, value: string | undefined) {
  return `<label>${label}<textarea name="${name}">${escape(value)}</textarea></label>`;
}

export function select(
  name: string,
  label: string,
  options: [string, string][],
  value: string | undefined,
) {
  return `<label>${label}<select name="${name}">${options
    .map(
      ([id, title]) =>
        `<option value="${escape(id)}"${value === id ? ' selected' : ''}>${escape(title)}</option>`,
    )
    .join('')}</select></label>`;
}

const visibility: [string, string][] = [
  ['all', 'Todos'],
  ['active', 'Activos'],
  ['inactive', 'Ocultos'],
];
export function moduleList(snapshot: Snapshot) {
  return snapshot.categories.filter((entry) => categories.includes(entry.id));
}

export function visibleItems(
  snapshot: Snapshot,
  category: string,
  query: string,
  status: string,
) {
  const search = normalizeSearchText(query);
  return snapshot.items.filter((item) => {
    if (
      item.merged ||
      item.category !== category ||
      (status !== 'all' && item.active !== (status === 'active'))
    )
      return false;
    const searchable = [
      item.name,
      item.sku,
      item.description,
      ...item.variants.flatMap(({ name, sku }) => [name, sku]),
    ].join(' ');
    return normalizeSearchText(searchable).includes(search);
  });
}

function rowActions(
  snapshot: Snapshot,
  item: Snapshot['items'][number],
  index: number,
  length: number,
) {
  return `<form method="post" class="actions" action="${catalogPath}">${hidden('version', snapshot.version)}${hidden('id', item.id)}${hidden('category', item.category)}
${button('Inicio', 'first', { disabled: index === 0 })}${button('Subir', 'up', { disabled: index === 0 })}
${button('Bajar', 'down', { disabled: index === length - 1 })}${button('Final', 'last', { disabled: index === length - 1 })}</form>`;
}

function catalogCards(items: Snapshot['items'], category: string) {
  return `<ul class="admin-catalog-cards" aria-label="Productos del módulo">${items
    .map(
      (
        item,
      ) => `<li><a href="${escape(catalogLink({ edit: item.id }))}" aria-label="Editar ${escape(item.name)}">
      <span class="admin-catalog-media">${item.image ? `<img src="${escape(item.image)}" alt="" width="360" height="250" loading="lazy" decoding="async">` : icon('grid', 32)}
      <span class="admin-catalog-pencil">${icon('edit', 20)}</span></span>
      <span class="admin-catalog-details"><small>${escape(category)}</small><strong>${escape(item.name)}</strong>
      <small>${item.unitLabel ? 'Por ' + escape(item.unitLabel.toUpperCase()) : escape(item.sku ?? item.id)}</small>
      ${item.active ? '' : '<small>Oculto</small>'}
      <span class="admin-catalog-price"><span>${escape(soles.format(item.price))}</span><span>${icon('arrow', 17)}</span></span></span>
    </a></li>`,
    )
    .join('')}</ul>`;
}

export function dashboard(
  snapshot: Snapshot,
  category: string,
  query: string,
  status: string,
  reorder: boolean,
  message = '',
) {
  const modules = moduleList(snapshot);
  const items = visibleItems(
    snapshot,
    category,
    reorder ? '' : query,
    reorder ? 'all' : status,
  );
  const name = modules.find(({ id }) => id === category)?.name ?? '';
  return `<div class="admin-catalog-toolbar"><p class="panel-kicker">Catálogo administrativo</p><h1>${name ? 'Catálogo de ' + escape(name) : 'Catálogo'}</h1>${alert(message)}
<nav aria-label="Módulos del catálogo">${modules.map(({ id, name }) => `<a href="${escape(catalogLink({ category: id }))}"${category === id ? ' aria-current="page"' : ''}>${escape(name)}</a>`).join('')}</nav>
<div class="actions"><a class="button primary" href="${escape(catalogLink({ view: 'new', category }))}">Nuevo producto</a>
<a class="button" href="${escape(catalogLink(reorder ? { category } : { category, view: 'order' }))}">${reorder ? 'Terminar de ordenar' : 'Reordenar productos'}</a><a class="button" href="/api/admin/images">Mantenimiento de imágenes</a><a class="button" href="/api/admin/settings">Configuración y auditoría</a></div>
${
  reorder
    ? '<p class="note">Usa los botones para mover un producto dentro del módulo. Cada movimiento se guarda al pulsarlo.</p>'
    : `<form class="filters" method="get" action="${catalogPath}">${hidden('category', category)}
${input('q', 'Buscar por nombre, SKU o variante', query, 'type="search" maxlength="160"')}
${select('status', 'Visibilidad', visibility, status)}${button('Buscar productos', 'filter')}
<span class="admin-catalog-count">${items.length} ${items.length === 1 ? 'producto' : 'productos'}</span></form>`
}</div>
${
  items.length
    ? !reorder
      ? catalogCards(items, name)
      : `<div class="table" tabindex="0" role="region" aria-label="Productos del módulo"><table role="table">
<caption>${items.length} ${items.length === 1 ? 'producto' : 'productos'}</caption>
<thead role="rowgroup"><tr role="row"><th scope="col">Producto</th><th scope="col">Precio base</th><th scope="col">Estado</th><th scope="col">Acciones</th></tr></thead>
<tbody role="rowgroup">${items
          .map(
            (
              item,
              index,
            ) => `<tr role="row"><th scope="row" role="rowheader">${escape(item.name)}<small>${escape(item.sku ?? item.id)} · ${item.variants.length} ${item.variants.length === 1 ? 'variante' : 'variantes'}</small></th>
<td role="cell">${escape(soles.format(item.price))}</td><td role="cell">${item.active ? 'Activo' : 'Oculto'}<small>${states[item.stockStatus]}</small></td>
<td role="cell">${rowActions(snapshot, item, index, items.length)}</td></tr>`,
          )
          .join('')}</tbody></table></div>`
    : '<p class="message">No hay productos con estos filtros.</p>'
}`;
}

function common(prefix: string, values: Values) {
  return `<div class="grid">
${input(prefix + 'name', 'Nombre', values['name'], 'required maxlength="160"')}
${input(prefix + 'id', 'Identificador (slug)', values['id'], 'required maxlength="160" pattern="[a-z0-9]+(-[a-z0-9]+)*"')}
${input(prefix + 'sku', 'SKU', values['sku'], 'maxlength="100"')}
${input(prefix + 'basePrice', 'Precio base (S/)', values['basePrice'], 'inputmode="decimal" required')}
${input(prefix + 'stock', 'Stock', values['stock'], 'inputmode="numeric"')}
${select(prefix + 'stockStatus', 'Disponibilidad', Object.entries(states), values['stockStatus'])}
${input(prefix + 'leadDays', 'Anticipación (días)', values['leadDays'], 'inputmode="numeric"')}
${input(prefix + 'productionPoints', 'Puntos de preparación', values['productionPoints'], 'inputmode="numeric"')}
</div><div class="checks">${check(prefix + 'isActive', 'Visible en tienda', values['isActive'])}
${check(prefix + 'priceIsEstimate', 'Precio referencial', values['priceIsEstimate'])}</div>`;
}

function tierFields(prefix: string, tiers: Values[], destination: string) {
  return `<fieldset><legend>Tramos de precio</legend>${hidden(prefix + 'count', tiers.length)}
${tiers
  .map(
    (tier, index) => `<div class="row">
${input(prefix + index + '.minQuantity', 'Cantidad mínima', tier['minQuantity'], 'inputmode="numeric"')}
${input(prefix + index + '.unitPrice', 'Precio por unidad (S/)', tier['unitPrice'], 'inputmode="decimal"')}
${input(prefix + index + '.label', 'Nombre del tramo', tier['label'], 'maxlength="100"')}
${button('Quitar tramo', 'remove-tier.' + destination + '.' + index, { formNoValidate: true })}</div>`,
  )
  .join('')}
${button('Añadir tramo', 'add-tier.' + destination, { formNoValidate: true })}</fieldset>`;
}

export function editor(
  snapshot: Snapshot,
  draft: Draft,
  reference: string,
  revision: number,
  message: string,
  dirty: boolean,
) {
  const saved = snapshot.editor;
  const f = draft.values;
  const back = catalogLink(f['category'] ? { category: f['category'] } : {});
  const manageImage = (variant?: string) =>
    '/api/admin/images?' +
    new URLSearchParams({ family: reference, ...(variant ? { variant } : {}) });
  const savedVariants = new Map(
    saved?.variants.map((variant) => [variant.reference, variant]),
  );
  const heading = reference
    ? `<dialog open data-product-editor class="product-editor-dialog" aria-labelledby="product-editor-heading">
    <header class="product-editor-bar"><div><p class="panel-kicker">Editar en el catálogo</p>
    <h1 id="product-editor-heading" tabindex="-1">${escape(saved?.name ?? reference)}</h1></div>
    <a href="${escape(back)}" aria-label="Volver al catálogo" title="Cerrar editor" data-editor-close>${icon('close', 22)}</a></header>
    <div class="product-editor-body">`
    : `<p><a href="${escape(back)}">Volver al catálogo</a></p><h1>Nuevo producto</h1>`;
  return `${heading}${alert(message)}
<form method="post" action="${catalogPath}" novalidate data-editor${dirty ? ' data-dirty' : ''}>
${hidden('version', revision)}${hidden('reference', reference)}${hidden('v.count', draft.variants.length)}
<div class="admin-editor-layout"><div><fieldset><legend>Datos del producto</legend>${common('f.', f)}
<div class="grid">${select(
    'f.category',
    'Módulo',
    snapshot.categories.map(({ id, name }) => [id, name]),
    f['category'],
  )}
${input('f.unitLabel', 'Unidad de venta', f['unitLabel'], 'required maxlength="40"')}
<div class="wide">${area('f.description', 'Descripción', f['description'])}</div></div>
<div class="checks">${check('f.startingAt', 'Mostrar precio desde', f['startingAt'])}${check('f.isFeatured', 'Destacado', f['isFeatured'])}</div>
<details><summary>Etiquetas y atributos</summary><div class="grid">${area('f.tags', 'Etiquetas, una por línea', f['tags'])}${area('f.attributes', 'Atributos (objeto JSON)', f['attributes'])}</div></details></fieldset>
${tierFields('t.', draft.tiers, 'family')}
</div>${
    saved
      ? `<fieldset class="admin-editor-media"><legend>Imagen principal</legend>
${saved.image ? `<img src="${escape(saved.image)}" alt="Imagen guardada de ${escape(saved.name)}" width="800" height="600" decoding="async">` : '<p>Este producto aún no tiene imagen.</p>'}
${dirty ? '' : `<a class="panel-outline" href="${escape(manageImage())}">${icon('edit', 16)} Cambiar imagen principal</a>`}</fieldset>`
      : ''
  }</div>
<section class="variant-workspace" aria-labelledby="variant-title">
<header class="variant-heading"><h2 id="variant-title">Variantes (${draft.variants.length})</h2>
<p>Arrastra la foto de una opción o usa las flechas para cambiar su orden.</p></header>
<div class="variant-grid" data-variant-grid>
${draft.variants
  .map(({ values, tiers }, index) => {
    const prefix = 'v.' + index + '.';
    const original = savedVariants.get(values['reference'] ?? null);
    const image = original?.image;
    const name = values['name'] || 'Variante nueva';
    const action = (
      label: string,
      command: string,
      symbol: Parameters<typeof icon>[0],
      disabled = false,
    ) =>
      `<button type="submit" class="variant-icon" name="action" value="${command}.${index}" aria-label="${escape(label + ' ' + name)}" title="${escape(label)}" formnovalidate${disabled ? ' disabled' : ''}>${icon(symbol, 16)}</button>`;
    return `<section class="variant-card" aria-label="${escape(name)}" data-variant-card="${index}">
    <div class="variant-rail">
      ${original && !dirty ? `<a class="variant-icon" href="${escape(manageImage(original.id))}" aria-label="Cambiar imagen de ${escape(name)}" title="Cambiar imagen">${icon('photo', 16)}</a>` : ''}
      ${action(values['isActive'] === 'true' ? 'Ocultar' : 'Mostrar', 'toggle-variant', 'eye')}
      ${action('Subir', 'up-variant', 'up', index === 0)}
      ${action('Bajar', 'down-variant', 'down', index === draft.variants.length - 1)}
      ${action('Retirar', 'remove-variant', 'trash')}
    </div>
    <div class="variant-frame" draggable="true" data-variant-grip>${image ? `<img src="${escape(image)}" alt="" width="250" height="250" loading="lazy" decoding="async" draggable="false">` : icon('photo', 30)}</div>
    <div class="variant-data">${hidden(prefix + 'reference', values['reference'])}${hidden(prefix + 'isActive', values['isActive'])}
    <div class="variant-inputs">${input(prefix + 'name', '<span>Nombre <span aria-hidden="true">*</span></span>', values['name'], 'required maxlength="160"')}${input(prefix + 'sku', '<span>Código / SKU</span>', values['sku'], 'maxlength="100"')}</div>
    <fieldset class="variant-stock"><legend>Disponibilidad</legend><div>
    ${Object.entries(states)
      .filter(
        ([state]) =>
          ['in_stock', 'low_stock', 'out_of_stock'].includes(state) ||
          state === values['stockStatus'],
      )
      .map(
        ([value, label]) =>
          `<label><input type="radio" name="${prefix}stockStatus" value="${value}"${values['stockStatus'] === value ? ' checked' : ''}><span>${label}</span></label>`,
      )
      .join('')}
    </div></fieldset>
    ${values['isActive'] === 'true' ? '' : '<p class="note">Oculta en la tienda</p>'}
    <details><summary>Más opciones de ${escape(name)}</summary><div class="grid">
    ${input(prefix + 'id', 'Identificador (slug)', values['id'], 'required maxlength="160" pattern="[a-z0-9]+(-[a-z0-9]+)*"')}
    ${input(prefix + 'priceOverride', 'Precio propio (S/)', values['priceOverride'], 'inputmode="decimal"')}
    ${input(prefix + 'stock', 'Stock', values['stock'], 'inputmode="numeric"')}
    ${input(prefix + 'leadDays', 'Anticipación (días)', values['leadDays'], 'inputmode="numeric"')}
    ${input(prefix + 'productionPoints', 'Puntos de preparación', values['productionPoints'], 'inputmode="numeric"')}
    ${input(prefix + 'colorHex', 'Código de color', values['colorHex'], 'placeholder="#000000" maxlength="7"')}
    ${area(prefix + 'attributes', 'Atributos de la variante (objeto JSON)', values['attributes'])}
    ${check(prefix + 'priceIsEstimate', 'Precio referencial', values['priceIsEstimate'])}</div>
    ${tierFields(prefix + 't.', tiers, String(index))}</details></div></section>`;
  })
  .join('')}
</div><button type="submit" name="action" value="" hidden data-drop-submit formnovalidate></button>
<p class="editor-actions">${button('Añadir variante', 'add-variant', { formNoValidate: true })}</p></section>
<div class="actions editor-actions">${button('Guardar producto', 'save', { primary: true })}<a href="${escape(back)}">Cancelar edición</a></div>
</form>
${
  saved && !dirty
    ? `<fieldset><legend>Estado del producto</legend><form action="${catalogPath}" method="post">
${hidden('version', revision)}${hidden('id', reference)}${hidden('category', saved.category)}
${saved.isActive ? button('Ocultar producto', 'hide') : button('Restaurar producto', 'restore')}</form>
${
  saved.isActive
    ? ''
    : `<details><summary class="danger">Eliminar definitivamente</summary><p>Escribe <code>${escape(reference)}</code> para confirmar. Esta acción elimina el producto, sus variantes y sus tramos.</p>
<form action="${catalogPath}" method="post">${hidden('version', revision)}${hidden('id', reference)}${hidden('category', saved.category)}
${input('confirmation', 'Identificador para confirmar', '', 'required autocomplete="off"')}${button('Eliminar producto definitivamente', 'delete')}</form></details>`
}</fieldset>`
    : ''
}${reference ? '</div></dialog>' : ''}`;
}
