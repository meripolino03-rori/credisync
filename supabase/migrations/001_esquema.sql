-- =====================================================================
-- CrediSync · Esquema de base de datos para Supabase (PostgreSQL)
-- Ejecutar en: Supabase > SQL Editor (en este orden: 001, 002, seed)
-- =====================================================================

create extension if not exists "pgcrypto";

-- ---------------------------------------------------------------------
-- 1. Perfiles de usuario (uno por cada usuario de Supabase Auth)
-- ---------------------------------------------------------------------
create table if not exists public.perfiles (
  id          uuid primary key references auth.users(id) on delete cascade,
  nombre      text not null default '',
  rol         text not null default 'asesor'
              check (rol in ('asesor', 'riesgos', 'comite', 'admin')),
  tienda      text,
  creado_en   timestamptz not null default now()
);
comment on table public.perfiles is 'Usuarios de CrediSync y su rol: asesor, riesgos, comite o admin.';

-- ---------------------------------------------------------------------
-- 2. Catálogos (los administra la Caja)
-- ---------------------------------------------------------------------
create table if not exists public.productos (
  id                    serial primary key,
  codigo                text unique not null,
  nombre                text not null,
  factor_cuota_utilidad numeric(4,3) not null check (factor_cuota_utilidad > 0 and factor_cuota_utilidad < 1),
  plazo_min_meses       int not null default 6,
  plazo_max_meses       int not null default 36,
  monto_min             numeric(12,2) not null default 500,
  monto_max             numeric(12,2) not null default 150000,
  tea_referencial       numeric(6,4) not null,
  seguro_mensual        numeric(7,5) not null default 0.0008,
  base_dias             int not null default 360,
  max_meses_gracia      int not null default 0,
  tope_capital_cuota    numeric(4,3) not null default 0.20,
  tope_capital_top3     numeric(4,3) not null default 0.55,
  max_meses_valle       int not null default 3,
  activo                boolean not null default true
);
comment on column public.productos.factor_cuota_utilidad is 'Límite Cuota/Utilidad Neta por etapa (menor que 1).';

create table if not exists public.sectores (
  id      serial primary key,
  codigo  text unique not null,
  nombre  text not null,
  sigma   numeric(4,3) not null default 0.20   -- volatilidad mensual típica del rubro
);

create table if not exists public.zonas (
  id      serial primary key,
  codigo  text unique not null,
  nombre  text not null,
  region  text not null
);

-- Serie histórica mensual (índice de ventas del rubro en la zona; fuente pública o sintética)
create table if not exists public.series_sector_zona (
  sector_id  int not null references public.sectores(id) on delete cascade,
  zona_id    int not null references public.zonas(id) on delete cascade,
  periodo    date not null,
  indice     numeric(8,4) not null,
  fuente     text not null default 'sintética',
  primary key (sector_id, zona_id, periodo)
);

-- Capa 1: índice estacional por rubro, zona y mes (promedio anual = 1.0)
create table if not exists public.indices_estacionales (
  sector_id       int not null references public.sectores(id) on delete cascade,
  zona_id         int not null references public.zonas(id) on delete cascade,
  mes             int not null check (mes between 1 and 12),
  indice          numeric(6,4) not null,
  banda_inferior  numeric(6,4) not null,
  banda_superior  numeric(6,4) not null,
  metodo          text not null default 'STL',
  actualizado_en  timestamptz not null default now(),
  primary key (sector_id, zona_id, mes)
);

-- ---------------------------------------------------------------------
-- 3. Clientes y evaluación (lo que levanta el asesor)
-- ---------------------------------------------------------------------
create table if not exists public.clientes (
  id           uuid primary key default gen_random_uuid(),
  documento    text not null,
  nombre       text not null,
  negocio      text not null,
  sector_id    int not null references public.sectores(id),
  zona_id      int not null references public.zonas(id),
  formal       boolean not null default false,
  asesor_id    uuid not null default auth.uid() references public.perfiles(id),
  creado_en    timestamptz not null default now(),
  unique (asesor_id, documento)
);

create table if not exists public.evaluaciones (
  id                        uuid primary key default gen_random_uuid(),
  cliente_id                uuid not null references public.clientes(id) on delete cascade,
  asesor_id                 uuid not null default auth.uid() references public.perfiles(id),
  ventas_mensuales_promedio numeric(12,2) not null check (ventas_mensuales_promedio > 0),
  costo_ventas_pct          numeric(5,4) not null check (costo_ventas_pct between 0 and 1),
  gastos_operativos         numeric(12,2) not null default 0,
  gastos_familiares         numeric(12,2) not null default 0,
  otras_cuotas              numeric(12,2) not null default 0,
  utilidad_neta_mensual     numeric(12,2) generated always as
      (ventas_mensuales_promedio * (1 - costo_ventas_pct) - gastos_operativos - gastos_familiares - otras_cuotas) stored,
  creado_en                 timestamptz not null default now()
);

-- Pantalla 0: las cinco preguntas del calendario del negocio
create table if not exists public.calendarios_negocio (
  evaluacion_id      uuid primary key references public.evaluaciones(id) on delete cascade,
  meses_altos        int[] not null default '{}',
  meses_bajos        int[] not null default '{}',
  pct_mes_bueno      numeric(5,2) not null default 0,     -- cuánto más vende en un mes bueno (0.40 = 40%)
  meses_compra       int[] not null default '{}',
  dias_cobranza      int not null default 0,
  fechas_especiales  text,
  ventas_registradas jsonb,                               -- opcional: {"2026-01": 12000, ...} con autorización del cliente
  check (meses_altos <@ array[1,2,3,4,5,6,7,8,9,10,11,12]),
  check (meses_bajos <@ array[1,2,3,4,5,6,7,8,9,10,11,12]),
  check (meses_compra <@ array[1,2,3,4,5,6,7,8,9,10,11,12])
);

-- ---------------------------------------------------------------------
-- 4. Propuestas de cronograma, cuotas y auditoría
-- ---------------------------------------------------------------------
create table if not exists public.propuestas (
  id                   uuid primary key default gen_random_uuid(),
  evaluacion_id        uuid not null references public.evaluaciones(id) on delete cascade,
  producto_id          int not null references public.productos(id),
  monto                numeric(12,2) not null check (monto > 0),
  tea                  numeric(6,4) not null check (tea > 0),
  plazo_meses          int not null,
  fecha_desembolso     date not null,
  alternativa          text not null check (alternativa in ('prudente','equilibrada','campana','fija','ajustada')),
  estado               text not null default 'borrador'
                       check (estado in ('borrador','propuesto','validado','observado','en_comite','aprobado','rechazado')),
  version              int not null default 1,
  propuesta_padre_id   uuid references public.propuestas(id),
  tcea                 numeric(7,5),
  total_interes        numeric(12,2),
  total_seguro         numeric(12,2),
  total_pagar          numeric(12,2),
  ratio_max_p50        numeric(6,3),
  ratio_max_p10        numeric(6,3),
  impago_simulado      numeric(6,4),
  impago_simulado_fija numeric(6,4),
  perdida_esperada     numeric(12,2),
  ciclo                jsonb,        -- salida de las capas 1 y 2 (P10, P50, P90 por mes)
  simulacion           jsonb,        -- resultados Monte Carlo por escenario
  sustento             jsonb,        -- texto del sustento para comité
  asesor_id            uuid not null default auth.uid() references public.perfiles(id),
  creado_en            timestamptz not null default now(),
  actualizado_en       timestamptz not null default now()
);

create table if not exists public.cuotas (
  id                 bigserial primary key,
  propuesta_id       uuid not null references public.propuestas(id) on delete cascade,
  numero             int not null,
  fecha_vencimiento  date not null,
  dias               int not null,
  etapa              text not null,
  meses              int[] not null,
  saldo_inicial      numeric(12,2) not null,
  seguro             numeric(12,2) not null,
  interes            numeric(12,2) not null,
  capital            numeric(12,2) not null,
  cuota              numeric(12,2) not null,
  saldo_final        numeric(12,2) not null,
  utilidad_esperada  numeric(12,2),
  ratio_p50          numeric(6,3),
  ratio_p10          numeric(6,3),
  explicacion        text,
  unique (propuesta_id, numero)
);

create table if not exists public.eventos_auditoria (
  id               bigserial primary key,
  propuesta_id     uuid not null references public.propuestas(id) on delete cascade,
  usuario_id       uuid references public.perfiles(id),
  accion           text not null,
  estado_anterior  text,
  estado_nuevo     text,
  comentario       text,
  creado_en        timestamptz not null default now()
);

create index if not exists idx_clientes_asesor     on public.clientes(asesor_id);
create index if not exists idx_eval_cliente        on public.evaluaciones(cliente_id);
create index if not exists idx_prop_eval           on public.propuestas(evaluacion_id);
create index if not exists idx_prop_estado         on public.propuestas(estado);
create index if not exists idx_cuotas_prop         on public.cuotas(propuesta_id);
create index if not exists idx_audit_prop          on public.eventos_auditoria(propuesta_id);

-- ---------------------------------------------------------------------
-- 5. Funciones y disparadores
-- ---------------------------------------------------------------------

-- Crea el perfil automáticamente cuando alguien se registra
create or replace function public.crear_perfil()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (id, nombre)
  values (new.id, coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)))
  on conflict (id) do nothing;
  return new;
end $$;

drop trigger if exists al_crear_usuario on auth.users;
create trigger al_crear_usuario after insert on auth.users
  for each row execute function public.crear_perfil();

-- Rol del usuario actual (se usa en las políticas RLS)
create or replace function public.rol_actual()
returns text language sql stable security definer set search_path = public as $$
  select rol from public.perfiles where id = auth.uid()
$$;

-- Registra en auditoría la creación de cada propuesta
create or replace function public.auditar_creacion()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.eventos_auditoria (propuesta_id, usuario_id, accion, estado_nuevo, comentario)
  values (new.id, auth.uid(), 'crear', new.estado, 'Versión ' || new.version || ' · alternativa ' || new.alternativa);
  return new;
end $$;

drop trigger if exists al_crear_propuesta on public.propuestas;
create trigger al_crear_propuesta after insert on public.propuestas
  for each row execute function public.auditar_creacion();

-- Flujo de estados: Borrador → Propuesto → Validado/Observado → En comité → Aprobado/Rechazado
create or replace function public.cambiar_estado(p_propuesta uuid, p_nuevo text, p_comentario text default null)
returns public.propuestas language plpgsql security definer set search_path = public as $$
declare
  v_prop  public.propuestas;
  v_rol   text := public.rol_actual();
  v_ok    boolean := false;
begin
  select * into v_prop from public.propuestas where id = p_propuesta for update;
  if not found then raise exception 'La propuesta no existe'; end if;

  v_ok := case
    when v_prop.estado = 'borrador'  and p_nuevo = 'propuesto'                   and (v_rol = 'admin' or v_prop.asesor_id = auth.uid()) then true
    when v_prop.estado = 'observado' and p_nuevo = 'propuesto'                   and (v_rol = 'admin' or v_prop.asesor_id = auth.uid()) then true
    when v_prop.estado = 'propuesto' and p_nuevo in ('validado','observado')     and v_rol in ('riesgos','admin') then true
    when v_prop.estado = 'validado'  and p_nuevo = 'en_comite'                   and (v_rol in ('riesgos','admin') or v_prop.asesor_id = auth.uid()) then true
    when v_prop.estado = 'en_comite' and p_nuevo in ('aprobado','rechazado','observado') and v_rol in ('comite','admin') then true
    else false end;

  if not v_ok then
    raise exception 'Cambio no permitido: % → % para el rol %', v_prop.estado, p_nuevo, coalesce(v_rol, 'sin rol');
  end if;
  if p_nuevo = 'observado' and coalesce(trim(p_comentario), '') = '' then
    raise exception 'Para observar una propuesta debes escribir el motivo';
  end if;

  insert into public.eventos_auditoria (propuesta_id, usuario_id, accion, estado_anterior, estado_nuevo, comentario)
  values (p_propuesta, auth.uid(), 'cambiar_estado', v_prop.estado, p_nuevo, p_comentario);
  update public.propuestas set estado = p_nuevo, actualizado_en = now() where id = p_propuesta returning * into v_prop;
  return v_prop;
end $$;

-- Vista para las bandejas de Riesgos y Comité
create or replace view public.v_bandeja with (security_invoker = true) as
select p.id, p.estado, p.alternativa, p.version, p.monto, p.tea, p.plazo_meses, p.fecha_desembolso,
       p.tcea, p.ratio_max_p50, p.ratio_max_p10, p.impago_simulado, p.impago_simulado_fija,
       p.creado_en, p.actualizado_en,
       c.nombre as cliente, c.negocio, s.nombre as sector, z.nombre as zona,
       pr.nombre as producto, pf.nombre as asesor
from public.propuestas p
join public.evaluaciones e on e.id = p.evaluacion_id
join public.clientes c     on c.id = e.cliente_id
join public.sectores s     on s.id = c.sector_id
join public.zonas z        on z.id = c.zona_id
join public.productos pr   on pr.id = p.producto_id
join public.perfiles pf    on pf.id = p.asesor_id;
