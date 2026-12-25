import { defineEnvVars } from '@sveltejs/kit/env';

// Valores en `.env` (ignorado por Git). La clave publicable es pública por diseño.
export const variables = defineEnvVars({
	PUBLIC_SUPABASE_URL: { public: true, static: true },
	PUBLIC_SUPABASE_PUBLISHABLE_KEY: { public: true, static: true },
	// Opcional: ID del proyecto de Microsoft Clarity (mapa de calor). Sin él, Clarity no se carga.
	PUBLIC_CLARITY_ID: { public: true, static: true, schema: (value) => value?.trim() ?? '' },
	// Opcional: ID de medición de Google Analytics (G-…). Sin él, no se carga.
	PUBLIC_GOOGLE_ID: { public: true, static: true, schema: (value) => value?.trim() ?? '' }
});
