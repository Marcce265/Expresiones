revoke all on function public.can_admin_write(), public.is_aal2(),
  public.set_catalog_audit_fields(), public.set_update_audit_fields()
  from public, anon, authenticated;
grant execute on function public.can_admin_write(), public.is_aal2() to authenticated;

create or replace function storefront_private.pick_fields(document jsonb, keys text[])
returns jsonb language sql immutable set search_path = ''
as $$
  select coalesce(jsonb_object_agg(key, field), '{}'::jsonb)
  from unnest(keys) key cross join lateral (select document -> key as field) allowed
  where case key
    when 'weeklyCapacityPoints' then jsonb_typeof(field) = 'object'
      and not exists (select from jsonb_each(case when jsonb_typeof(field)='object' then field else '{}'::jsonb end)
        where key !~ '^[1-7]$' or jsonb_typeof(value)<>'number' or value #>> '{}' !~ '^[0-9]{1,9}$')
    when 'deliveryWeekdays' then jsonb_typeof(field) = 'object'
      and not exists (select from jsonb_each(case when jsonb_typeof(field)='object' then field else '{}'::jsonb end)
        where key not in ('pickup','shalom') or value::text !~ '^\[([1-7](, [1-7])*)?\]$')
    when 'pickupTimeSlots' then storefront_private.valid_slots(field)
    when 'pickupTimeSlotsByWeekday' then jsonb_typeof(field) = 'object'
      and not exists (select from jsonb_each(case when jsonb_typeof(field)='object' then field else '{}'::jsonb end)
        where key !~ '^[1-7]$' or not storefront_private.valid_slots(value))
    else jsonb_typeof(field) in ('string','number','boolean','null')
  end;
$$;
