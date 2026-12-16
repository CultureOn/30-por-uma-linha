-- 30 POR UMA LINHA — esquema Supabase
-- Correr uma vez no SQL Editor do projeto Supabase.

create extension if not exists pgcrypto with schema extensions;

-- ───────────── Definições (uma linha só) ─────────────
create table if not exists public.settings (
  id int primary key default 1 check (id = 1),
  closes_at timestamptz not null default '2026-12-18 23:59:59 Europe/Lisbon',
  manual_state text not null default 'auto' check (manual_state in ('auto','open','closed')),
  print_adjust int not null default 0,
  updated_at timestamptz not null default now()
);
insert into public.settings (id) values (1) on conflict do nothing;

-- ───────────── Administradores ─────────────
create table if not exists public.admins (
  user_id uuid primary key references auth.users(id) on delete cascade
);

create or replace function public.is_admin() returns boolean
language sql stable security definer set search_path = public as $$
  select exists (select 1 from public.admins where user_id = auth.uid());
$$;

create or replace function public.is_open() returns boolean
language sql stable security definer set search_path = public as $$
  select case s.manual_state
           when 'open' then true
           when 'closed' then false
           else now() < s.closes_at end
  from public.settings s where s.id = 1;
$$;

-- ───────────── Inscrições ─────────────
create sequence if not exists public.passenger_seq start 1;

create table if not exists public.registrations (
  id uuid primary key default gen_random_uuid(),
  passenger_no text not null unique default ('031-' || lpad(nextval('public.passenger_seq')::text, 3, '0')),
  full_name text not null check (char_length(full_name) between 2 and 120),
  passport_name text not null check (char_length(passport_name) between 1 and 40),
  trip boolean not null,
  lunch boolean not null,
  dinner boolean not null,
  consent_at timestamptz not null,
  photo_path text,
  photo_uploaded_at timestamptz,
  edit_token_hash text not null unique,
  client_ip text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Restrições alimentares numa tabela à parte (só o organizador lê)
create table if not exists public.dietary (
  registration_id uuid primary key references public.registrations(id) on delete cascade,
  restrictions text not null check (char_length(restrictions) <= 300)
);

alter table public.settings      enable row level security;
alter table public.admins        enable row level security;
alter table public.registrations enable row level security;
alter table public.dietary       enable row level security;

-- Público: nada direto. Tudo passa por funções. Admin: tudo.
drop policy if exists admin_all_settings on public.settings;
create policy admin_all_settings on public.settings for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists admin_read_admins on public.admins;
create policy admin_read_admins on public.admins for select to authenticated using (public.is_admin());
drop policy if exists admin_all_reg on public.registrations;
create policy admin_all_reg on public.registrations for all to authenticated using (public.is_admin()) with check (public.is_admin());
drop policy if exists admin_all_diet on public.dietary;
create policy admin_all_diet on public.dietary for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- ───────────── Funções públicas ─────────────
-- Estado das inscrições (para o site mostrar aberto/fechado)
create or replace function public.registration_status()
returns json language sql stable security definer set search_path = public as $$
  select json_build_object('open', public.is_open(), 'closes_at', s.closes_at)
  from public.settings s where s.id = 1;
$$;

-- Nova inscrição. Devolve nº de passageiro e um token secreto para a foto.
create or replace function public.register(
  p_full_name text, p_passport_name text,
  p_trip boolean, p_lunch boolean, p_dinner boolean,
  p_dietary text, p_consent boolean, p_hp text default ''
) returns json
language plpgsql volatile security definer set search_path = public, extensions as $$
declare
  v_ip text;
  v_token text;
  v_reg public.registrations;
  v_full text := btrim(regexp_replace(coalesce(p_full_name,''), '\s+', ' ', 'g'));
  v_pass text := btrim(regexp_replace(coalesce(p_passport_name,''), '\s+', ' ', 'g'));
  v_diet text := btrim(coalesce(p_dietary,''));
begin
  if coalesce(p_hp,'') <> '' then raise exception 'pedido inválido'; end if;
  if not public.is_open() then raise exception 'inscricoes_fechadas'; end if;
  if p_consent is not true then raise exception 'consentimento_em_falta'; end if;
  if char_length(v_full) < 2 or char_length(v_full) > 120 then raise exception 'nome_invalido'; end if;
  if char_length(v_pass) < 1 or char_length(v_pass) > 40 then raise exception 'nome_passaporte_invalido'; end if;
  if p_trip is null or p_lunch is null or p_dinner is null then raise exception 'presencas_em_falta'; end if;
  if char_length(v_diet) > 300 then raise exception 'restricoes_longas'; end if;

  -- limite simples contra abuso: 8 inscrições por IP em 10 minutos, 300 no total
  begin
    v_ip := split_part(coalesce((current_setting('request.headers', true)::json ->> 'x-forwarded-for'), ''), ',', 1);
  exception when others then v_ip := ''; end;
  if v_ip <> '' and (select count(*) from public.registrations
                     where client_ip = v_ip and created_at > now() - interval '10 minutes') >= 8 then
    raise exception 'demasiados_pedidos';
  end if;
  if (select count(*) from public.registrations) >= 300 then raise exception 'limite_atingido'; end if;

  v_token := encode(extensions.gen_random_bytes(24), 'hex');
  insert into public.registrations (full_name, passport_name, trip, lunch, dinner, consent_at, edit_token_hash, client_ip)
  values (v_full, v_pass, p_trip, p_lunch, p_dinner, now(), encode(extensions.digest(v_token, 'sha256'), 'hex'), nullif(v_ip,''))
  returning * into v_reg;

  if v_diet <> '' then
    insert into public.dietary (registration_id, restrictions) values (v_reg.id, v_diet);
  end if;

  return json_build_object('passenger_no', v_reg.passenger_no, 'passport_name', v_reg.passport_name, 'token', v_token);
end $$;

-- Ler a própria inscrição com o token (ligação pessoal)
create or replace function public.my_registration(p_token text)
returns json language sql stable security definer set search_path = public, extensions as $$
  select json_build_object(
    'passenger_no', r.passenger_no, 'passport_name', r.passport_name,
    'trip', r.trip, 'lunch', r.lunch, 'dinner', r.dinner,
    'has_photo', r.photo_path is not null, 'open', public.is_open())
  from public.registrations r
  where r.edit_token_hash = encode(extensions.digest(coalesce(p_token,''), 'sha256'), 'hex');
$$;

revoke all on function public.register(text,text,boolean,boolean,boolean,text,boolean,text) from public;
grant execute on function public.register(text,text,boolean,boolean,boolean,text,boolean,text) to anon, authenticated;
grant execute on function public.my_registration(text) to anon, authenticated;
grant execute on function public.registration_status() to anon, authenticated;

-- ───────────── Storage privado das fotos ─────────────
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('photos', 'photos', false, 8388608, array['image/jpeg','image/png','image/webp'])
on conflict (id) do update set public = false, file_size_limit = 8388608,
  allowed_mime_types = array['image/jpeg','image/png','image/webp'];

-- Só o admin lê/apaga. Os uploads são feitos pela Edge Function (service role).
drop policy if exists photos_admin_read on storage.objects;
create policy photos_admin_read on storage.objects for select to authenticated
  using (bucket_id = 'photos' and public.is_admin());
drop policy if exists photos_admin_delete on storage.objects;
create policy photos_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'photos' and public.is_admin());
