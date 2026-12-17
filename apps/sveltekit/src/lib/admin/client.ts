import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from '$app/env/public';

let client: SupabaseClient | null = null;

/** Cliente de Supabase del panel. Solo el código del admin lo importa: la tienda no descarga supabase-js. */
export function adminClient(): SupabaseClient {
	client ??= createClient(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY, {
		auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: false }
	});
	return client;
}

export const supabaseUrl = PUBLIC_SUPABASE_URL;
