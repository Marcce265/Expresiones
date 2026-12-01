import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { createClient } from '@supabase/supabase-js';

const { SUPABASE_TEST_URL: url, SUPABASE_TEST_PUBLISHABLE_KEY: key } =
  process.env;
assert.ok(
  url === 'http://127.0.0.1:54321' || url === 'http://localhost:54321',
  'La integración requiere la API local de Supabase en el puerto 54321.',
);
assert.ok(key, 'Falta la clave pública de la instancia local.');
const api = createClient(url, key, {
  auth: {
    autoRefreshToken: false,
    persistSession: false,
    detectSessionInUrl: false,
  },
  global: {
    fetch: (input, options) => fetch(input, { ...options, redirect: 'error' }),
  },
});
afterEach(() => api.removeAllChannels());

async function readSettings() {
  const { data, error } = await api
    .from('site_settings')
    .select('id,data')
    .eq('id', 'public')
    .single();
  assert.equal(error, null);
  assert.equal(data.id, 'public');
  return data.data;
}

test('anon puede leer la configuración y versión pública de una base recién migrada', async () => {
  assert.deepEqual(await readSettings(), {});
  const { data, error } = await api
    .from('catalog_metadata')
    .select('id,version')
    .eq('id', 'public')
    .single();
  assert.equal(error, null);
  assert.equal(data.id, 'public');
  assert.ok(Number.isInteger(data.version) && data.version >= 1);
});

test('anon no puede modificar la configuración pública ni consultar la lista de admins', async () => {
  const original = await readSettings();
  const update = await api
    .from('site_settings')
    .update({ data: { test: true } })
    .eq('id', 'public');
  assert.equal(update.error?.code, '42501');
  assert.deepEqual(await readSettings(), original);

  const admins = await api.from('admins').select('user_id');
  assert.equal(admins.error?.code, '42501');
  assert.equal(admins.data, null);
});
