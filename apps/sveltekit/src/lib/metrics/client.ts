import { supabasePublishableKey, supabaseUrl } from '#lib/config/public.ts';
import { PublicMetrics } from './index';

/** Instancia de la visita: lleva la cuenta de vistas y búsquedas ya enviadas. */
export const metrics = new PublicMetrics({
	config: { url: supabaseUrl, publishableKey: supabasePublishableKey },
});
