import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { checkPublicSeed, publicCatalogFields } from '../catalog_seed_publico.mjs';

const { seed } = await checkPublicSeed();
const tables = [
  ['categories', 'categories'],
  ['families', 'families'],
  ['variants', 'variants'],
  ['familyTiers', 'family_price_tiers'],
  ['variantTiers', 'variant_price_tiers'],
];
const source = JSON.stringify(seed).replaceAll("'", "''");
const rows = tables.map(([key, table]) => {
  const fields = publicCatalogFields[key];
  return `insert into public.${table} (${fields})
    select ${fields} from jsonb_populate_recordset(null::public.${table}, ('${source}'::jsonb)->'${key}');`;
});

const sql = `
begin;
do $$ begin
  if inet_server_port() <> 5432 or exists (select from public.families) then
    raise exception 'El benchmark necesita Supabase local vacío.';
  end if;
end $$;
delete from public.categories;
${rows.join('\n')}
explain (analyze, format json) select public.get_public_storefront_snapshot_v1();
select octet_length(public.get_public_storefront_snapshot_v1()::text) as bytes;
rollback;
`;
const output = execFileSync('psql', [
  '-XqAt', '-h', '127.0.0.1', '-p', '54322', '-U', 'postgres', '-d', 'postgres', '-v', 'ON_ERROR_STOP=1',
], {
  input: sql,
  encoding: 'utf8',
  env: { PATH: process.env.PATH, PGPASSWORD: 'postgres', PGCONNECT_TIMEOUT: '4' },
});
const separator = output.lastIndexOf(']');
const [plan] = JSON.parse(output.slice(0, separator + 1));
const bytes = Number(output.slice(separator + 1).trim());
assert.ok(bytes > 0 && bytes <= 262144, 'El snapshot supera 256 KiB.');
assert.ok(plan['Execution Time'] <= 1000, 'La consulta superó 1 s en la base de pruebas.');
console.log(JSON.stringify({ catalog: seed.version, bytes, queryMs: plan['Execution Time'] }));
