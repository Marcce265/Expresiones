const migrationStages = new Set(['local', 'preview', 'staging']);
const forbiddenBuildVariable =
  /^(?:PUBLIC_SUPABASE_|SUPABASE_(?:SERVICE_ROLE|SECRET))/;

export function validateBuildEnvironment(environment) {
  const stage = environment.APP_STAGE ?? 'local';
  if (!migrationStages.has(stage)) {
    throw new Error(
      'APP_STAGE debe ser local, preview o staging durante la migración.',
    );
  }
  for (const [name, value] of Object.entries(environment)) {
    if (value && forbiddenBuildVariable.test(name)) {
      throw new Error('El build de Fase 1 debe estar aislado de Supabase.');
    }
  }
  return stage;
}
