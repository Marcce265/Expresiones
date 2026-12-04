import { quoteFor, type CartDraft } from '../lib/cart/draft';
import type { Agency } from '../lib/coordination/directory';
import {
  activeFields,
  coordinationSessionKey,
  readContacts,
} from '../lib/coordination/form';
import {
  quoteSignature,
  type CoordinationOptions,
  type DeliverySelection,
} from '../lib/coordination/protocol';
import type { DeliveryMethod } from '../lib/domain/capacity';
import { cartStore } from '../stores/cart';

type Handoff = {
  cart: string;
  selection: DeliverySelection;
  contacts: ReturnType<typeof readContacts>['contacts'];
  destination: string;
  agency?: Agency;
  validatedAt: number;
};

const element = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById('coord-' + id) as T;
const calendar = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'full',
  timeZone: 'UTC',
});
const dateLabel = (date: string) =>
  calendar.format(new Date(date + 'T12:00:00Z'));

function handoff(): Handoff | null {
  try {
    const saved = JSON.parse(
      sessionStorage.getItem(coordinationSessionKey) ?? 'null',
    ) as Handoff | null;
    if (!saved) return null;
    const age = Date.now() - saved.validatedAt;
    if (saved.selection && saved.contacts && age >= 0 && age < 900_000)
      return saved;
    sessionStorage.removeItem(coordinationSessionKey);
    return null;
  } catch {
    return null;
  }
}

function startReview() {
  const panel = document.querySelector<HTMLElement>('.coord-panel')!;
  cartStore().state.subscribe(({ draft, persistence }) => {
    const saved = handoff();
    const matches =
      persistence !== 'loading' && saved?.cart === JSON.stringify(draft);
    panel.hidden = !matches;
    element('missing').hidden = matches;
    if (!matches) return;
    const { method, date, slot } = saved.selection;
    const values = {
      method: method === 'pickup' ? 'Recojo en Huancayo' : 'Envío por Shalom',
      date: dateLabel(date),
      destination: saved.destination,
      slot,
    };
    for (const [key, value] of Object.entries(values)) {
      const node = panel.querySelector<HTMLElement>(
        '[data-review="' + key + '"]',
      )!;
      node.textContent = value;
      node.hidden = !value;
      (node.previousElementSibling as HTMLElement).hidden = !value;
    }
  });
}

function startCoordination(form: HTMLFormElement) {
  const select = (name: string) =>
    form.elements.namedItem(name) as HTMLSelectElement;
  const names = ['region', 'province', 'district', 'agencyId'];
  const labels = [
    'un departamento',
    'una provincia',
    'un distrito',
    'una agencia',
  ];
  const keys = ['department', 'province', 'district', 'id'] as const;
  const submit = form.querySelector('button[type=submit]') as HTMLButtonElement;
  const mapBox = element('map');
  const mapButton = mapBox.querySelector('button')!;
  const mapFrame = mapBox.querySelector('.coord-map-frame')!;
  let point:
    | Pick<CoordinationOptions['pickupLocation'], 'latitude' | 'longitude'>
    | undefined;
  let source: CartDraft;
  let cart = '';
  let options: CoordinationOptions;
  let method: DeliveryMethod = 'pickup';
  let directory: Agency[] | undefined;
  let loading = false;
  let checking = false;
  let fields: ReturnType<typeof activeFields> = [];
  const saved = handoff();

  function choices(
    name: string,
    placeholder: string,
    values: [string, string][],
    selected = select(name).value,
  ) {
    const input = select(name);
    input.replaceChildren(
      new Option(placeholder, ''),
      ...values.map(([value, label]) => new Option(label, value)),
    );
    input.value = values.some(([value]) => value === selected) ? selected : '';
    input.disabled = !values.length;
  }

  function errors(messages: string[]) {
    const summary = element('error');
    summary.querySelector('ul')!.replaceChildren(
      ...messages.map((message) => {
        const row = document.createElement('li');
        row.textContent = message;
        return row;
      }),
    );
    summary.hidden = !messages.length;
    if (messages.length) summary.focus();
  }

  function updateMap(next: typeof point) {
    point = next;
    mapFrame.replaceChildren();
    mapButton.textContent = 'Ver mapa';
    mapButton.setAttribute('aria-expanded', 'false');
    const latitude = point?.latitude;
    const longitude = point?.longitude;
    mapBox.hidden = latitude == null || longitude == null;
    if (!mapBox.hidden)
      mapBox.querySelector('a')!.href =
        `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=16/${latitude}/${longitude}`;
  }

  const selectedAgency = () =>
    directory?.find(({ id }) => id === select('agencyId').value);

  function filterDirectory(selected?: Agency) {
    let remaining = directory ?? [];
    keys.forEach((key, index) => {
      const catalog = new Map(
        remaining.map((agency) => [
          agency[key],
          key === 'id' ? agency.name : agency[key],
        ]),
      );
      const name = names[index]!;
      choices(
        name,
        'Elige ' + labels[index],
        [...catalog].sort((a, b) => a[1].localeCompare(b[1], 'es-PE')),
        selected?.[key],
      );
      remaining = remaining.filter(
        (agency) => agency[key] === select(name).value,
      );
    });
    const current = selectedAgency();
    element('address').textContent = current?.address ?? '';
    updateMap(current);
  }

  async function loadDirectory() {
    if (directory || loading) return;
    const locator = element('locator');
    loading = true;
    element('again').hidden = true;
    locator.textContent = 'Cargando agencias…';
    try {
      const response = await fetch('/data/shalom.json', {
        signal: AbortSignal.timeout(5_000),
      });
      if (!response.ok) throw new Error();
      directory = (await response.json()) as Agency[];
      locator.textContent = directory.length
        ? ''
        : 'No hay agencias disponibles.';
      element<HTMLButtonElement>('locate').disabled = !directory.length;
      if (method === 'shalom') filterDirectory(saved?.agency);
    } catch {
      locator.textContent =
        'No pudimos cargar las agencias. Puedes reintentar.';
      element('again').hidden = false;
    } finally {
      loading = false;
    }
  }

  function hours(selected?: string) {
    const available = options.dates[method].find(
      ({ date }) => date === select('date').value,
    );
    choices(
      'slot',
      'Elige un horario',
      (available?.slots ?? []).map((slot) => [slot, slot]),
      selected,
    );
  }

  function refreshForm(selection?: DeliverySelection) {
    const pickup = method === 'pickup';
    element('calendar').textContent = pickup
      ? 'Fecha de recojo'
      : 'Fecha de envío';
    for (const key of ['shalom', 'dni']) element(key).hidden = pickup;
    for (const key of ['pickup', 'slot']) element(key).hidden = !pickup;
    element('pickup').textContent = [
      options.pickupLocation.name,
      options.pickupLocation.address,
    ]
      .filter(Boolean)
      .join(' · ');
    const dates = options.dates[method];
    choices(
      'date',
      'Elige una fecha',
      dates.map(({ date }) => [date, dateLabel(date)]),
      selection?.date,
    );
    hours(selection?.slot);
    element('no-dates').hidden = dates.length > 0;
    submit.disabled = !dates.length;
    if (pickup) updateMap(options.pickupLocation);
    else {
      filterDirectory(selection ? saved?.agency : undefined);
      void loadDirectory();
    }

    fields = activeFields(options.fields, method);
    element('fields').replaceChildren(
      ...fields.map((field) => {
        const label = document.createElement('label');
        const input = document.createElement(
          field.multiline ? 'textarea' : 'input',
        );
        input.name = 'extra-' + field.id;
        input.required = field.required;
        input.maxLength = field.multiline ? 300 : 80;
        input.placeholder = field.hint ?? '';
        input.inputMode =
          field.inputType === 'numbersOnly' ? 'numeric' : 'text';
        input.value = String(
          (form.elements.namedItem(input.name) as HTMLInputElement | null)
            ?.value ??
            saved?.contacts.customFields[field.label] ??
            '',
        );
        label.append(
          field.label + (field.required ? '' : ' (opcional)'),
          input,
        );
        return label;
      }),
    );
  }

  async function lookup(draft: CartDraft, selection?: DeliverySelection) {
    const { resolved } = quoteFor(draft);
    const response = await fetch('/api/coordination', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(5_000),
      body: JSON.stringify({
        signature: quoteSignature(resolved),
        selection,
        lines: draft.lines.map(({ productId, variantId, quantity }) => ({
          productId,
          variantId,
          quantity,
        })),
      }),
    });
    const data = (await response.json()) as CoordinationOptions & {
      validated?: boolean;
      message?: string;
      options?: CoordinationOptions;
    };
    return { data, ok: response.ok };
  }

  async function loadOptions() {
    const key = cart;
    const status = element('status');
    form.hidden = true;
    element('retry').hidden = true;
    status.textContent = source.lines.length
      ? 'Consultando las fechas de entrega…'
      : 'Añade productos a tu carrito antes de coordinar.';
    if (!source.lines.length) return;
    try {
      const { data, ok } = await lookup(source);
      if (key !== cart) return;
      if (!ok) throw new Error(data.message);
      options = data;
      const previous = saved?.cart === key ? saved : null;
      if (previous) {
        method = previous.selection.method;
        form.querySelector<HTMLInputElement>(
          'input[value="' + method + '"]',
        )!.checked = true;
        for (const field of [
          'name',
          'surname',
          'phone',
          'dni',
          'note',
        ] as const)
          (form.elements.namedItem(field) as HTMLInputElement).value =
            previous.contacts[field];
      }
      form.hidden = false;
      status.textContent = '';
      refreshForm(previous?.selection);
    } catch (cause) {
      if (key !== cart) return;
      status.textContent =
        cause instanceof Error && cause.message.startsWith('El carrito')
          ? cause.message
          : 'No pudimos consultar las fechas. Comprueba tu conexión.';
      element('retry').hidden = false;
    }
  }

  form.addEventListener('change', (event) => {
    const target = event.target as HTMLInputElement;
    if (target.name === 'method') {
      method = target.value === 'shalom' ? 'shalom' : 'pickup';
      select('date').value = '';
      refreshForm();
    }
    if (target.name === 'date') hours('');
    if (names.includes(target.name)) filterDirectory();
  });

  element('retry').onclick = loadOptions;
  element('again').onclick = loadDirectory;

  element('locate').onclick = () => {
    const output = element('locator');
    const geo = navigator.geolocation;
    if (!geo) {
      output.textContent =
        'La ubicación no está disponible. Elige la agencia manualmente.';
      return;
    }
    output.textContent = 'Buscando una agencia cercana…';
    geo.getCurrentPosition(
      ({ coords }) => {
        let closest: Agency | undefined;
        let best = Infinity;
        const scale = Math.cos((coords.latitude * Math.PI) / 180);
        for (const agency of directory ?? []) {
          if (agency.latitude == null || agency.longitude == null) continue;
          const distance =
            (agency.latitude - coords.latitude) ** 2 +
            ((agency.longitude - coords.longitude) * scale) ** 2;
          if (distance < best) [closest, best] = [agency, distance];
        }
        if (closest && method === 'shalom') filterDirectory(closest);
        output.textContent = closest
          ? 'Agencia cercana sugerida. Puedes elegir otra.'
          : 'Elige una agencia manualmente.';
      },
      () => {
        output.textContent =
          'No pudimos usar tu ubicación. Elige la agencia manualmente.';
      },
      { timeout: 7000 },
    );
  };

  mapButton.onclick = async () => {
    if (mapFrame.childElementCount) return updateMap(point);
    const current = point;
    if (current?.latitude == null || current.longitude == null) return;
    try {
      const { mapSource } = await import('../lib/coordination/map');
      if (point !== current || mapFrame.childElementCount) return;
      const frame = document.createElement('iframe');
      frame.title = 'Mapa del lugar de entrega';
      frame.referrerPolicy = 'no-referrer';
      frame.src = mapSource(current.latitude, current.longitude);
      mapFrame.append(frame);
      mapButton.textContent = 'Ocultar mapa';
      mapButton.setAttribute('aria-expanded', 'true');
    } catch {
      // The external link remains available.
    }
  };

  form.onsubmit = async (event) => {
    event.preventDefault();
    if (checking) return;
    const { contacts, errors: invalid } = readContacts(
      new FormData(form),
      fields,
      method,
    );
    const date = select('date').value;
    const slot = method === 'pickup' ? select('slot').value : '';
    const agency = method === 'shalom' ? selectedAgency() : undefined;
    const option = options.dates[method].find((item) => item.date === date);
    if (method === 'shalom' && !agency)
      invalid.push('Elige una agencia Shalom disponible.');
    if (!option) invalid.push('Elige una fecha disponible.');
    if (method === 'pickup' && !option?.slots.includes(slot))
      invalid.push('Elige un horario de recojo disponible.');
    if (invalid.length) return errors(invalid);

    const selection = {
      version: options.version,
      method,
      date,
      slot,
      agencyId: agency?.id ?? '',
    };
    const destination = agency
      ? [agency.name, agency.district, agency.province, agency.department].join(
          ' · ',
        )
      : (element('pickup').textContent ?? '');
    const key = cart;
    const fieldsets = form.querySelectorAll('fieldset');
    errors([]);
    submit.disabled = checking = true;
    fieldsets.forEach((node) => {
      node.disabled = true;
    });
    element('checking').textContent = 'Comprobando disponibilidad…';
    try {
      const { data, ok } = await lookup(source, selection);
      if (key !== cart)
        return errors([
          'Tu carrito cambió. Revisa los datos antes de continuar.',
        ]);
      if (!ok || !data.validated) {
        if (data.options) {
          options = data.options;
          refreshForm();
        }
        return errors([
          data.message ?? 'No pudimos comprobar la disponibilidad.',
        ]);
      }
      const snapshot: Handoff = {
        cart,
        selection,
        contacts,
        destination,
        validatedAt: Date.now(),
        ...(agency ? { agency } : {}),
      };
      try {
        sessionStorage.setItem(
          coordinationSessionKey,
          JSON.stringify(snapshot),
        );
      } catch {
        return errors([
          'Habilita el almacenamiento de sesión para abrir la revisión de esta cotización.',
        ]);
      }
      location.assign('/revisar/');
    } catch {
      errors([
        'No pudimos comprobar la disponibilidad. Comprueba tu conexión e inténtalo de nuevo.',
      ]);
    } finally {
      checking = false;
      fieldsets.forEach((node) => {
        node.disabled = false;
      });
      submit.disabled = !options.dates[method].length;
      element('checking').textContent = '';
    }
  };

  cartStore().state.subscribe(({ draft, persistence }) => {
    const key = JSON.stringify(draft);
    if (persistence === 'loading' || key === cart) return;
    cart = key;
    source = draft;
    void loadOptions();
  });
}

const form = document.querySelector<HTMLFormElement>('#coordination form');
if (form) startCoordination(form);
else startReview();
