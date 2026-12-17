import { defineEnvVars } from '@sveltejs/kit/env';

// Valores en `.env` (ignorado por Git). La clave publicable es pública por diseño.
export const variables = defineEnvVars({
	PUBLIC_SUPABASE_URL: { public: true, static: true },
	PUBLIC_SUPABASE_PUBLISHABLE_KEY: { public: true, static: true }
});
