import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from '$app/env/public';
import { PublicMetrics } from './index';

/** Instancia de la visita: lleva la cuenta de vistas y búsquedas ya enviadas. */
export const metrics = new PublicMetrics({
	config: { url: PUBLIC_SUPABASE_URL, publishableKey: PUBLIC_SUPABASE_PUBLISHABLE_KEY },
});
