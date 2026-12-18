-- =====================================================================
-- 004: Mejoras del flujo del asesor (sección 2.4 del informe)
--  · Tipo de solicitud: admisión, ampliación o recuperación de cliente
--  · Cómo se verificaron las ventas de la evaluación
--  · Buscar un cliente por DNI/RUC y traer su última evaluación
--  · Agregar un rubro nuevo tomando el patrón de uno parecido
-- Ejecutar después de 001, 002, 003 y seed.sql. Se puede ejecutar dos veces.
-- =====================================================================

-- 1. Columnas nuevas -----------------------------------------------------
alter table public.evaluaciones
  add column if not exists tipo_solicitud text not null default 'admision',
  add column if not exists verificacion_ventas text;
do $$ begin
  alter table public.evaluaciones add constraint evaluaciones_tipo_solicitud_check
    check (tipo_solicitud in ('admision', 'ampliacion', 'recuperacion'));
exception when duplicate_object then null; end $$;

alter table public.sectores
  add column if not exists basado_en  text,
  add column if not exists creado_por uuid references public.perfiles(id),
  add column if not exists creado_en  timestamptz not null default now();
comment on column public.sectores.basado_en is 'Rubro cuyo patrón estacional se copió al crear este rubro (sin historia propia).';

-- 2. Buscar cliente por documento ---------------------------------------
-- Cualquier usuario con sesión puede consultar la base de clientes de la Caja
-- (como en el core). Devuelve la última evaluación y calendario para precargar.
create or replace function public.buscar_cliente(p_documento text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_doc text := trim(coalesce(p_documento, ''));
  c   record;
  ev  record;
  cal record;
  v_ev  jsonb := null;
  v_cal jsonb := null;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para buscar clientes'; end if;
  if length(v_doc) < 8 then return null; end if;

  select cl.nombre, cl.negocio, cl.formal, s.codigo as sector, z.codigo as zona
    into c
    from clientes cl join sectores s on s.id = cl.sector_id join zonas z on z.id = cl.zona_id
   where cl.documento = v_doc
   order by cl.creado_en desc limit 1;
  if not found then return null; end if;

  select e.* into ev
    from evaluaciones e join clientes cl on cl.id = e.cliente_id
   where cl.documento = v_doc
   order by e.creado_en desc limit 1;
  if found then
    v_ev := jsonb_build_object(
      'ventas_mensuales_promedio', ev.ventas_mensuales_promedio, 'costo_ventas_pct', ev.costo_ventas_pct,
      'gastos_operativos', ev.gastos_operativos, 'gastos_familiares', ev.gastos_familiares,
      'otras_cuotas', ev.otras_cuotas, 'verificacion_ventas', ev.verificacion_ventas, 'fecha', ev.creado_en);
    select k.* into cal from calendarios_negocio k where k.evaluacion_id = ev.id;
    if found then
      v_cal := jsonb_build_object(
        'meses_altos', cal.meses_altos, 'meses_bajos', cal.meses_bajos, 'pct_mes_bueno', cal.pct_mes_bueno,
        'meses_compra', cal.meses_compra, 'dias_cobranza', cal.dias_cobranza,
        'fechas_especiales', cal.fechas_especiales, 'ventas_registradas', cal.ventas_registradas);
    end if;
  end if;

  return jsonb_build_object(
    'nombre', c.nombre, 'negocio', c.negocio, 'formal', c.formal, 'sector', c.sector, 'zona', c.zona,
    'evaluacion', v_ev, 'calendario', v_cal,
    'propuestas', (select count(*) from propuestas p join evaluaciones e on e.id = p.evaluacion_id
                     join clientes cl on cl.id = e.cliente_id where cl.documento = v_doc),
    'aprobadas',  (select count(*) from propuestas p join evaluaciones e on e.id = p.evaluacion_id
                     join clientes cl on cl.id = e.cliente_id where cl.documento = v_doc and p.estado = 'aprobado'),
    'ultima_aprobada', (select max(p.actualizado_en) from propuestas p join evaluaciones e on e.id = p.evaluacion_id
                     join clientes cl on cl.id = e.cliente_id where cl.documento = v_doc and p.estado = 'aprobado'));
end $$;

-- 3. Agregar un rubro nuevo ---------------------------------------------
-- Un rubro nuevo no tiene historia propia: copia el índice estacional del rubro
-- parecido en todas las zonas y sube su volatilidad 25% (más incertidumbre).
-- Así el calendario del cliente pesa más que el patrón prestado.
create or replace function public.crear_rubro(p_nombre text, p_base text)
returns text language plpgsql security definer set search_path = public as $$
declare
  v_nombre text := regexp_replace(trim(coalesce(p_nombre, '')), '\s+', ' ', 'g');
  b sectores%rowtype;
  v_id int;
  v_cod text;
  n int := 0;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para agregar rubros'; end if;
  if length(v_nombre) < 3 then raise exception 'Escribe el nombre del rubro (mínimo 3 letras)'; end if;
  if exists (select 1 from sectores where lower(nombre) = lower(v_nombre)) then
    raise exception 'El rubro "%" ya existe; elígelo en la lista', v_nombre;
  end if;
  select * into b from sectores where codigo = p_base;
  if not found then raise exception 'Elige a qué rubro se parece'; end if;

  v_cod := upper(regexp_replace(translate(v_nombre, 'áéíóúüñÁÉÍÓÚÜÑ', 'aeiouunAEIOUUN'), '[^A-Za-z0-9]+', '_', 'g'));
  v_cod := left(trim(both '_' from v_cod), 18);
  while exists (select 1 from sectores where codigo = v_cod || case when n = 0 then '' else '_' || n end) loop
    n := n + 1;
  end loop;
  if n > 0 then v_cod := v_cod || '_' || n; end if;

  insert into sectores (codigo, nombre, sigma, basado_en, creado_por)
  values (v_cod, v_nombre, least(b.sigma * 1.25, 0.6), b.codigo, auth.uid())
  returning id into v_id;

  insert into indices_estacionales (sector_id, zona_id, mes, indice, banda_inferior, banda_superior, metodo)
  select v_id, zona_id, mes, indice, banda_inferior, banda_superior, 'Copia de ' || b.codigo
    from indices_estacionales where sector_id = b.id;

  return v_cod;
end $$;

revoke execute on function public.buscar_cliente(text) from public, anon;
revoke execute on function public.crear_rubro(text, text) from public, anon;
grant execute on function public.buscar_cliente(text) to authenticated;
grant execute on function public.crear_rubro(text, text) to authenticated;

-- Comprobación: debe devolver dos filas (las funciones nuevas)
select proname as funcion from pg_proc where proname in ('buscar_cliente', 'crear_rubro') order by 1;
