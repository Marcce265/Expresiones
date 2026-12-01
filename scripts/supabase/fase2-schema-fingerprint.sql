-- OID-independent inventory for comparing the source and a disposable restore.
set search_path = pg_catalog;

with schemas as (
  select oid, nspname, nspowner, nspacl
  from pg_namespace
  where nspname in ('public', 'auth', 'storage', 'supabase_migrations')
), relations as (
  select c.*, s.nspname
  from pg_class c join schemas s on s.oid = c.relnamespace
  where c.relkind in ('r', 'p', 'v', 'm', 'f', 'S')
), routines as (
  select p.*, s.nspname, pg_get_function_identity_arguments(p.oid) as arguments
  from pg_proc p join schemas s on s.oid = p.pronamespace
  where p.prokind in ('f', 'p', 'w')
), columns as (
  select r.nspname, r.relname, row_number() over (partition by a.attrelid order by a.attnum) as ordinal, a.attname, a.atttypid, a.atttypmod,
    a.attnotnull, a.attidentity, a.attgenerated, a.attcollation, a.attacl,
    pg_get_expr(d.adbin, d.adrelid) as default_value
  from relations r join pg_attribute a on a.attrelid = r.oid
  left join pg_attrdef d on d.adrelid = a.attrelid and d.adnum = a.attnum
  where a.attnum > 0 and not a.attisdropped and r.relkind <> 'S'
), acl as (
  select 'schema' as kind, nspname::text as name, coalesce(nspacl, acldefault('n', nspowner)) as entries
  from schemas
  union all
  select 'relation', format('%I.%I', nspname, relname),
    coalesce(relacl, acldefault((case relkind when 'S' then 's' else 'r' end)::"char", relowner))
  from relations
  union all
  select 'column', format('%I.%I.%I', nspname, relname, attname), attacl
  from columns where attacl is not null
  union all
  select 'routine', format('%I.%I(%s)', nspname, proname, arguments),
    coalesce(proacl, acldefault('f', proowner))
  from routines
  union all
  select 'default', format('%I:%s:%I', pg_get_userbyid(d.defaclrole), d.defaclobjtype,
    coalesce(s.nspname, 'all schemas')), d.defaclacl
  from pg_default_acl d left join schemas s on s.oid = d.defaclnamespace
  where d.defaclnamespace = 0 or s.oid is not null
), objects(kind, item) as (
  select 'schemas', jsonb_build_array(nspname, pg_get_userbyid(nspowner)) from schemas
  union all
  select 'relations', jsonb_build_array(nspname, relname, relkind, relpersistence,
    pg_get_userbyid(relowner), relrowsecurity, relforcerowsecurity, relreplident,
    case when relkind in ('v', 'm') then pg_get_viewdef(oid, true) end,
    case when relkind = 'p' then pg_get_partkeydef(oid) end,
    pg_get_expr(relpartbound, oid))
  from relations
  union all
  select 'columns', jsonb_build_array(c.nspname, c.relname, c.ordinal, c.attname,
    format_type(c.atttypid, c.atttypmod), c.attnotnull, c.attidentity, c.attgenerated,
    c.default_value, cn.nspname, col.collname)
  from columns c left join pg_collation col on col.oid = c.attcollation
  left join pg_namespace cn on cn.oid = col.collnamespace
  union all
  select 'constraints', jsonb_build_array(r.nspname, r.relname, c.conname, c.contype,
    pg_get_constraintdef(c.oid, true), c.convalidated, c.condeferrable, c.condeferred)
  from pg_constraint c join relations r on r.oid = c.conrelid
  union all
  select 'indexes', jsonb_build_array(r.nspname, r.relname, i.relname,
    pg_get_indexdef(x.indexrelid), x.indisvalid, x.indisready, x.indisreplident)
  from pg_index x join relations r on r.oid = x.indrelid
  join pg_class i on i.oid = x.indexrelid
  union all
  select 'triggers', jsonb_build_array(r.nspname, r.relname, t.tgname,
    pg_get_triggerdef(t.oid, true), t.tgenabled)
  from pg_trigger t join relations r on r.oid = t.tgrelid where not t.tgisinternal
  union all
  select 'event_triggers', jsonb_build_array(e.evtname, e.evtevent, e.evtenabled, e.evttags,
    e.evtfoid::regprocedure::text, pg_get_userbyid(e.evtowner))
  from pg_event_trigger e
  union all
  select 'routines', jsonb_build_array(nspname, proname, arguments, pg_get_functiondef(oid),
    pg_get_userbyid(proowner), prosecdef, proconfig)
  from routines
  union all
  select 'grants', jsonb_build_array(a.kind, a.name,
    pg_get_userbyid(g.grantor), case when g.grantee = 0 then 'PUBLIC' else pg_get_userbyid(g.grantee) end,
    g.privilege_type, g.is_grantable)
  from acl a cross join lateral aclexplode(a.entries) g
  union all
  select 'policies', jsonb_build_array(r.nspname, r.relname, p.polname, p.polcmd, p.polpermissive,
    array(select case when role_id = 0 then 'PUBLIC' else pg_get_userbyid(role_id) end
      from unnest(p.polroles) role_id order by 1),
    pg_get_expr(p.polqual, p.polrelid), pg_get_expr(p.polwithcheck, p.polrelid))
  from pg_policy p join relations r on r.oid = p.polrelid
  union all
  select 'publications', jsonb_build_array(pubname, puballtables, pubinsert,
    pubupdate, pubdelete, pubtruncate, pubviaroot, pg_get_userbyid(pubowner))
  from pg_publication
  union all
  select 'publication_tables', jsonb_build_array(p.pubname, p.schemaname, p.tablename, p.attnames, p.rowfilter)
  from pg_publication_tables p join schemas s on s.nspname = p.schemaname
  union all
  select 'extensions', jsonb_build_array(e.extname, n.nspname, e.extversion, pg_get_userbyid(e.extowner))
  from pg_extension e join pg_namespace n on n.oid = e.extnamespace
)
select jsonb_object_agg(kind, items order by kind) from (
  select kind, jsonb_agg(item order by item::text collate "C") as items
  from objects group by kind
) stable;
