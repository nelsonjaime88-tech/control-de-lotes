-- =====================================================================
--  Control de lotes · esquema de base de datos para Supabase
--  Ejecútalo una sola vez en: Supabase > SQL Editor > New query > Run
--  Es seguro volver a ejecutarlo: no borra datos.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Usuarios y roles ----------
create table if not exists public.profiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  email       text,
  name        text not null default '',
  role        text not null default 'consulta' check (role in ('admin','cobro','consulta')),
  active      boolean not null default false,
  created_at  timestamptz not null default now()
);

-- Rol del usuario conectado (null si no existe o está desactivado)
create or replace function public.my_role() returns text
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and active
$$;

-- Cada cuenta nueva crea su perfil. La primera cuenta del sistema queda como
-- administrador activo; las demás quedan como "consulta" pendientes de activar.
create or replace function public.handle_new_user() returns trigger
language plpgsql security definer set search_path = public as $$
declare is_first boolean;
begin
  select not exists (select 1 from public.profiles) into is_first;
  insert into public.profiles (id, email, name, role, active)
  values (new.id, new.email, coalesce(new.raw_user_meta_data->>'name', ''),
          case when is_first then 'admin' else 'consulta' end, is_first)
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_user();

-- ---------- Configuración del proyecto (una sola fila) ----------
create table if not exists public.settings (
  id          int primary key default 1 check (id = 1),
  name        text not null default 'Mi proyecto',
  cfg         jsonb not null default '{}'::jsonb,   -- empresa, dirección, teléfono, recargos, rol por defecto
  plan        jsonb,                                -- {path, w, h}: imagen del plano en Storage
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);
insert into public.settings (id) values (1) on conflict (id) do nothing;

-- ---------- Lotes ----------
create table if not exists public.lots (
  id          text primary key,
  num         text not null,
  mz          text not null default '',
  area        numeric(12,2),
  price       numeric(14,2),
  st          text not null default 'disp' check (st in ('disp','res','cont','cuo')),
  cli         text not null default '',
  dui         text not null default '',
  tel         text not null default '',
  notes       text not null default '',
  prima       numeric(14,2),
  n           int check (n is null or n > 0),
  rate        numeric(7,3),
  start       date,
  pdate       date,
  reserva     numeric(14,2),
  rdate       date,
  sdate       date,
  prn         int,   -- n.º de recibo de la prima
  rrn         int,   -- n.º de recibo de la reserva
  crn         int,   -- n.º de recibo del pago al contado
  pts         jsonb, -- vértices normalizados (0–1) respecto de la imagen del plano
  demo        boolean not null default false,
  fid         text,
  updated_at  timestamptz not null default now(),
  updated_by  uuid
);
create index if not exists lots_num_idx on public.lots (mz, num);

-- ---------- Polígonos aún sin vincular a un lote ----------
create table if not exists public.free_polygons (
  id          text primary key,
  pts         jsonb not null,
  updated_at  timestamptz not null default now()
);

-- ---------- Pagos ----------
create sequence if not exists public.receipt_seq;

create table if not exists public.payments (
  id          text primary key,
  lot_id      text not null references public.lots(id) on delete cascade,
  d           date not null,
  a           numeric(14,2) not null check (a > 0),
  t           text not null default 'cuota' check (t in ('cuota','recargo','exo')),
  note        text not null default '',
  rn          int unique,             -- n.º de recibo (lo asigna la base de datos)
  "by"        uuid default auth.uid(),
  created_at  timestamptz not null default now()
);
create index if not exists payments_lot_idx on public.payments (lot_id);
create index if not exists payments_d_idx on public.payments (d);

-- Número de recibo correlativo y único aunque cobren varias personas a la vez
create or replace function public.payments_assign_rn() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if new.t = 'exo' then
    new.rn := null;
  elsif new.rn is null then
    new.rn := nextval('public.receipt_seq');
  elsif new.rn > (select last_value from public.receipt_seq) then
    perform setval('public.receipt_seq', new.rn);   -- pagos importados con número propio
  end if;
  return new;
end $$;
drop trigger if exists payments_rn on public.payments;
create trigger payments_rn before insert on public.payments
  for each row execute function public.payments_assign_rn();

-- Número para recibos de prima, reserva o contado
create or replace function public.next_receipt() returns int
language plpgsql security definer set search_path = public as $$
begin
  if coalesce(public.my_role(), '') not in ('admin','cobro') then
    raise exception 'Sin permiso para emitir recibos';
  end if;
  return nextval('public.receipt_seq');
end $$;

-- Mantener la secuencia al día después de importar datos
create or replace function public.sync_receipt_seq() returns int
language plpgsql security definer set search_path = public as $$
declare mx int;
begin
  if public.my_role() is distinct from 'admin' then raise exception 'Solo administradores'; end if;
  select greatest(
    coalesce((select max(rn) from public.payments), 0),
    coalesce((select max(greatest(coalesce(prn,0), coalesce(rrn,0), coalesce(crn,0))) from public.lots), 0)
  ) into mx;
  if mx > 0 then perform setval('public.receipt_seq', mx); end if;
  return mx;
end $$;

-- El rol "Cobros y ventas" no puede cambiar el plano (polígonos)
create or replace function public.lots_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if public.my_role() = 'cobro' then
    if tg_op = 'INSERT' and new.pts is not null then
      raise exception 'Solo un administrador puede ubicar lotes en el plano';
    elsif tg_op = 'UPDATE' and (new.pts is distinct from old.pts or new.demo is distinct from old.demo) then
      raise exception 'Solo un administrador puede cambiar el plano';
    end if;
  end if;
  new.updated_at := now();
  new.updated_by := auth.uid();
  return new;
end $$;
drop trigger if exists lots_guard on public.lots;
create trigger lots_guard before insert or update on public.lots
  for each row execute function public.lots_guard();

-- ---------- Permisos (Row Level Security) ----------
alter table public.profiles      enable row level security;
alter table public.settings      enable row level security;
alter table public.lots          enable row level security;
alter table public.free_polygons enable row level security;
alter table public.payments      enable row level security;

drop policy if exists p_profiles_read  on public.profiles;
drop policy if exists p_profiles_admin on public.profiles;
create policy p_profiles_read  on public.profiles for select to authenticated
  using (id = auth.uid() or public.my_role() is not null);
create policy p_profiles_admin on public.profiles for update to authenticated
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

drop policy if exists p_settings_read  on public.settings;
drop policy if exists p_settings_admin on public.settings;
create policy p_settings_read  on public.settings for select to authenticated using (public.my_role() is not null);
create policy p_settings_admin on public.settings for update to authenticated
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

drop policy if exists p_lots_read   on public.lots;
drop policy if exists p_lots_ins    on public.lots;
drop policy if exists p_lots_upd    on public.lots;
drop policy if exists p_lots_del    on public.lots;
create policy p_lots_read on public.lots for select to authenticated using (public.my_role() is not null);
create policy p_lots_ins  on public.lots for insert to authenticated with check (public.my_role() in ('admin','cobro'));
create policy p_lots_upd  on public.lots for update to authenticated
  using (public.my_role() in ('admin','cobro')) with check (public.my_role() in ('admin','cobro'));
create policy p_lots_del  on public.lots for delete to authenticated using (public.my_role() = 'admin');

drop policy if exists p_free_read  on public.free_polygons;
drop policy if exists p_free_admin on public.free_polygons;
create policy p_free_read  on public.free_polygons for select to authenticated using (public.my_role() is not null);
create policy p_free_admin on public.free_polygons for all to authenticated
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');

drop policy if exists p_pay_read on public.payments;
drop policy if exists p_pay_ins  on public.payments;
drop policy if exists p_pay_upd  on public.payments;
drop policy if exists p_pay_del  on public.payments;
create policy p_pay_read on public.payments for select to authenticated using (public.my_role() is not null);
create policy p_pay_ins  on public.payments for insert to authenticated
  with check (public.my_role() in ('admin','cobro') and (t <> 'exo' or public.my_role() = 'admin'));
create policy p_pay_upd  on public.payments for update to authenticated
  using (public.my_role() = 'admin') with check (public.my_role() = 'admin');
create policy p_pay_del  on public.payments for delete to authenticated using (public.my_role() = 'admin');

grant usage on schema public to authenticated;
grant select, insert, update, delete on public.lots, public.free_polygons, public.payments to authenticated;
grant select, update on public.settings, public.profiles to authenticated;
grant usage on sequence public.receipt_seq to authenticated;
grant execute on function public.my_role(), public.next_receipt(), public.sync_receipt_seq() to authenticated;

-- ---------- Imagen del plano (Storage) ----------
insert into storage.buckets (id, name, public) values ('planos', 'planos', false)
  on conflict (id) do nothing;

drop policy if exists p_planos_read  on storage.objects;
drop policy if exists p_planos_write on storage.objects;
drop policy if exists p_planos_upd   on storage.objects;
drop policy if exists p_planos_del   on storage.objects;
create policy p_planos_read  on storage.objects for select to authenticated
  using (bucket_id = 'planos' and public.my_role() is not null);
create policy p_planos_write on storage.objects for insert to authenticated
  with check (bucket_id = 'planos' and public.my_role() = 'admin');
create policy p_planos_upd   on storage.objects for update to authenticated
  using (bucket_id = 'planos' and public.my_role() = 'admin');
create policy p_planos_del   on storage.objects for delete to authenticated
  using (bucket_id = 'planos' and public.my_role() = 'admin');

-- ---------- Cambios en tiempo real entre oficinas ----------
do $$
declare t text;
begin
  foreach t in array array['lots','payments','free_polygons','settings','profiles'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;
