import { z } from 'zod';
import { contactUrl } from '../../src/lib/routes';
import { normalizeCapacitySnapshot } from '../../src/lib/domain/capacity';

export const weekdays = [
  'Lunes',
  'Martes',
  'Miércoles',
  'Jueves',
  'Viernes',
  'Sábado',
  'Domingo',
];
export const publicTextGroups = {
  'Marca y portada': {
    'brand.name': 'Nombre de marca',
    'brand.tagline': 'Lema de marca',
    'home.eyebrow': 'Encabezado breve',
    'home.title': 'Título de portada',
    'home.subtitle': 'Descripción de portada',
    'home.searchHint': 'Ayuda del buscador de portada',
    'home.featuredTitle': 'Título de productos destacados',
    'home.sidebarTitle': 'Título del recuadro lateral',
    'home.sidebarBody': 'Texto del recuadro lateral',
  },
  'Catálogo y carrito': {
    'catalog.searchHint': 'Ayuda del buscador del catálogo',
    'catalog.emptyTitle': 'Título de catálogo vacío',
    'catalog.emptyBody': 'Mensaje de catálogo vacío',
    'quote.emptyTitle': 'Título de carrito vacío',
    'quote.emptyBody': 'Mensaje de carrito vacío',
    'quote.noticeTitle': 'Título del aviso del carrito',
    'quote.noticeBody': 'Aviso del carrito',
    'quote.priceNote': 'Nota sobre precios',
  },
  'Coordinación y revisión': {
    'coordination.contactTitle': 'Título de datos de contacto',
    'coordination.contactBody': 'Uso de datos de contacto',
    'coordination.deliveryTitle': 'Título de forma de entrega',
    'coordination.deliveryBody': 'Ayuda para elegir la entrega',
    'coordination.pickupTitle': 'Etiqueta de recojo',
    'coordination.pickupBody': 'Indicaciones de recojo',
    'coordination.shalomTitle': 'Etiqueta de envío Shalom',
    'coordination.shalomBody': 'Indicaciones de envío Shalom',
    'coordination.dateTitle': 'Título de fecha de entrega',
    'coordination.dateBody': 'Indicaciones de fecha y horario',
    'coordination.detailsTitle': 'Título de detalles finales',
    'coordination.detailsBody': 'Indicaciones de detalles finales',
    'coordination.detailsHint': 'Ayuda para las notas',
    'coordination.capacityTitle': 'Título de fechas sin disponibilidad',
    'review.title': 'Título de revisión',
    'review.body': 'Indicaciones de revisión',
    'review.messageTitle': 'Título del mensaje de cotización',
    'review.messageBody': 'Indicaciones para compartir',
    'review.paymentNote': 'Nota sobre medios de pago',
    'review.contactTitle': 'Título del resumen de contacto',
  },
  'Ayuda y privacidad': {
    'help.eyebrow': 'Encabezado breve de ayuda',
    'help.title': 'Título de ayuda',
    'help.body': 'Introducción de ayuda',
    'help.bannerTitle': 'Título de la guía de Jashy',
    'help.bannerBody': 'Texto de la guía de Jashy',
    'help.privacyButton': 'Enlace a privacidad',
    'help.contactButton': 'Enlace a WhatsApp',
    'privacy.title': 'Título de privacidad',
    'privacy.subtitle': 'Introducción de privacidad',
    'privacy.updatedAt': 'Fecha de actualización de privacidad',
    'privacy.controlTitle': 'Título de opciones de privacidad',
    'privacy.controlBody': 'Ayuda de opciones de privacidad',
    'privacy.clearButton': 'Texto de la acción de borrar datos locales',
  },
} as const;
export const publicTextKeys = Object.values(publicTextGroups).flatMap((group) =>
  Object.keys(group),
);
export const settingsSnapshot = z.object({
  version: z.int().positive(),
  data: z.record(z.string(), z.unknown()),
  images: z.array(z.string()),
});
export const auditRows = z
  .array(
    z.object({
      id: z.int().positive(),
      action: z.enum(['create', 'update', 'delete']),
      resource_type: z.enum([
        'site_settings',
        'availability',
        'catalog_product',
      ]),
      resource_label: z.string(),
      actor_email: z.string().nullable(),
      changed_sections: z.array(z.string()),
      created_at: z.iso.datetime({ offset: true }),
    }),
  )
  .max(26);

export type Section =
  'settings' | 'checkout' | 'delivery' | 'capacity' | 'audit';
export type TextValues = Record<string, string>;
export type Switch = {
  id: string;
  label: string;
  hint: string;
  icon: string;
  scope: string;
  inputType: string;
  required: boolean;
  multiline: boolean;
  enabled: boolean;
};
export type Exception = {
  date: string;
  reason: string;
  points: string;
  closed: boolean;
};
export type Draft = {
  whatsapp: string;
  location: TextValues;
  texts: TextValues;
  fields: Switch[];
  horizon: string;
  lead: string;
  points: string[];
  slots: string;
  weekdays: { pickup: string[]; shalom: string[] };
  weekdaySlots: { enabled: boolean; slots: string }[];
  deliveryRanges?: readonly (readonly [string, string])[];
  exceptions: Exception[];
  reservations: Record<string, unknown>;
};

export const blankSwitch = (): Switch => ({
  id: '',
  label: '',
  hint: '',
  icon: '',
  scope: 'both',
  inputType: 'any',
  required: false,
  multiline: false,
  enabled: true,
});
export const blankException = (): Exception => ({
  date: '',
  reason: '',
  points: '',
  closed: false,
});
const scalar = (value: unknown) =>
  typeof value === 'string' || typeof value === 'number' ? String(value) : '';
function object(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}
const asSlots = (value: unknown) =>
  Array.isArray(value) ? value.map(scalar).join('\n') : '';
const locationKeys = ['name', 'address', 'latitude', 'longitude'] as const;

export function savedDraft(data: Record<string, unknown>): Draft {
  const capacity = normalizeCapacitySnapshot(data, 'public');
  const location = object(data['pickupLocation']);
  const texts = object(data['texts']);
  const calendar = object(data['pickupTimeSlotsByWeekday']);
  const entries = Array.isArray(data['checkoutFields'])
    ? data['checkoutFields']
    : [];
  return {
    whatsapp: scalar(data['whatsappNumber']) || contactUrl.split('/').at(-1)!,
    location: Object.fromEntries(
      locationKeys.map((key) => [key, scalar(location[key])]),
    ),
    texts: Object.fromEntries(
      [...publicTextKeys, 'home.heroImage'].map((key) => [
        key,
        scalar(texts[key]),
      ]),
    ),
    fields: entries.slice(0, 40).map((entry) => {
      const field = object(entry);
      return {
        ...blankSwitch(),
        id: scalar(field['id']),
        label: scalar(field['label']),
        hint: scalar(field['hint']),
        icon: scalar(field['icon']),
        scope: scalar(field['scope']) || 'both',
        inputType: scalar(field['inputType']) || 'any',
        required: field['required'] === true,
        multiline: field['multiline'] === true,
        enabled: field['enabled'] !== false,
      };
    }),
    horizon: String(capacity.horizonDays),
    lead: scalar(data['minimumLeadDays']) || '0',
    points: weekdays.map((_, index) =>
      String(capacity.weeklyCapacityPoints[index + 1] ?? 0),
    ),
    slots: asSlots(capacity.pickupTimeSlots),
    weekdays: {
      pickup: capacity.deliveryWeekdays.pickup.map(String),
      shalom: capacity.deliveryWeekdays.shalom.map(String),
    },
    weekdaySlots: weekdays.map((_, index) => ({
      enabled: Object.hasOwn(calendar, index + 1),
      slots: asSlots(calendar[index + 1]),
    })),
    exceptions: Object.entries(object(data['overridesByDate']))
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([date, value]) => {
        const row = object(value);
        return {
          date,
          reason: scalar(row['reason']),
          points: scalar(row['capacityPoints']),
          closed: row['isClosed'] === true,
        };
      }),
    reservations: object(data['reservedPointsByDate']),
  };
}

export function readDraft(
  form: URLSearchParams,
  section: Section,
  draft: Draft,
) {
  const value = (key: string) => form.get(key)?.trim() ?? '';
  const flagged = (key: string) => form.get(key) === 'yes';
  function count(key: string, limit: number) {
    const raw = value(key);
    const size = Number(raw);
    if (!/^\d{1,3}$/u.test(raw) || size > limit)
      throw new RangeError('El formulario tiene demasiadas filas.');
    return size;
  }
  if (section === 'settings') {
    draft.whatsapp = value('whatsapp');
    for (const key of locationKeys) draft.location[key] = value(key);
    for (const key of Object.keys(draft.texts)) draft.texts[key] = value(key);
  }
  if (section === 'delivery') {
    for (const key of locationKeys) draft.location[key] = value(key);
    draft.weekdays = {
      pickup: form.getAll('pickup'),
      shalom: form.getAll('shalom'),
    };
    draft.deliveryRanges = weekdays.map(
      (_, i) => [value('from' + i), value('to' + i)] as const,
    );
  }
  if (section === 'checkout' || section === 'delivery')
    draft.fields = Array.from({ length: count('count', 40) }, (_, i) => ({
      id: value('id' + i),
      label: value('label' + i),
      hint: value('hint' + i),
      icon: value('icon' + i),
      scope: value('scope' + i),
      inputType: value('inputType' + i),
      required: flagged('required' + i),
      multiline: flagged('multiline' + i),
      enabled: flagged('enabled' + i),
    }));
  if (section === 'capacity') {
    draft.horizon = value('horizon');
    draft.lead = value('lead');
    draft.points = weekdays.map((_, i) => value('points' + i));
    draft.slots = value('slots');
    draft.weekdays = {
      pickup: form.getAll('pickup'),
      shalom: form.getAll('shalom'),
    };
    draft.weekdaySlots = weekdays.map((_, i) => ({
      enabled: flagged('custom' + i),
      slots: value('slots' + i),
    }));
    draft.exceptions = Array.from({ length: count('count', 365) }, (_, i) => ({
      date: value('date' + i),
      reason: value('reason' + i),
      points: value('exceptionPoints' + i),
      closed: flagged('closed' + i),
    }));
  }
}

const numberValue = (value: string) =>
  /^-?\d+(?:\.\d+)?$/u.test(value) && Number.isFinite(Number(value))
    ? Number(value)
    : value;
const slotValues = (value: string) =>
  value
    .split(/\r?\n/u)
    .map((slot) => slot.trim())
    .filter(Boolean);
export function deliveryHours(slots: string) {
  const values = slotValues(slots);
  return [
    values[0]?.slice(0, 5) ?? '',
    values.at(-1)?.slice(-5) ?? '',
  ] as const;
}

function hourlySlots(start: string, end: string) {
  const time = /^(?:[01]\d|2[0-3]):[0-5]\d$/u;
  if (!time.test(start) || !time.test(end) || start >= end)
    throw new RangeError(
      'Indica un horario de inicio y fin válido para cada día de recojo.',
    );
  const minutes = (value: string) =>
    Number(value.slice(0, 2)) * 60 + Number(value.slice(3));
  const clock = (minute: number) =>
    [Math.floor(minute / 60), minute % 60]
      .map((value) => String(value).padStart(2, '0'))
      .join(':');
  const finish = minutes(end);
  const slots = [];
  for (let cursor = minutes(start); cursor < finish; cursor += 60)
    slots.push(clock(cursor) + ' - ' + clock(Math.min(finish, cursor + 60)));
  return slots.join('\n');
}

export function deliveryDocuments(draft: Draft) {
  if (
    new Set(draft.weekdays.pickup).size !== draft.weekdays.pickup.length ||
    new Set(draft.weekdays.shalom).size !== draft.weekdays.shalom.length ||
    [...draft.weekdays.pickup, ...draft.weekdays.shalom].some(
      (day) => !/^[1-7]$/u.test(day),
    )
  )
    throw new RangeError('Revisa los días de entrega.');
  if (!draft.weekdays.pickup.length || !draft.weekdays.shalom.length)
    throw new RangeError(
      'Selecciona al menos un día para cada forma de entrega.',
    );
  const pickupSlots = draft.weekdaySlots.flatMap((entry, index) => {
    const day = index + 1;
    const original = slotValues(entry.enabled ? entry.slots : draft.slots);
    if (!draft.weekdays.pickup.includes(String(day)))
      return entry.enabled ? [[day, original]] : [];
    const range =
      draft.deliveryRanges?.[index] ?? deliveryHours(original.join('\n'));
    const previous = deliveryHours(original.join('\n'));
    const slots =
      original.length && range[0] === previous[0] && range[1] === previous[1]
        ? original
        : slotValues(hourlySlots(...range));
    return [[day, slots]];
  });
  const settings = contentDocument(draft);
  return {
    settings_payload: {
      pickupLocation: settings.pickupLocation,
      checkoutFields: settings.checkoutFields,
    },
    schedule_payload: {
      deliveryWeekdays: {
        pickup: draft.weekdays.pickup.map(Number),
        shalom: draft.weekdays.shalom.map(Number),
      },
      pickupTimeSlotsByWeekday: Object.fromEntries(pickupSlots),
    },
  };
}

function contentDocument(draft: Draft) {
  return {
    whatsappNumber: draft.whatsapp,
    texts: Object.fromEntries(
      Object.entries(draft.texts).filter(([, text]) => text !== ''),
    ),
    checkoutFields: draft.fields,
    pickupLocation: Object.fromEntries(
      Object.entries(draft.location)
        .filter(([, value]) => value !== '')
        .map(([key, value]) => [
          key,
          key === 'latitude' || key === 'longitude'
            ? numberValue(value)
            : value,
        ]),
    ),
  };
}
export function documentFor(section: Section, draft: Draft) {
  if (section !== 'capacity') return contentDocument(draft);

  const dates = new Set(draft.exceptions.map(({ date }) => date));
  if (dates.size !== draft.exceptions.length)
    throw new RangeError('Cada fecha debe aparecer una sola vez.');
  return {
    timezone: 'America/Lima',
    horizonDays: numberValue(draft.horizon),
    minimumLeadDays: numberValue(draft.lead),
    weeklyCapacityPoints: Object.fromEntries(
      draft.points.map((value, index) => [index + 1, numberValue(value)]),
    ),
    pickupTimeSlots: slotValues(draft.slots),
    deliveryWeekdays: {
      pickup: draft.weekdays.pickup.map(numberValue),
      shalom: draft.weekdays.shalom.map(numberValue),
    },
    pickupTimeSlotsByWeekday: Object.fromEntries(
      draft.weekdaySlots.flatMap(({ enabled, slots }, index) =>
        enabled ? [[index + 1, slotValues(slots)]] : [],
      ),
    ),
    overridesByDate: Object.fromEntries(
      draft.exceptions.map(({ date, closed, points, reason }) => [
        date,
        {
          isClosed: closed,
          reason,
          ...(points === '' ? {} : { capacityPoints: numberValue(points) }),
        },
      ]),
    ),
    reservedPointsByDate: draft.reservations,
  };
}
