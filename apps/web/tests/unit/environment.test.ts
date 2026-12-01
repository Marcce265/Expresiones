import { describe, expect, it } from 'vitest';
import { validateBuildEnvironment } from '../../scripts/environment.mjs';

describe('aislamiento del build', () => {
  it.each(['local', 'preview', 'staging'])('acepta el entorno %s', (stage) => {
    expect(validateBuildEnvironment({ APP_STAGE: stage })).toBe(stage);
  });

  it('usa local cuando no se indica un entorno', () => {
    expect(validateBuildEnvironment({})).toBe('local');
  });

  it.each(['production', 'otro', ''])('rechaza el entorno %j', (stage) => {
    expect(() => validateBuildEnvironment({ APP_STAGE: stage })).toThrow(
      'APP_STAGE',
    );
  });

  it('rechaza variables de Supabase en el build sin exponer sus valores', () => {
    expect(() =>
      validateBuildEnvironment({
        APP_STAGE: 'preview',
        PUBLIC_SUPABASE_URL: '',
        LANG: 'es_PE',
      }),
    ).not.toThrow();
    for (const name of [
      'PUBLIC_SUPABASE_URL',
      'SUPABASE_SERVICE_ROLE_KEY',
      'SUPABASE_SECRET_KEY',
    ]) {
      expect(() =>
        validateBuildEnvironment({
          APP_STAGE: 'preview',
          [name]: 'valor-privado',
        }),
      ).toThrow(/^El build de Fase 1 debe estar aislado de Supabase\.$/);
    }
  });
});
