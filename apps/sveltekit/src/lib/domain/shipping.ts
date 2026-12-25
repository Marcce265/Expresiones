/**
 * Transporte y embalaje de Shalom: lo cambia la dueña en Entregas y se guarda en `availability.data.shalomCost`.
 * La base aplica las mismas reglas (`app_private.shalom_cost_cents`): si no coincidieran, la cotización no se envía.
 */
export interface ShalomCost {
	/** Pedido corriente, en céntimos. */
	cents: number;
	/** Pedido grande, en céntimos. */
	bulkCents: number;
	/** Unidades desde las que el pedido es grande. */
	bulkFrom: number;
}

/** Lo que se cobra mientras no se haya guardado otro monto. */
export const defaultShalomCost: ShalomCost = { cents: 500, bulkCents: 700, bulkFrom: 100 };

/** Límites que aceptan el panel, la tienda y la base. */
export const shalomCostLimits = { maxSoles: 1000, minFrom: 2, maxFrom: 100_000 } as const;

function centsOr(value: unknown, fallback: number): number {
	return typeof value === 'number' && value >= 0 && value <= shalomCostLimits.maxSoles ? Math.round(value * 100) : fallback;
}

export function shalomCostFrom(availability: Record<string, unknown> | null | undefined): ShalomCost {
	const raw = availability?.['shalomCost'];
	const saved = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? (raw as Record<string, unknown>) : {};
	const from = saved['bulkFrom'];
	return {
		cents: centsOr(saved['price'], defaultShalomCost.cents),
		bulkCents: centsOr(saved['bulkPrice'], defaultShalomCost.bulkCents),
		bulkFrom:
			typeof from === 'number' && Number.isInteger(from) && from >= shalomCostLimits.minFrom && from <= shalomCostLimits.maxFrom
				? from
				: defaultShalomCost.bulkFrom
	};
}

export function shalomCostCents(cost: ShalomCost, units: number): number {
	if (units <= 0) return 0;
	return units >= cost.bulkFrom ? cost.bulkCents : cost.cents;
}
