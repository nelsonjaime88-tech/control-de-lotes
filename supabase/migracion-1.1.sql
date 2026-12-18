-- =====================================================================
--  Control de lotes · actualización de la base de datos a la versión 1.1
--  Ejecútalo UNA vez en Supabase > SQL Editor > New query > Run,
--  ANTES de publicar la versión 1.1 del programa.
--  Es seguro volver a ejecutarlo: no duplica ni borra datos.
--
--  Agrega: clientes, documentos adjuntos, bitácora de cambios,
--  forma de pago, anulación de recibos, datos del DTE, y registra la
--  prima, la reserva y el pago al contado como pagos con su recibo.
-- =====================================================================

create extension if not exists pgcrypto;

-- ---------- Clientes ----------
create table if not exists public.clients (
  id           text primary key,
  name         text not null,
  dui          text not null default '',
  nit          text not null default '',
  tel          text not null default '',
  email        text not null default '',
  address      text not null default '',
  beneficiary  text not null default '',
  notes        text not null default '',
  updated_at   timestamptz not null default now(),
  updated_by   uuid
);
alter table public.lots add column if not exists client_id text references public.clients(id) on delete set null;
create index if not exists lots_client_idx on public.lots (client_id);

-- ---------- Pagos: forma de pago, anulación y DTE ----------
alter table public.payments add column if not exists method      text not null default 'efectivo';
alter table public.payments add column if not exists bank        text not null default '';
alter table public.payments add column if not exists ref         text not null default '';
alter table public.payments add column if not exists void        boolean not null default false;
alter table public.payments add column if not exists void_reason text not null default '';
alter table public.payments add column if not exists void_at     timestamptz;
alter table public.payments add column if not exists void_by     uuid;
alter table public.payments add column if not exists dte_code    text not null default '';
alter table public.payments add column if not exists dte_num     text not null default '';
alter table public.payments add column if not exists dte_date    date;

alter table public.payments drop constraint if exists payments_t_check;
alter table public.payments add constraint payments_t_check
  check (t in ('cuota','recargo','exo','prima','reserva','contado'));
alter table public.payments drop constraint if exists payments_method_check;
alter table public.payments add constraint payments_method_check
  check (method in ('efectivo','transferencia','deposito','cheque','tarjeta','otro'));

-- Un pago registrado no se modifica: se anula. Solo cambian los datos del DTE
-- (administrador o cobros) y la anulación o correcciones de forma de pago (administrador).
create or replace function public.payments_guard() returns trigger
language plpgsql security definer set search_path = public as $$
declare r text := public.my_role();
begin
  if new.lot_id is distinct from old.lot_id or new.d is distinct from old.d or new.a is distinct from old.a
     or new.t is distinct from old.t or new.rn is distinct from old.rn or new."by" is distinct from old."by" then
    raise exception 'Un pago registrado no se puede modificar: anúlalo y regístralo de nuevo';
  end if;
  if old.void and not new.void then
    raise exception 'Un recibo anulado no se puede reactivar';
  end if;
  if r is distinct from 'admin' and (
       new.void is distinct from old.void or new.void_reason is distinct from old.void_reason
    or new.method is distinct from old.method or new.bank is distinct from old.bank
    or new.ref is distinct from old.ref or new.note is distinct from old.note) then
    raise exception 'Solo un administrador puede anular o corregir un pago';
  end if;
  if new.void and not old.void then
    if coalesce(trim(new.void_reason), '') = '' then raise exception 'Indica el motivo de la anulación'; end if;
    new.void_at := now();
    new.void_by := auth.uid();
  else
    new.void_at := old.void_at;
    new.void_by := old.void_by;
  end if;
  return new;
end $$;
drop trigger if exists payments_guard on public.payments;
create trigger payments_guard before update on public.payments
  for each row execute function public.payments_guard();

-- Un lote con pagos no se borra (salvo los lotes de ejemplo)
create or replace function public.lots_delete_guard() returns trigger
language plpgsql security definer set search_path = public as $$
begin
  if not old.demo and exists (select 1 from public.payments where lot_id = old.id) then
    raise exception 'El lote % tiene pagos registrados: no se puede borrar', old.num;
  end if;
  return old;
end $$;
drop trigger if exists lots_delete_guard on public.lots;
create trigger lots_delete_guard before delete on public.lots
  for each row execute function public.lots_delete_guard();

-- ---------- Documentos adjuntos ----------
create table if not exists public.attachments (
  id          text primary key,
  lot_id      text references public.lots(id) on delete cascade,
  client_id   text references public.clients(id) on delete cascade,
  name        text not null,
  path        text not null,
  size        bigint not null default 0,
  mime        text not null default '',
  "by"        uuid default auth.uid(),
  created_at  timestamptz not null default now(),
  check (lot_id is not null or client_id is not null)
);
create index if not exists attachments_lot_idx on public.attachments (lot_id);
create index if not exists attachments_client_idx on public.attachments (client_id);

-- ---------- Bitácora de cambios ----------
create table if not exists public.audit_log (
  id       bigserial primary key,
  at       timestamptz not null default now(),
  "by"     uuid,
  tbl      text not null,
  row_id   text,
  action   text not null,
  changes  jsonb not null default '{}'::jsonb
);
create index if not exists audit_log_at_idx on public.audit_log (at desc);

create or replace function public.audit_trg() returns trigger
language plpgsql security definer set search_path = public as $$
declare o jsonb; n jsonb; ch jsonb := '{}'::jsonb; k text;
begin
  if tg_op = 'INSERT' then
    n := to_jsonb(new); ch := n - 'pts' - 'updated_at' - 'updated_by';
  elsif tg_op = 'DELETE' then
    o := to_jsonb(old); ch := o - 'pts' - 'updated_at' - 'updated_by';
  else
    o := to_jsonb(old); n := to_jsonb(new);
    for k in select jsonb_object_keys(n) loop
      if k not in ('updated_at','updated_by','void_at','void_by') and (o -> k) is distinct from (n -> k) then
        ch := ch || jsonb_build_object(k, case when k = 'pts' then to_jsonb('forma del polígono'::text)
                                                else jsonb_build_object('antes', o -> k, 'despues', n -> k) end);
      end if;
    end loop;
    if ch = '{}'::jsonb then return null; end if;
  end if;
  insert into public.audit_log ("by", tbl, row_id, action, changes)
  values (auth.uid(), tg_table_name, coalesce(n ->> 'id', o ->> 'id'), lower(tg_op), ch);
  return null;
end $$;

do $$
declare t text;
begin
  foreach t in array array['lots','payments','clients','settings','profiles','attachments'] loop
    execute format('drop trigger if exists audit_%1$s on public.%1$I', t);
    execute format('create trigger audit_%1$s after insert or update or delete on public.%1$I
                    for each row execute function public.audit_trg()', t);
  end loop;
end $$;

-- ---------- Contraseñas: un administrador puede poner una nueva a otro usuario ----------
create or replace function public.admin_set_password(target uuid, new_password text) returns void
language plpgsql security definer set search_path = public, extensions as $$
begin
  if public.my_role() is distinct from 'admin' then raise exception 'Solo un administrador puede cambiar contraseñas de otros'; end if;
  if length(coalesce(new_password, '')) < 8 then raise exception 'La contraseña debe tener al menos 8 caracteres'; end if;
  update auth.users set encrypted_password = crypt(new_password, gen_salt('bf')), updated_at = now() where id = target;
  if not found then raise exception 'No existe ese usuario'; end if;
  insert into public.audit_log ("by", tbl, row_id, action, changes)
  values (auth.uid(), 'profiles', target::text, 'contraseña', '{}'::jsonb);
end $$;

-- ---------- Permisos (Row Level Security) ----------
alter table public.clients     enable row level security;
alter table public.attachments enable row level security;
alter table public.audit_log   enable row level security;

drop policy if exists p_clients_read on public.clients;
drop policy if exists p_clients_ins  on public.clients;
drop policy if exists p_clients_upd  on public.clients;
drop policy if exists p_clients_del  on public.clients;
create policy p_clients_read on public.clients for select to authenticated using (public.my_role() is not null);
create policy p_clients_ins  on public.clients for insert to authenticated with check (public.my_role() in ('admin','cobro'));
create policy p_clients_upd  on public.clients for update to authenticated
  using (public.my_role() in ('admin','cobro')) with check (public.my_role() in ('admin','cobro'));
create policy p_clients_del  on public.clients for delete to authenticated using (public.my_role() = 'admin');

drop policy if exists p_att_read on public.attachments;
drop policy if exists p_att_ins  on public.attachments;
drop policy if exists p_att_del  on public.attachments;
create policy p_att_read on public.attachments for select to authenticated using (public.my_role() is not null);
create policy p_att_ins  on public.attachments for insert to authenticated with check (public.my_role() in ('admin','cobro'));
create policy p_att_del  on public.attachments for delete to authenticated using (public.my_role() = 'admin');

drop policy if exists p_audit_read on public.audit_log;
create policy p_audit_read on public.audit_log for select to authenticated using (public.my_role() = 'admin');

-- Pagos: ya no se borran (se anulan). Cobros puede registrar el DTE de un pago.
drop policy if exists p_pay_upd on public.payments;
drop policy if exists p_pay_del on public.payments;
drop policy if exists p_pay_ins on public.payments;
create policy p_pay_ins on public.payments for insert to authenticated
  with check (public.my_role() in ('admin','cobro') and t <> 'exo' or public.my_role() = 'admin');
create policy p_pay_upd on public.payments for update to authenticated
  using (public.my_role() in ('admin','cobro')) with check (public.my_role() in ('admin','cobro'));
create policy p_pay_del on public.payments for delete to authenticated
  using (public.my_role() = 'admin' and exists (select 1 from public.lots l where l.id = lot_id and l.demo));

grant select, insert, update, delete on public.clients, public.attachments to authenticated;
grant select on public.audit_log to authenticated;
grant execute on function public.admin_set_password(uuid, text) to authenticated;

-- ---------- Documentos en Storage ----------
insert into storage.buckets (id, name, public) values ('documentos', 'documentos', false)
  on conflict (id) do nothing;
drop policy if exists p_docs_read  on storage.objects;
drop policy if exists p_docs_write on storage.objects;
drop policy if exists p_docs_del   on storage.objects;
create policy p_docs_read  on storage.objects for select to authenticated
  using (bucket_id = 'documentos' and public.my_role() is not null);
create policy p_docs_write on storage.objects for insert to authenticated
  with check (bucket_id = 'documentos' and public.my_role() in ('admin','cobro'));
create policy p_docs_del   on storage.objects for delete to authenticated
  using (bucket_id = 'documentos' and public.my_role() = 'admin');

-- ---------- Tiempo real ----------
do $$
declare t text;
begin
  foreach t in array array['clients','attachments'] loop
    if not exists (select 1 from pg_publication_tables
                   where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end $$;

-- ---------- Datos existentes ----------
-- 1) Un cliente por cada combinación de nombre y DUI que ya estaba escrita en los lotes
insert into public.clients (id, name, dui, tel)
select 'C' || substr(md5(lower(trim(cli)) || '|' || trim(dui)), 1, 12), min(trim(cli)), trim(dui), max(tel)
from public.lots
where client_id is null and trim(cli) <> ''
group by lower(trim(cli)), trim(dui)
on conflict (id) do nothing;

update public.lots l set client_id = 'C' || substr(md5(lower(trim(l.cli)) || '|' || trim(l.dui)), 1, 12)
where l.client_id is null and trim(l.cli) <> '';

-- 2) La prima, la reserva y el pago al contado pasan a ser pagos con su recibo
--    (conservan el número de recibo que ya tuvieran).
insert into public.payments (id, lot_id, d, a, t, rn, note, "by")
select 'pm-' || id, id, coalesce(pdate, (start - interval '1 month')::date, current_date), prima, 'prima', prn, '', null
from public.lots
where st = 'cuo' and coalesce(prima, 0) > 0
  and not exists (select 1 from public.payments p where p.lot_id = lots.id and p.t = 'prima')
on conflict (id) do nothing;

insert into public.payments (id, lot_id, d, a, t, rn, note, "by")
select 'rs-' || id, id, coalesce(rdate, current_date), reserva, 'reserva', rrn, '', null
from public.lots
where st = 'res' and coalesce(reserva, 0) > 0
  and not exists (select 1 from public.payments p where p.lot_id = lots.id and p.t = 'reserva')
on conflict (id) do nothing;

insert into public.payments (id, lot_id, d, a, t, rn, note, "by")
select 'ct-' || id, id, coalesce(sdate, current_date), price, 'contado', crn, '', null
from public.lots
where st = 'cont' and coalesce(price, 0) > 0
  and not exists (select 1 from public.payments p where p.lot_id = lots.id and p.t = 'contado')
on conflict (id) do nothing;

-- 3) La numeración de recibos continúa después del número más alto
select setval('public.receipt_seq', m)
from (select greatest((select coalesce(max(rn), 0) from public.payments),
                      (select last_value from public.receipt_seq)) as m) x
where m > 0;

update public.settings set cfg = cfg || '{"dbv": 11}'::jsonb where id = 1;
