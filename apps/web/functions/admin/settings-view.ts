import type { z } from 'zod';
import { icon } from './admin-shell';
import { mapSource } from '../../src/lib/coordination/map';
import {
  alert,
  area,
  button,
  escape,
  hidden,
  input,
  select,
} from './catalog-view';
import {
  type Draft,
  type Section,
  type auditRows,
  publicTextGroups,
  weekdays,
  deliveryHours,
} from './settings-fields';

export const settingsPath = '/api/admin/settings';
export const sections = {
  settings: 'Portada y contacto',
  checkout: 'Formulario de cotización',
  delivery: 'Entrega y formulario',
  capacity: 'Calendario y capacidad',
  audit: 'Auditoría',
} as const;
export function settingsLink(
  section: Section,
  query: Record<string, string> = {},
) {
  return (
    settingsPath + '?' + new URLSearchParams({ section, ...query }).toString()
  );
}

export function navigation(section: Section) {
  const tabs = Object.entries(sections) as [Section, string][];
  return `<h1>${sections[section]}</h1><nav aria-label="Configuración del panel"><a href="/api/admin/catalog">Catálogo</a>${tabs
    .map(
      ([id, label]) =>
        `<a href="${escape(settingsLink(id))}"${id === section ? ' aria-current="page"' : ''}>${label}</a>`,
    )
    .join('')}</nav>`;
}

function checkbox(key: string, label: string, checked: boolean, value = 'yes') {
  return `<label><input type="checkbox" name="${key}" value="${escape(value)}"${checked ? ' checked' : ''}>${label}</label>`;
}

function publicContent(draft: Draft, images: string[]) {
  return `<fieldset><legend>Contacto y recojo</legend><div class="grid">
${input('whatsapp', 'WhatsApp con código de país', draft.whatsapp, 'inputmode="numeric" maxlength="15"')}
${input('name', 'Nombre del local', draft.location['name'], 'maxlength="250"')}
${input('address', 'Dirección del local', draft.location['address'], 'maxlength="250"')}
${input('latitude', 'Latitud', draft.location['latitude'], 'inputmode="decimal"')}
${input('longitude', 'Longitud', draft.location['longitude'], 'inputmode="decimal"')}
</div></fieldset>
<fieldset><legend>Imagen de portada</legend>
<p class="note">Elige una imagen de Storage o deja la ruta vacía para usar la portada original. Puedes subir una foto desde el catálogo y elegirla aquí.</p>
${input('home.heroImage', 'Ruta de la imagen', draft.texts['home.heroImage'], 'list="cover-images" maxlength="245"')}
<datalist id="cover-images">${images.map((path) => `<option value="${escape(path)}"></option>`).join('')}</datalist></fieldset>
${Object.entries(publicTextGroups)
  .map(
    ([title, fields]) =>
      `<fieldset><legend>${title}</legend><details><summary>Editar textos</summary><div class="grid">${Object.entries(
        fields,
      )
        .map(([key, label]) => area(key, label, draft.texts[key]))
        .join('')}</div></details></fieldset>`,
  )
  .join('')}`;
}

function checkoutFields(draft: Draft, cards: boolean) {
  return (
    hidden('count', draft.fields.length) +
    draft.fields
      .map((field, i) => {
        const controls = `<div class="grid">
${input('id' + i, 'Identificador', field.id, 'maxlength="64" autocomplete="off"')}
${input('label' + i, 'Etiqueta', field.label, 'maxlength="120"')}
${input('hint' + i, 'Texto de ayuda', field.hint, 'maxlength="250"')}
${hidden('icon' + i, field.icon)}
${select(
  'scope' + i,
  'Mostrar en',
  [
    ['both', 'Recojo y Shalom'],
    ['pickup', 'Solo recojo'],
    ['shalom', 'Solo Shalom'],
  ],
  field.scope,
)}
${select(
  'inputType' + i,
  'Formato de respuesta',
  [
    ['any', 'Texto libre'],
    ['lettersOnly', 'Solo letras'],
    ['numbersOnly', 'Solo números'],
  ],
  field.inputType,
)}
</div><div class="checks">
${checkbox('enabled' + i, 'Visible', field.enabled)}${checkbox('required' + i, 'Obligatorio', field.required)}${checkbox('multiline' + i, 'Varias líneas', field.multiline)}
</div><div class="actions">${button('Quitar campo ' + (i + 1), 'remove.' + i)}${button('Subir campo ' + (i + 1), 'up.' + i, { disabled: i === 0 })}${button('Bajar campo ' + (i + 1), 'down.' + i, { disabled: i === draft.fields.length - 1 })}</div>`;
        const name = escape(field.label || 'Campo nuevo');
        return cards
          ? `<article class="delivery-field"><details${field.id ? '' : ' open'}><summary>
        <span class="delivery-icon">${icon('user', 17)}</span><span><strong>${name}</strong><small>${field.scope === 'pickup' ? 'Solo recojo' : field.scope === 'shalom' ? 'Solo Shalom' : 'Recojo y Shalom'} · ${field.required ? 'Obligatorio' : 'Opcional'}</small></span></summary>${controls}</details></article>`
          : `<fieldset><legend>Campo ${i + 1}</legend>${controls}</fieldset>`;
      })
      .join('')
  );
}

function addField(draft: Draft, cards: boolean) {
  return button(cards ? 'Agregar campo' : 'Añadir campo', 'add', {
    disabled: draft.fields.length >= 40,
    primary: cards,
  });
}

function checkout(draft: Draft) {
  return `<p>Los campos adicionales aparecen después de los datos de contacto. El nombre, los apellidos, el teléfono y el DNI para Shalom se solicitan automáticamente.</p>
${checkoutFields(draft, false)}<p class="editor-actions">${addField(draft, false)}</p>`;
}

function delivery(draft: Draft) {
  const latitude = Number(draft.location['latitude']);
  const longitude = Number(draft.location['longitude']);
  const hasPoint = Boolean(
    draft.location['latitude'] &&
    draft.location['longitude'] &&
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    Math.abs(latitude) <= 90 &&
    Math.abs(longitude) <= 180,
  );
  const location = draft.location['name'] || 'Expresiones Eternas';
  const address = draft.location['address'] || '';
  const weekdayChips = (type: 'pickup' | 'shalom') =>
    `<div class="delivery-days">${weekdays
      .map((day, i) => {
        const key = String(i + 1);
        return `<label><input type="checkbox" name="${type}" value="${key}"${draft.weekdays[type].includes(key) ? ' checked' : ''}><span>${day}</span></label>`;
      })
      .join('')}</div>`;
  const map = hasPoint
    ? `<div class="delivery-map">
    <iframe title="Mapa del punto de recojo" src="${escape(mapSource(latitude, longitude, 0.33))}" loading="lazy" referrerpolicy="no-referrer" sandbox="allow-scripts allow-same-origin"></iframe>
    <div class="delivery-map-label">${icon('pin', 18)}<div><strong>${escape(location)}</strong><small data-map-address>${escape(address)}</small></div></div>
  </div><div class="delivery-map-links"><a href="https://www.openstreetmap.org/?mlat=${latitude}&amp;mlon=${longitude}#map=17/${latitude}/${longitude}" target="_blank" rel="noopener noreferrer">Abrir mapa en OpenStreetMap</a>
  <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">© OpenStreetMap</a></div>`
    : '<p class="delivery-map-unavailable">Completa las coordenadas y guarda para mostrar el punto de recojo.</p>';
  return `<div class="delivery-top">
    <section class="delivery-card" aria-labelledby="pickup-card-title">
      <header class="delivery-title"><span class="delivery-icon">${icon('bag')}</span><div><h2 id="pickup-card-title">Recojo en Huancayo</h2><p>Esta ubicación aparecerá dentro del formulario.</p></div></header>
      ${input('address', 'Dirección del local', address, 'maxlength="250"')}
      ${map}
      <details><summary>Nombre y coordenadas del local</summary><div class="grid">
      ${input('name', 'Nombre del local', draft.location['name'], 'maxlength="250"')}
      ${input('latitude', 'Latitud', draft.location['latitude'], 'inputmode="decimal"')}
      ${input('longitude', 'Longitud', draft.location['longitude'], 'inputmode="decimal"')}</div></details>
    </section>
    <section class="delivery-card" aria-labelledby="delivery-days-title">
      <header class="delivery-title"><span class="delivery-icon">${icon('calendar')}</span><div><h2 id="delivery-days-title">Días de entrega</h2><p>Se publican junto con este formulario.</p></div></header>
      <h3>${icon('bag', 17)} Recojo en Huancayo</h3>${weekdayChips('pickup')}
      <h3>${icon('clock', 17)} Horarios de atención</h3>
      <p class="note">Configura desde qué hora hasta qué hora atiendes cada día.</p>
      ${weekdays
        .map((day, i) => {
          const custom = draft.weekdaySlots[i]!;
          const selected = draft.weekdays.pickup.includes(String(i + 1));
          const [from, to] =
            (selected && draft.deliveryRanges?.[i]) ||
            deliveryHours(custom.enabled ? custom.slots : draft.slots);
          const invalid =
            selected && draft.deliveryRanges && (!from || !to || from >= to);
          return `<fieldset class="delivery-hours" data-pickup-day="${i + 1}">
          <legend class="visually-hidden">Horario de recojo el ${day}</legend>
          <details${invalid ? ' open' : ''}><summary><span>${day}</span><span class="delivery-hour-pill">${icon('clock', 17)}<span data-hours-range>${escape(from)} – ${escape(to)}</span></span></summary>
          <div class="delivery-hours-inputs"><label>Inicio<span class="visually-hidden"> de recojo el ${day}</span><input name="from${i}" type="time" value="${escape(from)}"></label><label>Fin<span class="visually-hidden"> de recojo el ${day}</span><input name="to${i}" type="time" value="${escape(to)}"></label></div></details></fieldset>`;
        })
        .join('')}
      <h3 class="delivery-shalom">${icon('truck', 17)} Envíos por Shalom</h3>${weekdayChips('shalom')}
    </section></div>
    <section class="delivery-card delivery-contact" aria-labelledby="delivery-contact-title">
      <div class="delivery-contact-header"><header class="delivery-title"><span class="delivery-icon">${icon('user')}</span><div><h2 id="delivery-contact-title">Tus datos de contacto</h2><p>Los campos adicionales pueden dirigirse a recojo, Shalom o ambos.</p></div></header>${addField(draft, true)}</div>
      <p>Campos del formulario</p>
      <div class="delivery-fields">
        ${['Nombre', 'Apellidos', 'Teléfono', 'DNI'].map((label) => `<article class="delivery-field delivery-builtin"><span class="delivery-icon">${icon('user', 17)}</span><div><strong>${label}</strong><small>${label === 'DNI' ? 'Solo Shalom · 8 dígitos' : 'Recojo y Shalom · Obligatorio'}</small></div><span class="delivery-fixed" role="img" aria-label="Siempre activo"></span></article>`).join('')}
        ${checkoutFields(draft, true)}
      </div>
    </section>`;
}

function capacity(draft: Draft) {
  return `<p>Los horarios y las fechas usan la hora de Lima.</p>
<fieldset><legend>Anticipación y horizonte</legend><div class="grid">
${input('lead', 'Días mínimos de anticipación', draft.lead, 'inputmode="numeric"')}
${input('horizon', 'Días visibles en el calendario', draft.horizon, 'inputmode="numeric"')}
</div></fieldset>
<fieldset><legend>Horario general de recojo</legend><p class="note">Un tramo por línea con el formato 07:00 - 08:00.</p>
${area('slots', 'Tramos de recojo', draft.slots)}</fieldset>
<fieldset><legend>Calendario semanal</legend>
${weekdays
  .map((day, i) => {
    const key = String(i + 1);
    const custom = draft.weekdaySlots[i]!;
    return `<details><summary>${day}</summary><div class="grid">
${input('points' + i, 'Puntos de capacidad para ' + day, draft.points[i], 'inputmode="numeric"')}
<div class="checks">${checkbox('pickup', 'Recojo el ' + day, draft.weekdays.pickup.includes(key), key)}
${checkbox('shalom', 'Shalom el ' + day, draft.weekdays.shalom.includes(key), key)}</div>
<div>${checkbox('custom' + i, 'Usar horarios propios para ' + day, custom.enabled)}
${area('slots' + i, 'Tramos de ' + day, custom.slots)}</div></div></details>`;
  })
  .join('')}</fieldset>
<fieldset><legend>Cierres y excepciones</legend><p class="note">Marca el día como cerrado o indica la capacidad especial en puntos.</p>
${hidden('count', draft.exceptions.length)}
${draft.exceptions
  .map(
    (
      { date, reason, points, closed },
      i,
    ) => `<fieldset><legend>Excepción ${i + 1}</legend><div class="grid">
${input('date' + i, 'Fecha', date, 'type="date"')}
${input('reason' + i, 'Motivo interno', reason, 'maxlength="500"')}
${input('exceptionPoints' + i, 'Puntos de ese día', points, 'inputmode="numeric"')}
</div><div class="checks">${checkbox('closed' + i, 'Día cerrado', closed)}</div>
<div class="actions">${button('Quitar excepción ' + (i + 1), 'remove.' + i)}</div></fieldset>`,
  )
  .join('')}
<div class="actions editor-actions">${button('Añadir excepción', 'add', { disabled: draft.exceptions.length >= 365 })}</div></fieldset>`;
}

export function settingsEditor(
  section: Exclude<Section, 'audit'>,
  draft: Draft,
  images: string[],
  version: number,
  message: string,
  dirty: boolean,
  status: number,
) {
  return (
    (section === 'delivery'
      ? '<p class="panel-kicker">Carrito y coordinación</p><h1>Entrega y formulario</h1><p class="panel-description">Configura los datos que solicitarás, la ubicación del recojo y las fechas disponibles para cada forma de entrega.</p>'
      : navigation(section)) +
    (status === 200 && message
      ? `<p class="message" role="status">${escape(message)}</p>`
      : alert(message)) +
    `<form method="post" action="${escape(settingsLink(section))}" novalidate data-editor${section === 'delivery' ? ' class="delivery-form"' : ''}${dirty ? ' data-dirty' : ''}>
${hidden('version', version)}
${section === 'settings' ? publicContent(draft, images) : section === 'checkout' ? checkout(draft) : section === 'delivery' ? delivery(draft) : capacity(draft)}
<div class="actions editor-actions">${button('Publicar cambios', 'save', { primary: true })}</div></form>`
  );
}

const auditDate = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'short',
  timeStyle: 'short',
  timeZone: 'America/Lima',
});
export function auditView(rows: z.infer<typeof auditRows>, before?: number) {
  const items = rows.slice(0, 25);
  const last = items.at(-1);
  return `<div class="audit-content">
<div class="audit-heading"><div><p class="panel-kicker">Seguridad y control</p>
<h1>Historial administrativo</h1><p class="panel-description">Revisa los últimos cambios realizados en el catálogo y la configuración de la tienda.</p></div>
<a class="panel-outline" href="${settingsLink('audit')}">${icon('history', 17)} Actualizar</a></div>
<p class="audit-notice">${icon('shield', 20)} El historial es de solo lectura y las fechas se muestran en hora de Lima.</p>
${
  items.length
    ? `<ul class="audit-history" aria-label="Cambios del panel">${items
        .map(
          (row) => `<li><span class="audit-icon">${icon('edit')}</span>
<div><strong>${{ create: 'Creó', update: 'Actualizó', delete: 'Eliminó' }[row.action]} ${escape(row.resource_label)}</strong>
<small>${escape(row.actor_email ?? 'Cuenta administrativa')} · <time datetime="${escape(row.created_at)}">${escape(auditDate.format(new Date(row.created_at)))}</time></small>
${row.changed_sections.length ? `<ul aria-label="Secciones modificadas" class="audit-tags">${row.changed_sections.map((section) => `<li>${escape(section)}</li>`).join('')}</ul>` : ''}</div></li>`,
        )
        .join('')}</ul>`
    : '<p>Aún no hay cambios registrados en esta página.</p>'
}
${
  before || rows.length > 25
    ? `<nav aria-label="Páginas de auditoría">${before ? `<a href="${settingsLink('audit')}">Volver a los cambios recientes</a>` : ''}
${last && rows.length > 25 ? `<a href="${escape(settingsLink('audit', { before: String(last.id) }))}">Cambios anteriores</a>` : ''}</nav>`
    : ''
}
</div>`;
}
