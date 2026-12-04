import { parseCivilDate } from '../domain/capacity';
import type { CoordinationDetails } from '../domain/quote';
import type { Handoff } from '../coordination/session';

export function quoteDetails(saved: Handoff): CoordinationDetails {
  const { contacts, agency, selection } = saved;
  return {
    name: contacts.name + ' ' + contacts.surname,
    phone: contacts.phone,
    dni: contacts.dni,
    pickupSlot: selection.slot,
    deliveryMethod: selection.method,
    destination: saved.destination,
    desiredDate: parseCivilDate(selection.date),
    note: contacts.note,
    customFields: contacts.customFields,
    ...(agency
      ? {
          agency: {
            id: agency.id,
            name: agency.name,
            locality: [
              agency.district,
              agency.province,
              agency.department,
            ].join(' · '),
            address: agency.address,
            ...(agency.latitude != null && agency.longitude != null
              ? {
                  coordinates: [agency.latitude, agency.longitude] as const,
                }
              : {}),
          },
        }
      : {}),
  };
}

export function whatsappLinks(url: string, fallback: string) {
  // Leave room for intermediaries that truncate long query strings.
  return url.length <= 1800
    ? { href: url, useIntro: false }
    : { href: fallback, useIntro: true };
}
