import {
  addCivilDays,
  isDeliveryDateSelectable,
  limaDateTime,
  pickupSlotsForDate,
  planProduction,
  type CapacitySnapshot,
  type DeliveryMethod,
} from '../domain/capacity';
import type { DeliveryOption } from './protocol';

export function deliveryOptions(
  capacity: CapacitySnapshot,
  requiredPoints: number,
  minimumLeadDays: number,
  now: Date,
) {
  const dates: Record<DeliveryMethod, DeliveryOption[]> = {
    pickup: [],
    shalom: [],
  };
  const plan = planProduction(capacity, {
    requiredPoints,
    minimumLeadDays,
    now,
  });
  if (!plan.completionDate) return dates;
  const last = addCivilDays(limaDateTime(now).date, capacity.horizonDays);
  for (
    let date = plan.completionDate;
    date <= last;
    date = addCivilDays(date, 1)
  ) {
    if (capacity.overridesByDate[date]?.isClosed) continue;
    if (isDeliveryDateSelectable(capacity, 'pickup', date, now))
      dates.pickup.push({
        date,
        slots: pickupSlotsForDate(capacity, date, now),
      });
    if (isDeliveryDateSelectable(capacity, 'shalom', date, now))
      dates.shalom.push({ date, slots: [] });
  }
  return dates;
}
