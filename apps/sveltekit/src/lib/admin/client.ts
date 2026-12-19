import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { supabasePublishableKey, supabaseUrl as configuredUrl } from '#lib/config/public.ts';

let client: SupabaseClient | null = null;

/** Cliente de Supabase del panel. Solo el código del admin lo importa: la tienda no descarga supabase-js. */
export function adminClient(): SupabaseClient {
	client ??= createClient(configuredUrl, supabasePublishableKey, {
		auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
	});
	return client;
}

export const supabaseUrl = configuredUrl;
