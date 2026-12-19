import fc from 'fast-check';
import { describe, expect, test } from 'vitest';
import fixture from '../fixtures/dart/capacity_fixture.json';
import {
  addCivilDays,
  availableFor,
  capacityFor,
  civilWeekday,
  deliveryWeekdaysFor,
  isDeliveryDateSelectable,
  limaDateTime,
  normalizeCapacitySnapshot,
  parseCivilDate,
  pickupSlotsForDate,
  planProduction,
  reservedFor,
} from '../../src/lib/domain/capacity';

const tuesday = new Date('2026-12-01T15:00:00Z');
const civil = (value: string) => parseCivilDate(value)!;

describe('paridad Dart de capacidad', () => {
  test.each(fixture.snapshots)(
    'normaliza y consulta el calendario $name',
    (scenario) => {
      const snapshot = normalizeCapacitySnapshot(scenario.input);
      const { source, availablePointsByDate, ...normalized } = snapshot;
      expect(source).toBe('legacy');
      expect(availablePointsByDate).toEqual({});
      expect(normalized).toEqual(scenario.normalized);
      for (const [key, expected] of Object.entries(scenario.days)) {
        const date = civil(key);
        const weekday = civilWeekday(date);
        expect({
          weekday,
          capacity: capacityFor(snapshot, date),
          reserved: reservedFor(snapshot, date),
          available: availableFor(snapshot, date),
          pickup: deliveryWeekdaysFor(snapshot, 'pickup').includes(weekday),
          shalom: deliveryWeekdaysFor(snapshot, 'shalom').includes(weekday),
          pickupTimeSlots: pickupSlotsForDate(snapshot, date),
        }).toEqual(expected);
      }
    },
  );

  test.each(fixture.plans)(
    'reproduce todos los campos del plan $input.name',
    ({ input, expected }) => {
      const scenario = fixture.snapshots.find(
        ({ name }) => name === input.snapshot,
      )!;
      const desiredDate =
        input.desiredDate === undefined ? undefined : civil(input.desiredDate);
      expect(
        planProduction(normalizeCapacitySnapshot(scenario.input), {
          now: new Date(input.now),
          requiredPoints: input.requiredPoints,
          minimumLeadDays: input.minimumLeadDays,
          ...(desiredDate === undefined ? {} : { desiredDate }),
        }),
      ).toEqual(expected);
    },
  );

  test.each(fixture.clocks)(
    'reproduce la hora de tienda a las $instant UTC',
    ({ instant, expected }) => {
      expect(limaDateTime(new Date(instant))).toEqual(expected);
    },
  );
});

describe('fechas civiles y agenda pública', () => {
  test.each([
    null,
    20261201,
    '',
    '2026-12-1',
    '2026/12/01',
    '2026-12-01\n',
    '0000-12-01',
    '2026-13-01',
    '2026-02-29',
  ])('rechaza la fecha civil inválida %s', (value) =>
    expect(parseCivilDate(value)).toBeNull(),
  );

  test('valida aritmética y conserva días bisiestos y cambios de año', () => {
    expect(addCivilDays(civil('2028-02-28'), 1)).toBe('2028-02-29');
    expect(addCivilDays(civil('2028-03-01'), -1)).toBe('2028-02-29');
    expect(addCivilDays(civil('2099-12-31'), 1)).toBe('2100-01-01');
    expect(addCivilDays(civil('0099-12-31'), 1)).toBe('0100-01-01');
    expect(() => addCivilDays(civil('2026-12-01'), 0.5)).toThrow(RangeError);
    expect(() => addCivilDays(civil('0001-01-01'), -1)).toThrow(RangeError);
  });

  test('filtra la hora de recojo al minuto local de Lima', () => {
    const snapshot = normalizeCapacitySnapshot({
      pickupTimeSlots: ['07:00 - 08:00', '10:00 - 11:00', '11:00 - 12:00'],
      pickupTimeSlotsByWeekday: { 3: ['15:00 - 16:00', '08:00 - 09:00'] },
    });
    expect(pickupSlotsForDate(snapshot, civil('2026-11-30'), tuesday)).toEqual(
      [],
    );
    expect(pickupSlotsForDate(snapshot, civil('2026-12-01'), tuesday)).toEqual([
      '11:00 - 12:00',
    ]);
    expect(
      pickupSlotsForDate(
        snapshot,
        civil('2026-12-01'),
        new Date('2026-12-01T14:59:59Z'),
      ),
    ).toEqual(['10:00 - 11:00', '11:00 - 12:00']);
    expect(pickupSlotsForDate(snapshot, civil('2026-12-02'), tuesday)).toEqual([
      '08:00 - 09:00',
      '15:00 - 16:00',
    ]);
  });

  test('valida el horizonte inclusivo, anticipación, días habilitados y última hora', () => {
    const snapshot = normalizeCapacitySnapshot({
      horizonDays: 4,
      deliveryWeekdays: { pickup: [2, 3, 6], shalom: [2, 6] },
      pickupTimeSlots: ['09:00 - 10:00'],
    });
    expect(
      isDeliveryDateSelectable(
        snapshot,
        'pickup',
        civil('2026-11-30'),
        tuesday,
      ),
    ).toBe(false);
    expect(
      isDeliveryDateSelectable(
        snapshot,
        'pickup',
        civil('2026-12-01'),
        tuesday,
      ),
    ).toBe(false);
    expect(
      isDeliveryDateSelectable(
        snapshot,
        'shalom',
        civil('2026-12-01'),
        tuesday,
      ),
    ).toBe(true);
    expect(
      isDeliveryDateSelectable(
        snapshot,
        'shalom',
        civil('2026-12-02'),
        tuesday,
      ),
    ).toBe(false);
    expect(
      isDeliveryDateSelectable(
        snapshot,
        'pickup',
        civil('2026-12-02'),
        tuesday,
        civil('2026-12-03'),
      ),
    ).toBe(false);
    expect(
      isDeliveryDateSelectable(
        snapshot,
        'pickup',
        civil('2026-12-02'),
        tuesday,
        civil('2026-12-02'),
      ),
    ).toBe(true);
    expect(
      isDeliveryDateSelectable(
        snapshot,
        'shalom',
        civil('2026-12-05'),
        tuesday,
      ),
    ).toBe(true);
    expect(
      isDeliveryDateSelectable(
        snapshot,
        'shalom',
        civil('2026-12-06'),
        tuesday,
      ),
    ).toBe(false);
  });

  test('respeta días y franjas explícitamente desactivados en el contrato público', () => {
    const snapshot = normalizeCapacitySnapshot(
      {
        deliveryWeekdays: { pickup: [2, 3], shalom: [] },
        pickupTimeSlots: [],
        pickupTimeSlotsByWeekday: {
          2: [],
          3: ['07:00 - 08:00'],
          4: ['mal configurado'],
        },
      },
      'public',
    );
    expect(pickupSlotsForDate(snapshot, civil('2026-12-01'))).toEqual([]);
    expect(pickupSlotsForDate(snapshot, civil('2026-12-02'))).toEqual([
      '07:00 - 08:00',
    ]);
    expect(pickupSlotsForDate(snapshot, civil('2026-12-03'))).toEqual([]);
    expect(
      isDeliveryDateSelectable(
        snapshot,
        'shalom',
        civil('2026-12-01'),
        tuesday,
      ),
    ).toBe(false);
    expect(
      isDeliveryDateSelectable(
        snapshot,
        'pickup',
        civil('2026-12-01'),
        tuesday,
      ),
    ).toBe(false);
  });

  test('normaliza configuraciones defectuosas y limita la ventana al contrato publicado', () => {
    expect(normalizeCapacitySnapshot(null)).toEqual(
      normalizeCapacitySnapshot([]),
    );
    const snapshot = normalizeCapacitySnapshot(
      {
        horizonDays: 550,
        deliveryWeekdays: { pickup: ['error'], shalom: null },
        pickupTimeSlots: ['incorrecto', null],
        pickupTimeSlotsByWeekday: { 0: ['14:00 - 15:00'] },
      },
      'public',
    );
    expect(snapshot.horizonDays).toBe(365);
    expect(deliveryWeekdaysFor(snapshot, 'pickup')).toEqual([1, 2, 3, 4, 5, 6]);
    expect(deliveryWeekdaysFor(snapshot, 'shalom')).toEqual([1, 6]);
    expect(pickupSlotsForDate(snapshot, civil('2026-12-01'))).toHaveLength(11);
    expect(
      normalizeCapacitySnapshot({ horizonDays: '9007199254740992' })
        .horizonDays,
    ).toBe(120);
    expect(
      normalizeCapacitySnapshot({
        overridesByDate: { '2026-12-01': null, '2026-12-02': [] },
      }).overridesByDate,
    ).toEqual({});
  });

  test('usa el neto del RPC para días publicados y conserva el cero explícito', () => {
    const snapshot = normalizeCapacitySnapshot(
      {
        weeklyCapacityPoints: { 2: 8, 3: 0, 4: 6 },
        reservedPointsByDate: { '2026-12-03': 6 },
        overridesByDate: { '2026-12-03': { isClosed: true } },
        availablePointsByDate: {
          '2026-12-01': 0,
          '2026-12-02': 2,
          '2026-02-29': 20,
        },
      },
      'public',
    );
    expect(snapshot.reservedPointsByDate).toEqual({});
    // Como el original (production_capacity.dart:114): la tienda respeta los cierres guardados.
    expect(snapshot.overridesByDate).toEqual({ '2026-12-03': { isClosed: true } });
    expect(snapshot.availablePointsByDate).toEqual({
      '2026-12-01': 0,
      '2026-12-02': 2,
    });
    expect(availableFor(snapshot, civil('2026-12-01'))).toBe(0);
    expect(availableFor(snapshot, civil('2026-12-02'))).toBe(2);
    expect(availableFor(snapshot, civil('2026-12-03'))).toBe(0);
    expect(
      planProduction(snapshot, {
        requiredPoints: 0,
        minimumLeadDays: 0,
        now: tuesday,
      }).completionDate,
    ).toBe('2026-12-02');
    expect(
      planProduction(snapshot, {
        requiredPoints: 5,
        minimumLeadDays: 0,
        now: tuesday,
      }).allocations,
    ).toEqual([
      { date: '2026-12-02', points: 2, capacityBeforeAllocation: 2 },
      { date: '2026-12-08', points: 3, capacityBeforeAllocation: 8 },
    ]);
  });

  test('rechaza entradas de producción que no son enteros seguros', () => {
    const snapshot = normalizeCapacitySnapshot({});
    expect(() =>
      planProduction(snapshot, {
        requiredPoints: Infinity,
        minimumLeadDays: 0,
        now: tuesday,
      }),
    ).toThrow(RangeError);
    expect(() =>
      planProduction(snapshot, {
        requiredPoints: 1,
        minimumLeadDays: 0.5,
        now: tuesday,
      }),
    ).toThrow(RangeError);
  });
});

describe('propiedades de fechas y capacidad', () => {
  test('sumar y restar días mantiene la fecha y rota el día de semana', () => {
    const anchor = civil('2000-01-01');
    fc.assert(
      fc.property(
        fc.integer({ min: -9000, max: 50_000 }),
        fc.integer({ min: -500, max: 500 }),
        (offset, days) => {
          const date = addCivilDays(anchor, offset);
          const shifted = addCivilDays(date, days);
          expect(parseCivilDate(shifted)).toBe(shifted);
          expect(addCivilDays(shifted, -days)).toBe(date);
          expect(civilWeekday(shifted)).toBe(
            ((((civilWeekday(date) - 1 + days) % 7) + 7) % 7) + 1,
          );
        },
      ),
      { seed: 4312, numRuns: 250 },
    );
  });

  test('convierte instantes modernos a hora de Lima con independencia de la zona del navegador', () => {
    fc.assert(
      fc.property(
        fc.integer({ min: Date.UTC(2000, 0, 1), max: Date.UTC(2070, 0, 1) }),
        (instant) => {
          const utc = new Date(instant - 5 * 60 * 60 * 1000);
          expect(limaDateTime(new Date(instant))).toEqual({
            date: utc.toISOString().slice(0, 10),
            minuteOfDay: utc.getUTCHours() * 60 + utc.getUTCMinutes(),
          });
        },
      ),
      { seed: 6503, numRuns: 220 },
    );
  });

  test('distribuye puntos de forma cronológica, no excede el neto y conserva el total', () => {
    const day = fc.record({
      capacity: fc.integer({ min: 0, max: 24 }),
      reserved: fc.integer({ min: 0, max: 15 }),
      isClosed: fc.boolean(),
    });
    const horizonDays = 6;
    fc.assert(
      fc.property(
        fc.array(day, {
          minLength: horizonDays + 1,
          maxLength: horizonDays + 1,
        }),
        fc.integer({ min: 0, max: 120 }),
        fc.integer({ min: 0, max: horizonDays }),
        fc.integer({ min: 0, max: horizonDays }),
        (days, requiredPoints, minimumLeadDays, desiredOffset) => {
          const first = civil('2026-12-01');
          const dates = days.map((_, offset) => addCivilDays(first, offset));
          const calendar = days.map(({ capacity, reserved, isClosed }) => ({
            gross: isClosed ? 0 : capacity,
            net: isClosed ? 0 : Math.max(0, capacity - reserved),
          }));
          const snapshot = normalizeCapacitySnapshot({
            horizonDays,
            overridesByDate: Object.fromEntries(
              days.map(({ capacity, isClosed }, offset) => [
                dates[offset],
                { capacityPoints: capacity, isClosed },
              ]),
            ),
            reservedPointsByDate: Object.fromEntries(
              days.map(({ reserved }, offset) => [dates[offset], reserved]),
            ),
          });
          const plan = planProduction(snapshot, {
            requiredPoints,
            minimumLeadDays,
            now: tuesday,
            desiredDate: dates[desiredOffset]!,
          });
          expect(plan.notBefore).toBe(dates[minimumLeadDays]);
          expect(plan.requestedDate).toBe(dates[desiredOffset]);
          expect(plan.scheduledPoints + plan.unscheduledPoints).toBe(
            requiredPoints,
          );
          if (desiredOffset < minimumLeadDays) {
            expect(plan.status).toBe('invalidRequest');
            expect(plan.allocations).toEqual([]);
            return;
          }
          const window = calendar.slice(minimumLeadDays, desiredOffset + 1);
          if (requiredPoints === 0) {
            const opening = window.findIndex(({ gross }) => gross > 0);
            expect(plan.completionDate).toBe(
              opening === -1 ? null : dates[opening + minimumLeadDays],
            );
            expect(plan.allocations).toEqual([]);
            return;
          }
          const totalPoints = window.reduce((total, { net }) => total + net, 0);
          expect(plan.scheduledPoints).toBe(
            Math.min(requiredPoints, totalPoints),
          );
          expect(plan.isAvailable).toBe(totalPoints >= requiredPoints);
          let previous = '';
          let allocated = 0;
          for (const allocation of plan.allocations) {
            const offset = dates.indexOf(allocation.date);
            expect(offset).toBeGreaterThanOrEqual(minimumLeadDays);
            expect(offset).toBeLessThanOrEqual(desiredOffset);
            expect(allocation.date > previous).toBe(true);
            expect(allocation.capacityBeforeAllocation).toBe(
              calendar[offset]!.net,
            );
            expect(allocation.points).toBe(
              Math.min(requiredPoints - allocated, calendar[offset]!.net),
            );
            allocated += allocation.points;
            previous = allocation.date;
          }
          expect(plan.scheduledPoints).toBe(allocated);
          expect(plan.completionDate).toBe(plan.isAvailable ? previous : null);
        },
      ),
      { seed: 4205, numRuns: 300 },
    );
  });
});
