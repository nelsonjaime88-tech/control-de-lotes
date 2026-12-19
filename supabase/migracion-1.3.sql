-- =====================================================================
--  PREDIUM ERP · actualización de la base de datos a la versión 1.3
--  Ejecútalo UNA vez en Supabase > SQL Editor > New query > Run,
--  DESPUÉS de migracion-1.2.sql. Es seguro volver a ejecutarlo.
--
--  Qué cambia (no borra ni modifica ningún dato existente):
--   Las figuras del plano que no son lotes ahora pueden marcarse como
--   zonas: calle, acera o pasaje, zona verde, área comunal, zona de
--   protección u otra área, con nombre y área en m².
--
--  Antes de ejecutarlo, descarga un respaldo desde el programa:
--  Administración > Respaldos > Descargar respaldo.
-- =====================================================================

alter table public.free_polygons add column if not exists kind  text;
alter table public.free_polygons add column if not exists label text;
alter table public.free_polygons add column if not exists area  numeric;

alter table public.free_polygons drop constraint if exists free_polygons_kind_check;
alter table public.free_polygons add constraint free_polygons_kind_check
  check (kind is null or kind in ('calle','acera','verde','comunal','proteccion','otro'));

alter table public.free_polygons drop constraint if exists free_polygons_area_check;
alter table public.free_polygons add constraint free_polygons_area_check
  check (area is null or area >= 0);

update public.settings set cfg = cfg || '{"dbv": 13}'::jsonb where id = 1;
