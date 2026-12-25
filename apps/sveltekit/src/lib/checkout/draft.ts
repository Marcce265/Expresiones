import { parseCivilDate, type CivilDate } from '#lib/domain/capacity.ts';
import type { CoordinationDetails } from '#lib/domain/quote.ts';
import { sanitizeCustomFields, sanitizeText } from '#lib/domain/validation.ts';
import type { DeliveryMethod } from './fields';
import { limitDetail } from './shalom';

/** Misma clave que Flutter (`AppStore._detailsKey`). */
export const DRAFT_KEY = 'expresiones.coordination.v1';
/** Versión de los textos legales vigente (`kCurrentLegalPolicyVersion`). */
export const LEGAL_POLICY_VERSION = '2026-12-PE-3';
export const LEGAL_ACCEPTED_VIA = 'web_dos_casillas_separadas';

/** `CoordinationDetails` de Flutter: lo último que la persona envió en «Datos». */
export interface CoordinationDraft {
	name: string;
	phone: string;
	deliveryMethod: DeliveryMethod;
	destination: string;
	shalomAgencyId: string;
	shalomAgencyName: string;
	shalomAgencyAddress: string;
	shalomAgencyLocality: string;
	shalomAgencyLatitude: number | null;
	shalomAgencyLongitude: number | null;
	/** Límite de paquete de esa agencia, como lo publica Shalom. */
	shalomAgencyReceives: string;
	desiredDate: CivilDate | null;
	note: string;
	customFields: Readonly<Record<string, string>>;
	termsAcceptedAt: string | null;
	privacyAcceptedAt: string | null;
	legalPolicyVersion: string | null;
	legalAcceptedVia: string | null;
	/** Cuándo envió su última cotización desde este equipo: a quien vuelve se le saluda por su nombre. */
	quotedAt: string | null;
}

export const firstWord = (name: string): string => name.trim().split(/\s+/u)[0] ?? '';

export function emptyDraft(): CoordinationDraft {
	return {
		name: '',
		phone: '',
		deliveryMethod: 'pickup',
		destination: '',
		shalomAgencyId: '',
		shalomAgencyName: '',
		shalomAgencyAddress: '',
		shalomAgencyLocality: '',
		shalomAgencyLatitude: null,
		shalomAgencyLongitude: null,
		shalomAgencyReceives: '',
		desiredDate: null,
		note: '',
		customFields: {},
		termsAcceptedAt: null,
		privacyAcceptedAt: null,
		legalPolicyVersion: null,
		legalAcceptedVia: null,
		quotedAt: null,
	};
}

function str(value: unknown, maxLength: number, allowNewlines = false): string {
	return sanitizeText(typeof value === 'string' ? value : value == null ? '' : String(value), {
		maxLength,
		allowNewlines,
	});
}

function coordinate(value: unknown): number | null {
	return typeof value === 'number' && Number.isFinite(value) ? value : null;
}

function timestamp(value: unknown): string | null {
	if (typeof value !== 'string') return null;
	const parsed = Date.parse(value);
	return Number.isFinite(parsed) ? new Date(parsed).toISOString() : null;
}

/** `CoordinationDetails.fromJson`: tolera cualquier contenido guardado. */
export function parseDraft(value: unknown): CoordinationDraft {
	if (value === null || typeof value !== 'object' || Array.isArray(value)) return emptyDraft();
	const json = value as Record<string, unknown>;
	const rawFields = json['customFields'];
	const fields: Record<string, string> = {};
	if (rawFields !== null && typeof rawFields === 'object' && !Array.isArray(rawFields)) {
		for (const [key, entry] of Object.entries(rawFields)) {
			const label = key.trim();
			const text = entry === null || entry === undefined ? '' : String(entry).trim();
			if (label !== '' && text !== '') fields[label] = text;
		}
	}
	const rawDate = typeof json['desiredDate'] === 'string' ? json['desiredDate'].slice(0, 10) : '';
	return {
		name: str(json['name'], 120),
		phone: str(json['phone'], 24),
		deliveryMethod: json['deliveryMethod'] === 'shalom' ? 'shalom' : 'pickup',
		destination: str(json['destination'], 160),
		shalomAgencyId: str(json['shalomAgencyId'], 80),
		shalomAgencyName: str(json['shalomAgencyName'], 140),
		shalomAgencyAddress: str(json['shalomAgencyAddress'], 220),
		shalomAgencyLocality: str(json['shalomAgencyLocality'], 140),
		shalomAgencyLatitude: coordinate(json['shalomAgencyLatitude']),
		shalomAgencyLongitude: coordinate(json['shalomAgencyLongitude']),
		shalomAgencyReceives: str(json['shalomAgencyReceives'], 60),
		desiredDate: parseCivilDate(rawDate),
		note: str(json['note'], 500, true),
		customFields: sanitizeCustomFields(fields),
		termsAcceptedAt: timestamp(json['termsAcceptedAt']),
		privacyAcceptedAt: timestamp(json['privacyAcceptedAt']),
		legalPolicyVersion: json['legalPolicyVersion'] == null ? null : str(json['legalPolicyVersion'], 40),
		legalAcceptedVia: json['legalAcceptedVia'] == null ? null : str(json['legalAcceptedVia'], 80),
		quotedAt: timestamp(json['quotedAt']),
	};
}

export function readDraft(storage: Pick<Storage, 'getItem'> | null): CoordinationDraft {
	try {
		const raw = storage?.getItem(DRAFT_KEY);
		return raw ? parseDraft(JSON.parse(raw)) : emptyDraft();
	} catch {
		return emptyDraft();
	}
}

export function writeDraft(storage: Pick<Storage, 'setItem'> | null, draft: CoordinationDraft): void {
	try {
		storage?.setItem(DRAFT_KEY, JSON.stringify(parseDraft(draft)));
	} catch {
		// Almacenamiento lleno o bloqueado: el borrador se pierde en silencio.
	}
}

export const PICKUP_SLOT_LABEL = 'Horario de recojo';
export const DNI_LABEL = 'DNI';

/** Convierte el borrador al formato que usa el mensaje de WhatsApp (`quote.ts`). */
export function draftToDetails(draft: CoordinationDraft): CoordinationDetails {
	const fields = { ...draft.customFields };
	const dni = fields[DNI_LABEL];
	const slot = fields[PICKUP_SLOT_LABEL];
	delete fields[DNI_LABEL];
	delete fields[PICKUP_SLOT_LABEL];
	const hasAgency = draft.deliveryMethod === 'shalom' && draft.shalomAgencyId !== '';
	return {
		name: draft.name,
		phone: draft.phone,
		...(dni ? { dni } : {}),
		...(slot ? { pickupSlot: slot } : {}),
		deliveryMethod: draft.deliveryMethod,
		destination: draft.destination,
		...(hasAgency
			? {
					agency: {
						id: draft.shalomAgencyId,
						name: draft.shalomAgencyName,
						locality: draft.shalomAgencyLocality,
						address: draft.shalomAgencyAddress,
						...(draft.shalomAgencyReceives !== '' ? { limit: limitDetail(draft.shalomAgencyReceives) } : {}),
						...(draft.shalomAgencyLatitude !== null && draft.shalomAgencyLongitude !== null
							? { coordinates: [draft.shalomAgencyLatitude, draft.shalomAgencyLongitude] as const }
							: {}),
					},
				}
			: {}),
		desiredDate: draft.desiredDate,
		note: draft.note,
		customFields: fields,
	};
}
