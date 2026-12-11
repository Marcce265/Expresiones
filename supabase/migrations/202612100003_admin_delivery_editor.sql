create function public.admin_save_delivery_v1(expected_version bigint, settings_payload jsonb, schedule_payload jsonb)
returns bigint language plpgsql security definer set search_path = ''
as $$
declare
  settings_data jsonb;
  schedule_data jsonb;
  validated_settings jsonb;
  next_schedule jsonb;
  day text;
begin
  perform storefront_private.lock_version(expected_version);
  if jsonb_typeof(settings_payload) is distinct from 'object'
    or jsonb_typeof(schedule_payload) is distinct from 'object'
    or not (settings_payload ?& array['pickupLocation','checkoutFields'])
    or not (schedule_payload ?& array['deliveryWeekdays','pickupTimeSlotsByWeekday'])
    or settings_payload - array['pickupLocation','checkoutFields'] <> '{}'::jsonb
    or schedule_payload - array['deliveryWeekdays','pickupTimeSlotsByWeekday'] <> '{}'::jsonb
  then
    raise exception using errcode = '22023', message = 'Revisa la ubicación y los días de entrega.';
  end if;

  select data into strict settings_data from public.site_settings where id = 'public' for update;
  select data into strict schedule_data from public.availability where id = 'public' for update;
  validated_settings := settings_payload || jsonb_build_object(
    'whatsappNumber', coalesce(storefront_private.settings_projection(settings_data) ->> 'whatsappNumber','00000000000'),
    'texts', '{}'::jsonb
  );
  next_schedule := schedule_data || schedule_payload;
  perform storefront_private.validate_document('settings', validated_settings);
  perform storefront_private.validate_document('capacity', jsonb_build_object(
    'timezone', 'America/Lima',
    'horizonDays', 1,
    'weeklyCapacityPoints', '{"1":0,"2":0,"3":0,"4":0,"5":0,"6":0,"7":0}'::jsonb,
    'reservedPointsByDate', '{}'::jsonb,
    'overridesByDate', '{}'::jsonb,
    'pickupTimeSlots', '[]'::jsonb
  ) || schedule_payload);
  if jsonb_typeof(next_schedule #> '{deliveryWeekdays,pickup}') is distinct from 'array'
    or jsonb_typeof(next_schedule #> '{deliveryWeekdays,shalom}') is distinct from 'array'
    or jsonb_array_length(next_schedule #> '{deliveryWeekdays,pickup}') = 0
    or jsonb_array_length(next_schedule #> '{deliveryWeekdays,shalom}') = 0
  then
    raise exception using errcode = '22023', message = 'Selecciona al menos un día para cada forma de entrega.';
  end if;
  for day in select jsonb_array_elements_text(next_schedule #> '{deliveryWeekdays,pickup}') loop
    if coalesce(jsonb_array_length(next_schedule -> 'pickupTimeSlotsByWeekday' -> day), 0) = 0 then
      raise exception using errcode = '22023', message = 'Define un horario para cada día de recojo.';
    end if;
  end loop;

  if settings_data || settings_payload is distinct from settings_data then
    update public.site_settings set data = settings_data || settings_payload where id = 'public';
  end if;
  if next_schedule is distinct from schedule_data then
    update public.availability set data = next_schedule || jsonb_build_object('updatedAt',now()) where id = 'public';
  end if;
  return (select version from public.catalog_metadata where id = 'public');
end;
$$;

revoke all on function public.admin_save_delivery_v1(bigint,jsonb,jsonb) from public, anon, authenticated;
grant execute on function public.admin_save_delivery_v1(bigint,jsonb,jsonb) to authenticated;
