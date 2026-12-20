-- Libro de Reclamaciones Virtual (D.S. N° 011-2011-PCM y modificatorias; Ley N° 29571; Ley N° 31435).
-- Cada hoja se guarda con número correlativo y fecha del servidor; se conserva al menos 2 años.
-- El visitante solo puede registrar hojas mediante submit_complaint (valida cada campo y limita por IP).
-- Solo un admin con MFA puede leerlas y registrar la respuesta (plazo legal: 15 días hábiles).

create sequence if not exists public.complaints_seq;
revoke all on sequence public.complaints_seq from public, anon, authenticated;

create table if not exists public.complaints (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  created_at timestamptz not null default now(),
  kind text not null check (kind in ('reclamo', 'queja')),
  consumer_name text not null check (char_length(consumer_name) between 3 and 120 and consumer_name !~ '[<>{}]'),
  doc_type text not null check (doc_type in ('DNI', 'CE', 'Pasaporte')),
  doc_number text not null check (doc_number ~ '^[A-Za-z0-9]{6,15}$'),
  address text not null check (char_length(address) between 5 and 200 and address !~ '[<>{}]'),
  phone text not null check (phone ~ '^[0-9+() -]{6,24}$'),
  email text not null check (char_length(email) <= 120 and email ~* '^[^@\s<>]+@[^@\s<>]+\.[a-z]{2,}$'),
  is_minor boolean not null default false,
  guardian_name text check (guardian_name is null or (char_length(guardian_name) between 3 and 120 and guardian_name !~ '[<>{}]')),
  good_type text not null check (good_type in ('producto', 'servicio')),
  amount numeric(10, 2) check (amount is null or (amount >= 0 and amount <= 100000)),
  good_description text not null check (char_length(good_description) between 3 and 300 and good_description !~ '[<>{}]'),
  detail text not null check (char_length(detail) between 10 and 2000 and detail !~ '[<>{}]'),
  request text not null check (char_length(request) between 3 and 1000 and request !~ '[<>{}]'),
  status text not null default 'pendiente' check (status in ('pendiente', 'respondido')),
  response text check (response is null or (char_length(response) <= 3000 and response !~ '[<>{}]')),
  responded_at timestamptz,
  constraint complaints_minor_guardian check (not is_minor or guardian_name is not null)
);
create index if not exists complaints_created_idx on public.complaints (created_at desc);

alter table public.complaints enable row level security;
revoke all on public.complaints from public, anon, authenticated;
grant select on public.complaints to authenticated;
grant update (status, response, responded_at) on public.complaints to authenticated;

drop policy if exists complaints_admin_read on public.complaints;
create policy complaints_admin_read on public.complaints
  for select to authenticated using ((select app_private.can_admin_write()));
drop policy if exists complaints_admin_respond on public.complaints;
create policy complaints_admin_respond on public.complaints
  for update to authenticated
  using ((select app_private.can_admin_write()))
  with check ((select app_private.can_admin_write()));

-- Registro público de una hoja. Devuelve el número y la fecha oficial para la constancia.
create or replace function public.submit_complaint(p jsonb)
returns table (code text, created_at timestamptz)
language plpgsql
volatile
security definer
set search_path = ''
as $$
declare
  n bigint;
  c text;
  t timestamptz := now();
  v_amount numeric;
begin
  if p is null or jsonb_typeof(p) <> 'object' then
    raise exception using errcode = '22023', message = 'Hoja inválida.';
  end if;
  if not app_private.take_rate_limit('reclamos', 5, 3600) then
    raise exception using errcode = '54000', message = 'Demasiadas hojas desde este dispositivo. Intenta más tarde o escríbenos por WhatsApp.';
  end if;
  begin
    v_amount := nullif(btrim(coalesce(p ->> 'amount', '')), '')::numeric;
  exception when others then
    raise exception using errcode = '22023', message = 'El monto no es válido.';
  end;

  -- Primero se valida al insertar (con un código provisional) y solo entonces se toma el
  -- número correlativo: un intento inválido no deja huecos en la numeración.
  c := 'tmp-' || gen_random_uuid()::text;
  insert into public.complaints (
    code, created_at, kind, consumer_name, doc_type, doc_number, address, phone, email,
    is_minor, guardian_name, good_type, amount, good_description, detail, request
  ) values (
    c, t,
    lower(btrim(coalesce(p ->> 'kind', ''))),
    btrim(coalesce(p ->> 'consumer_name', '')),
    btrim(coalesce(p ->> 'doc_type', '')),
    upper(btrim(coalesce(p ->> 'doc_number', ''))),
    btrim(coalesce(p ->> 'address', '')),
    btrim(coalesce(p ->> 'phone', '')),
    lower(btrim(coalesce(p ->> 'email', ''))),
    coalesce((p ->> 'is_minor')::boolean, false),
    nullif(btrim(coalesce(p ->> 'guardian_name', '')), ''),
    lower(btrim(coalesce(p ->> 'good_type', ''))),
    v_amount,
    btrim(coalesce(p ->> 'good_description', '')),
    btrim(coalesce(p ->> 'detail', '')),
    btrim(coalesce(p ->> 'request', ''))
  );
  n := nextval('public.complaints_seq');
  update public.complaints set code = 'LR-' || to_char(t at time zone 'America/Lima', 'YYYY') || '-' || lpad(n::text, 6, '0')
  where public.complaints.code = c
  returning public.complaints.code into c;
  return query select c, t;
exception
  when check_violation or not_null_violation or invalid_text_representation then
    raise exception using errcode = '22023', message = 'Revisa los datos de la hoja: hay un campo incompleto o con caracteres no permitidos.';
end;
$$;
revoke all on function public.submit_complaint(jsonb) from public, anon, authenticated;
grant execute on function public.submit_complaint(jsonb) to anon, authenticated;
