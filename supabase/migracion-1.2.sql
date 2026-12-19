-- =====================================================================
--  Control de lotes · actualización de la base de datos a la versión 1.2
--  Ejecútalo UNA vez en Supabase > SQL Editor > New query > Run,
--  DESPUÉS de migracion-1.1.sql. Es seguro volver a ejecutarlo.
--
--  Qué cambia (no borra ni modifica ningún dato existente):
--   1. Agrega el estado de lote "Bloqueado" (bloq): lotes que no están a la
--      venta por ahora (áreas en revisión, reservados por la empresa, etc.).
--   2. Marca la base de datos como versión 1.2.
--
--  Antes de ejecutarlo, descarga un respaldo desde el programa:
--  Administración > Respaldos > Descargar respaldo.
-- =====================================================================

do $$
declare c text;
begin
  -- quita la regla anterior de estados (sea cual sea su nombre) y crea la nueva
  for c in select conname from pg_constraint
           where conrelid = 'public.lots'::regclass and contype = 'c'
             and pg_get_constraintdef(oid) ilike '%st%disp%res%cont%cuo%'
  loop
    execute format('alter table public.lots drop constraint %I', c);
  end loop;
end $$;

alter table public.lots drop constraint if exists lots_st_check;
alter table public.lots add constraint lots_st_check
  check (st in ('disp','res','cont','cuo','bloq'));

update public.settings set cfg = cfg || '{"dbv": 12}'::jsonb where id = 1;
