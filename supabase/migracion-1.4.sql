-- =====================================================================
--  PREDIUM ERP · actualización de la base de datos a la versión 1.4
--  Ejecútalo UNA vez en Supabase > SQL Editor > New query > Run,
--  DESPUÉS de migracion-1.3.sql. Es seguro volver a ejecutarlo.
--
--  Qué cambia (no borra ni modifica ningún dato):
--   1. receipt_info(): muestra el último recibo emitido y el número del
--      próximo (sin gastar ningún número).
--   2. set_next_receipt(n): un administrador fija el número del próximo
--      recibo. Nunca permite un número igual o menor a uno ya emitido,
--      así no puede haber recibos repetidos. Queda en la bitácora.
--   3. sync_receipt_seq(): al restaurar un respaldo, la numeración solo
--      avanza; ya no puede retroceder.
-- =====================================================================

create or replace function public.receipt_last_issued() returns int
language sql stable security definer set search_path = public as $$
  select greatest(
    coalesce((select max(rn) from public.payments), 0),
    coalesce((select max(greatest(coalesce(prn,0), coalesce(rrn,0), coalesce(crn,0))) from public.lots), 0))
$$;

create or replace function public.receipt_info() returns json
language plpgsql security definer set search_path = public as $$
declare lv bigint; ic boolean; nx bigint;
begin
  if public.my_role() is null then raise exception 'Sin permiso'; end if;
  select last_value, is_called into lv, ic from public.receipt_seq;
  nx := case when ic then lv + 1 else lv end;
  return json_build_object('last', public.receipt_last_issued(), 'next', greatest(nx, public.receipt_last_issued() + 1));
end $$;

create or replace function public.set_next_receipt(n int) returns json
language plpgsql security definer set search_path = public as $$
declare mx int;
begin
  if public.my_role() is distinct from 'admin' then raise exception 'Solo un administrador puede cambiar la numeración de recibos'; end if;
  mx := public.receipt_last_issued();
  if n is null or n < 1 then raise exception 'El número debe ser 1 o mayor'; end if;
  if n <= mx then raise exception 'Ya existe el recibo % : el próximo número debe ser mayor que %', mx, mx; end if;
  perform setval('public.receipt_seq', n, false);
  insert into public.audit_log ("by", tbl, row_id, action, changes)
  values (auth.uid(), 'settings', 'recibos', 'numeración', json_build_object('proximo', n)::jsonb);
  return public.receipt_info();
end $$;

create or replace function public.sync_receipt_seq() returns int
language plpgsql security definer set search_path = public as $$
declare mx int; lv bigint; ic boolean;
begin
  if public.my_role() is distinct from 'admin' then raise exception 'Solo administradores'; end if;
  mx := public.receipt_last_issued();
  select last_value, is_called into lv, ic from public.receipt_seq;
  -- solo avanza: si el próximo número ya es mayor que el último emitido, no se toca
  if mx > 0 and (case when ic then lv + 1 else lv end) <= mx then
    perform setval('public.receipt_seq', mx);
  end if;
  return mx;
end $$;

revoke all on function public.receipt_last_issued() from public, anon;
grant execute on function public.receipt_info(), public.set_next_receipt(int), public.sync_receipt_seq() to authenticated;

update public.settings set cfg = cfg || '{"dbv": 14}'::jsonb where id = 1;
