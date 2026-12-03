\set ON_ERROR_STOP on
begin;
\ir fase4-rollback-catalog-attributes.sql
\ir fase4-rollback-capacity-closures.sql
set local role anon;
do $$
declare
  snapshot jsonb := public.get_public_storefront_snapshot_v1();
begin
  if snapshot ->> 'schemaVersion' is distinct from '1'
     or (snapshot -> 'capacity') ? 'closedDates'
     or exists (select from jsonb_array_elements(snapshot -> 'families') as row where row ? 'attributes')
     or exists (select from jsonb_array_elements(snapshot -> 'variants') as row where row ? 'attributes')
  then
    raise exception 'El snapshot no volvió al contrato público anterior';
  end if;
end;
$$;
rollback;
select 'Rollback de proyecciones comprobado' as result;
