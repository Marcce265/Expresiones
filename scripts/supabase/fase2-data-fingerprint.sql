\set ON_ERROR_STOP on
begin isolation level repeatable read read only;
set local time zone 'UTC';
set local datestyle = 'ISO, YMD';
set local intervalstyle = 'postgres';
set local extra_float_digits = 3;

-- Incluye tablas vacías, materializadas y particiones sin duplicar filas heredadas.
select format(
  $sql$
    select jsonb_build_object(
      'kind', 'table',
      'schema', %L,
      'name', %L,
      'rows', count(*),
      'sha256', encode(sha256(convert_to(
        coalesce(string_agg(row_hash, '' order by row_hash collate "C"), ''), 'UTF8'
      )), 'hex')
    )
    from (
      select encode(sha256(convert_to(to_jsonb(row_data)::text, 'UTF8')), 'hex') as row_hash
      from only %I.%I as row_data
    ) as hashed_rows
  $sql$,
  n.nspname, c.relname, n.nspname, c.relname
)
from pg_catalog.pg_class as c
join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
where c.relkind in ('r', 'm')
  and n.nspname !~ '^pg_'
  and n.nspname <> 'information_schema'
order by n.nspname collate "C", c.relname collate "C"
\gexec

select format(
  $sql$
    select jsonb_build_object(
      'kind', 'sequence',
      'schema', %L,
      'name', %L,
      'last_value', last_value,
      'is_called', is_called
    )
    from %I.%I
  $sql$,
  n.nspname, c.relname, n.nspname, c.relname
)
from pg_catalog.pg_class as c
join pg_catalog.pg_namespace as n on n.oid = c.relnamespace
where c.relkind = 'S'
  and n.nspname !~ '^pg_'
  and n.nspname <> 'information_schema'
order by n.nspname collate "C", c.relname collate "C"
\gexec

commit;
