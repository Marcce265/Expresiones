import { PUBLIC_SUPABASE_PUBLISHABLE_KEY, PUBLIC_SUPABASE_URL } from '$app/env/public';
import { checkSupabaseConfig } from './supabase.ts';

/**
 * Configuración pública de Supabase, ya revisada. Si la clave es privada o falta algo, `url` y `key`
 * quedan vacías: ninguna llamada usa la clave rechazada y el motivo queda en `check` y en la consola.
 */
const check = checkSupabaseConfig(PUBLIC_SUPABASE_URL, PUBLIC_SUPABASE_PUBLISHABLE_KEY);
if (!check.ok && typeof console !== 'undefined') console.error(`[supabase] ${check.message}`);

export const supabaseCheck = check;
export const supabaseUrl = check.ok ? PUBLIC_SUPABASE_URL.trim() : '';
export const supabasePublishableKey = check.ok ? PUBLIC_SUPABASE_PUBLISHABLE_KEY.trim() : '';
