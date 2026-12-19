declare const civilDateBrand: unique symbol;

/** A Gregorian calendar date in yyyy-MM-dd form. It represents no instant. */
export type CivilDate = string & { readonly [civilDateBrand]: true };
export type DeliveryMethod = 'pickup' | 'shalom';

export interface ProductionDayOverride {
  readonly capacityPoints?: number;
  readonly isClosed: boolean;
  /** Cierre parcial: ese día no se ofrece solo el recojo o solo el envío por Shalom. */
  readonly closedMethods?: readonly DeliveryMethod[];
  readonly reason?: string;
}

/** Las entregas en agencia Shalom son siempre de 6:00 a 7:00 p. m.; la tienda elige qué días. */
export const shalomDeliveryHours = Object.freeze({
  from: '18:00',
  to: '19:00',
  label: 'entre las 6:00 p. m. y 7:00 p. m.',
});

export interface CapacitySnapshot {
  readonly source: 'legacy' | 'public';
  readonly weeklyCapacityPoints: Readonly<Partial<Record<number, number>>>;
  readonly deliveryWeekdays: Readonly<
    Record<DeliveryMethod, readonly number[]>
  >;
  readonly pickupTimeSlots: readonly string[];
  readonly pickupTimeSlotsByWeekday: Readonly<
    Partial<Record<number, readonly string[]>>
  >;
  readonly reservedPointsByDate: Readonly<Record<string, number>>;
  readonly overridesByDate: Readonly<Record<string, ProductionDayOverride>>;
  readonly availablePointsByDate: Readonly<Record<string, number>>;
  readonly horizonDays: number;
  readonly timezone: 'America/Lima';
  readonly updatedAt: string | null;
}

export interface ProductionPlanInput {
  readonly requiredPoints: number;
  readonly minimumLeadDays: number;
  readonly now: Date;
  readonly desiredDate?: CivilDate;
}

export interface ProductionDayAllocation {
  readonly date: CivilDate;
  readonly points: number;
  readonly capacityBeforeAllocation: number;
}

export interface ProductionPlan {
  readonly status:
    'available' | 'noCapacity' | 'outsideBookingWindow' | 'invalidRequest';
  readonly requiredPoints: number;
  readonly scheduledPoints: number;
  readonly unscheduledPoints: number;
  readonly notBefore: CivilDate;
  readonly completionDate: CivilDate | null;
  readonly requestedDate: CivilDate | null;
  readonly allocations: readonly ProductionDayAllocation[];
  readonly message: string;
  readonly isAvailable: boolean;
}

const dayMilliseconds = 86_400_000;
const maximumHorizonDays = 365;
const fallbackWeeklyCapacity = Object.freeze({
  1: 24,
  2: 24,
  3: 24,
  4: 24,
  5: 24,
  6: 12,
  7: 0,
});
const fallbackDeliveryWeekdays = {
  pickup: Object.freeze([1, 2, 3, 4, 5, 6]),
  shalom: Object.freeze([1, 6]),
};
const fallbackPickupSlots = Object.freeze(
  Array.from({ length: 11 }, (_, index) => {
    const from = String(7 + index).padStart(2, '0');
    const to = String(8 + index).padStart(2, '0');
    return `${from}:00 - ${to}:00`;
  }),
);

const limaFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Lima',
  calendar: 'gregory',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
});

export function parseCivilDate(value: unknown): CivilDate | null {
  if (
    typeof value !== 'string' ||
    value.length !== 10 ||
    !/^\d{4}-\d{2}-\d{2}$/.test(value)
  ) {
    return null;
  }
  if (value.startsWith('0000')) return null;
  const instant = new Date(`${value}T00:00:00Z`);
  if (
    !Number.isFinite(instant.getTime()) ||
    instant.toISOString().slice(0, 10) !== value
  ) {
    return null;
  }
  return value as CivilDate;
}

function requireCivilDate(value: string): CivilDate {
  const date = parseCivilDate(value);
  if (date === null)
    throw new RangeError('Fecha fuera del calendario admitido.');
  return date;
}

export function addCivilDays(date: CivilDate, days: number): CivilDate {
  if (!Number.isSafeInteger(days))
    throw new RangeError('La cantidad de días debe ser un entero.');
  const instant = Date.parse(`${date}T00:00:00Z`) + days * dayMilliseconds;
  return requireCivilDate(new Date(instant).toISOString().slice(0, 10));
}

/** ISO weekday, Monday = 1 and Sunday = 7. */
export function civilWeekday(date: CivilDate): number {
  return new Date(`${date}T00:00:00Z`).getUTCDay() || 7;
}

export function limaDateTime(instant: Date): {
  date: CivilDate;
  minuteOfDay: number;
} {
  const parts = Object.fromEntries(
    limaFormatter
      .formatToParts(instant)
      .map(({ type, value }) => [type, value]),
  );
  return {
    date: requireCivilDate(
      `${parts['year']!.padStart(4, '0')}-${parts['month']}-${parts['day']}`,
    ),
    minuteOfDay: Number(parts['hour']) * 60 + Number(parts['minute']),
  };
}

function asRecord(value: unknown): Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function integer(value: unknown, fallback: number): number {
  let parsed = fallback;
  if (typeof value === 'number') parsed = Math.trunc(value);
  if (typeof value === 'string' && /^[+-]?\d+$/.test(value.trim()))
    parsed = Number(value);
  return Number.isSafeInteger(parsed) ? parsed : fallback;
}

function dateValues<T>(
  value: unknown,
  transform: (value: unknown) => T,
): Record<string, T> {
  return Object.fromEntries(
    Object.entries(asRecord(value))
      .filter(([key]) => parseCivilDate(key) !== null)
      .map(([key, input]) => [key, transform(input)]),
  );
}

function nonNegativePoints(value: unknown): number {
  return Math.max(0, integer(value, 0));
}

function timeSlots(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const slots = new Set<string>();
  for (const item of value as unknown[]) {
    if (typeof item !== 'string') continue;
    const slot = item.trim();
    const range =
      /^((?:[01]\d|2[0-3]):[0-5]\d)\s*-\s*((?:[01]\d|2[0-3]):[0-5]\d)$/.exec(
        slot,
      );
    if (range && range[1]! < range[2]!) slots.add(slot);
  }
  return [...slots];
}

function slotStart(slot: string): number {
  return Number(slot.slice(0, 2)) * 60 + Number(slot.slice(3, 5));
}

function overrideFor(value: unknown): ProductionDayOverride {
  const entry = asRecord(value);
  const reason =
    typeof entry['reason'] === 'string' ? entry['reason'].trim() : '';
  const closedMethods = Array.isArray(entry['closedMethods'])
    ? [
        ...new Set(
          (entry['closedMethods'] as unknown[]).filter(
            (method): method is DeliveryMethod =>
              method === 'pickup' || method === 'shalom',
          ),
        ),
      ]
    : [];
  return {
    isClosed: entry['isClosed'] === true,
    ...(closedMethods.length ? { closedMethods } : {}),
    ...(entry['capacityPoints'] == null
      ? {}
      : { capacityPoints: nonNegativePoints(entry['capacityPoints']) }),
    ...(reason ? { reason } : {}),
  };
}

function normalizedWeekdays(value: unknown): number[] {
  if (!Array.isArray(value)) return [];
  return [
    ...new Set(
      (value as unknown[])
        .map((day) => integer(day, 0))
        .filter((day) => day >= 1 && day <= 7),
    ),
  ].sort((a, b) => a - b);
}

function updatedAt(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? new Date(timestamp).toISOString() : null;
}

/** Accepts legacy availability.data or the aggregate capacity document from the public RPC. */
export function normalizeCapacitySnapshot(
  value: unknown,
  source: CapacitySnapshot['source'] = 'legacy',
): CapacitySnapshot {
  const input = asRecord(value);
  const weekly = new Map<number, number>();
  for (const [key, points] of Object.entries(
    asRecord(input['weeklyCapacityPoints']),
  )) {
    const day = integer(key, 0);
    if (day >= 1 && day <= 7) weekly.set(day, nonNegativePoints(points));
  }
  const delivery = asRecord(input['deliveryWeekdays']);
  function deliverySchedule(method: DeliveryMethod): readonly number[] {
    const configured = delivery[method];
    const days = normalizedWeekdays(configured);
    return days.length ||
      (source === 'public' && Array.isArray(configured) && !configured.length)
      ? days
      : fallbackDeliveryWeekdays[method];
  }

  const rawSlots = input['pickupTimeSlots'];
  const generalSlots = timeSlots(rawSlots);
  const pickupTimeSlotsByWeekday: Partial<Record<number, readonly string[]>> =
    {};
  for (const [key, value] of Object.entries(
    asRecord(input['pickupTimeSlotsByWeekday']),
  )) {
    const day = integer(key, 0);
    if (day < 1 || day > 7) continue;
    const slots = timeSlots(value);
    if (
      slots.length ||
      (source === 'public' && Array.isArray(value) && !value.length)
    ) {
      pickupTimeSlotsByWeekday[day] = slots.sort(
        (left, right) => slotStart(left) - slotStart(right),
      );
    }
  }

  const overridesByDate: Record<string, ProductionDayOverride> = {};
  if (source === 'legacy') {
    for (const [date, value] of Object.entries(
      asRecord(input['overridesByDate']),
    )) {
      if (
        parseCivilDate(date) !== null &&
        value !== null &&
        typeof value === 'object' &&
        !Array.isArray(value)
      ) {
        overridesByDate[date] = overrideFor(value);
      }
    }
  } else {
    // La tienda lee `availability.data` tal cual: los cierres que guarda el panel están en
    // `overridesByDate` (todo el día o por tipo de entrega). La capacidad interna no se expone.
    for (const [date, value] of Object.entries(
      asRecord(input['overridesByDate']),
    )) {
      if (parseCivilDate(date) === null) continue;
      const override = overrideFor(value);
      if (override.isClosed || override.closedMethods?.length)
        overridesByDate[date] = {
          isClosed: override.isClosed,
          ...(override.closedMethods ? { closedMethods: override.closedMethods } : {}),
        };
    }
    if (Array.isArray(input['closedDates'])) {
      for (const value of input['closedDates']) {
        const date = parseCivilDate(value);
        if (date !== null) overridesByDate[date] = { isClosed: true };
      }
    }
  }
  const horizonDays = Math.min(
    maximumHorizonDays,
    Math.max(1, integer(input['horizonDays'], 120)),
  );
  return {
    source,
    weeklyCapacityPoints: weekly.size
      ? Object.fromEntries(weekly)
      : fallbackWeeklyCapacity,
    deliveryWeekdays: {
      pickup: deliverySchedule('pickup'),
      shalom: deliverySchedule('shalom'),
    },
    pickupTimeSlots:
      generalSlots.length ||
      (source === 'public' && Array.isArray(rawSlots) && !rawSlots.length)
        ? generalSlots
        : fallbackPickupSlots,
    pickupTimeSlotsByWeekday,
    reservedPointsByDate:
      source === 'legacy'
        ? dateValues(input['reservedPointsByDate'], nonNegativePoints)
        : {},
    overridesByDate,
    availablePointsByDate:
      source === 'public'
        ? dateValues(input['availablePointsByDate'], nonNegativePoints)
        : {},
    horizonDays,
    timezone: 'America/Lima',
    updatedAt: updatedAt(input['updatedAt']),
  };
}

/** Gross configured capacity before reservations. The public RPC only supplies net exceptions. */
export function capacityFor(
  snapshot: CapacitySnapshot,
  date: CivilDate,
): number {
  const override = snapshot.overridesByDate[date];
  if (override?.isClosed) return 0;
  return (
    override?.capacityPoints ??
    snapshot.weeklyCapacityPoints[civilWeekday(date)] ??
    0
  );
}

export function reservedFor(
  snapshot: CapacitySnapshot,
  date: CivilDate,
): number {
  return snapshot.reservedPointsByDate[date] ?? 0;
}

export function availableFor(
  snapshot: CapacitySnapshot,
  date: CivilDate,
): number {
  return (
    snapshot.availablePointsByDate[date] ??
    Math.max(0, capacityFor(snapshot, date) - reservedFor(snapshot, date))
  );
}

export function deliveryWeekdaysFor(
  snapshot: CapacitySnapshot,
  method: DeliveryMethod,
): readonly number[] {
  return snapshot.deliveryWeekdays[method];
}

export function pickupSlotsForDate(
  snapshot: CapacitySnapshot,
  date: CivilDate,
  now?: Date,
): readonly string[] {
  const slots =
    snapshot.pickupTimeSlotsByWeekday[civilWeekday(date)] ??
    snapshot.pickupTimeSlots;
  if (now === undefined) return slots;
  const clock = limaDateTime(now);
  if (date < clock.date) return [];
  if (date === clock.date)
    return slots.filter((slot) => slotStart(slot) > clock.minuteOfDay);
  return slots;
}

export function isDeliveryDateSelectable(
  snapshot: CapacitySnapshot,
  method: DeliveryMethod,
  date: CivilDate,
  now: Date,
  earliestDate?: CivilDate,
): boolean {
  const today = limaDateTime(now).date;
  return (
    date >= today &&
    !snapshot.overridesByDate[date]?.isClosed &&
    !snapshot.overridesByDate[date]?.closedMethods?.includes(method) &&
    (earliestDate === undefined || date >= earliestDate) &&
    date <= addCivilDays(today, snapshot.horizonDays) &&
    deliveryWeekdaysFor(snapshot, method).includes(civilWeekday(date)) &&
    (method === 'shalom' || pickupSlotsForDate(snapshot, date, now).length > 0)
  );
}

export function planProduction(
  snapshot: CapacitySnapshot,
  input: ProductionPlanInput,
): ProductionPlan {
  if (
    !Number.isSafeInteger(input.requiredPoints) ||
    !Number.isSafeInteger(input.minimumLeadDays)
  ) {
    throw new RangeError(
      'Los puntos y los días de preparación deben ser enteros seguros.',
    );
  }

  const requiredPoints = Math.max(0, input.requiredPoints);
  const today = limaDateTime(input.now).date;
  const notBefore = addCivilDays(today, Math.max(0, input.minimumLeadDays));
  const requestedDate = input.desiredDate ?? null;
  const allocations: ProductionDayAllocation[] = [];
  let remaining = requiredPoints;

  function result(
    status: ProductionPlan['status'],
    message: string,
    completionDate: CivilDate | null = null,
  ): ProductionPlan {
    return {
      status,
      requiredPoints,
      scheduledPoints: requiredPoints - remaining,
      unscheduledPoints: remaining,
      notBefore,
      completionDate,
      requestedDate,
      allocations,
      message,
      isAvailable: status === 'available',
    };
  }

  if (requestedDate !== null && requestedDate < notBefore) {
    return result(
      'invalidRequest',
      'La fecha está antes del tiempo mínimo de preparación.',
    );
  }
  const horizonEnd = addCivilDays(today, snapshot.horizonDays);
  if (requestedDate !== null && requestedDate > horizonEnd) {
    return result(
      'outsideBookingWindow',
      'La fecha está fuera de la ventana de reservas.',
    );
  }

  const end = requestedDate ?? horizonEnd;
  for (let date = notBefore; date <= end; date = addCivilDays(date, 1)) {
    if (requiredPoints === 0) {
      // A net zero in the public projection can be a closure or a full day.
      if (
        (snapshot.availablePointsByDate[date] ?? capacityFor(snapshot, date)) >
        0
      ) {
        return result('available', '', date);
      }
      continue;
    }
    const available = availableFor(snapshot, date);
    if (available === 0) continue;
    const points = Math.min(available, remaining);
    allocations.push({ date, points, capacityBeforeAllocation: available });
    remaining -= points;
    if (remaining === 0) return result('available', '', date);
  }

  if (requiredPoints === 0) {
    return result(
      'noCapacity',
      'No hay un día de atención disponible en ese rango.',
    );
  }
  return result(
    'noCapacity',
    requestedDate === null
      ? 'No hay capacidad suficiente dentro de la ventana publicada.'
      : 'La carga disponible no alcanza para terminar en la fecha elegida.',
  );
}
