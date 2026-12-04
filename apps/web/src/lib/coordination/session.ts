import type { Agency } from './directory';
import { coordinationSessionKey, type readContacts } from './form';
import type { DeliverySelection } from './protocol';

export type Handoff = {
  cart: string;
  selection: DeliverySelection;
  contacts: ReturnType<typeof readContacts>['contacts'];
  destination: string;
  agency?: Agency;
  whatsappNumber?: string;
  validatedAt: number;
};

const calendar = new Intl.DateTimeFormat('es-PE', {
  dateStyle: 'full',
  timeZone: 'UTC',
});
export const dateLabel = (date: string) =>
  calendar.format(new Date(date + 'T12:00:00Z'));

export function handoff(): Handoff | null {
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
