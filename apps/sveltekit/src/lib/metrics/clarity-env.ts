import { PUBLIC_CLARITY_ID } from '$app/env/public';
import { validClarityId } from './clarity.ts';

/** ID del proyecto de Clarity (`PUBLIC_CLARITY_ID` en `.env`); `null` si no existe o no es válido. */
export const configuredClarityId: string | null = validClarityId(PUBLIC_CLARITY_ID);
