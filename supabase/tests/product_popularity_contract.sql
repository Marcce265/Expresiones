begin;
create extension if not exists pgtap with schema extensions;
select plan(2);
select ok(not has_table_privilege('anon','public.product_popularity','SELECT,INSERT,UPDATE,DELETE')
  and not has_table_privilege('authenticated','public.product_popularity','INSERT,UPDATE,DELETE'),
  'la popularidad solo se conserva para lecturas administrativas');
select ok(not has_function_privilege('anon','public.record_product_popularity(text,text,integer)','EXECUTE')
  and not has_function_privilege('authenticated','public.record_product_popularity(text,text,integer)','EXECUTE')
  and not has_function_privilege('anon','metrics_private.record_product_popularity_internal(text,text,integer)','EXECUTE')
  and not has_function_privilege('authenticated','metrics_private.record_product_popularity_internal(text,text,integer)','EXECUTE'),
  'la analítica deshabilitada no acepta escrituras desde clientes');
select * from finish();
rollback;
