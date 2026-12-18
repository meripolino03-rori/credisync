-- =====================================================================
-- 005: Cartera de clientes de la Caja
--  · DNI del titular y RUC por separado, teléfono y dirección del negocio
--  · listar_clientes: buscar en toda la cartera por nombre, negocio, DNI o RUC
--  · propuestas_cliente: historial de propuestas de un cliente
--  · buscar_cliente: ahora encuentra por DNI o por RUC
--  · 10 clientes de ejemplo con su última evaluación (datos sintéticos)
-- Ejecutar después de 004. Se puede ejecutar dos veces.
-- =====================================================================

alter table public.clientes
  add column if not exists ruc       text,
  add column if not exists telefono  text,
  add column if not exists direccion text;
do $$ begin
  alter table public.clientes add constraint clientes_ruc_check check (ruc is null or ruc ~ '^(10|15|17|20)[0-9]{9}$');
exception when duplicate_object then null; end $$;
create index if not exists clientes_documento_idx on public.clientes (documento);
create index if not exists clientes_ruc_idx on public.clientes (ruc);

-- Buscar por DNI o RUC ----------------------------------------------------
create or replace function public.buscar_cliente(p_documento text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  v_doc text := regexp_replace(coalesce(p_documento, ''), '\D', '', 'g');
  c record; ev record; cal record;
  v_ev jsonb := null; v_cal jsonb := null;
begin
  if auth.uid() is null then raise exception 'Inicia sesión para buscar clientes'; end if;
  if length(v_doc) < 8 then return null; end if;

  select cl.documento, cl.ruc, cl.nombre, cl.negocio, cl.formal, cl.telefono, cl.direccion, s.codigo as sector, z.codigo as zona
    into c
    from clientes cl join sectores s on s.id = cl.sector_id join zonas z on z.id = cl.zona_id
   where cl.documento = v_doc or cl.ruc = v_doc
   order by cl.creado_en desc limit 1;
  if not found then return null; end if;

  select e.* into ev from evaluaciones e join clientes cl on cl.id = e.cliente_id
   where cl.documento = c.documento order by e.creado_en desc limit 1;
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
    'documento', c.documento, 'ruc', c.ruc, 'nombre', c.nombre, 'negocio', c.negocio, 'formal', c.formal,
    'telefono', c.telefono, 'direccion', c.direccion, 'sector', c.sector, 'zona', c.zona,
    'evaluacion', v_ev, 'calendario', v_cal,
    'propuestas', (select count(*) from propuestas p join evaluaciones e on e.id = p.evaluacion_id
                     join clientes cl on cl.id = e.cliente_id where cl.documento = c.documento),
    'aprobadas',  (select count(*) from propuestas p join evaluaciones e on e.id = p.evaluacion_id
                     join clientes cl on cl.id = e.cliente_id where cl.documento = c.documento and p.estado = 'aprobado'),
    'ultima_aprobada', (select max(p.actualizado_en) from propuestas p join evaluaciones e on e.id = p.evaluacion_id
                     join clientes cl on cl.id = e.cliente_id where cl.documento = c.documento and p.estado = 'aprobado'));
end $$;

-- Cartera: lista de clientes con su resumen --------------------------------
create or replace function public.listar_clientes(p_texto text default '')
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare v_t text := '%' || lower(trim(coalesce(p_texto, ''))) || '%';
begin
  if auth.uid() is null then raise exception 'Inicia sesión para ver la cartera'; end if;
  return coalesce((
    select jsonb_agg(x order by x->>'nombre')
      from (
        select distinct on (cl.documento) jsonb_build_object(
          'documento', cl.documento, 'ruc', cl.ruc, 'nombre', cl.nombre, 'negocio', cl.negocio, 'formal', cl.formal,
          'telefono', cl.telefono, 'direccion', cl.direccion,
          'sector', s.codigo, 'sector_nombre', s.nombre, 'zona', z.codigo, 'zona_nombre', z.nombre,
          'asesor', pf.nombre, 'registrado', cl.creado_en,
          'utilidad_neta', (select e.utilidad_neta_mensual from evaluaciones e join clientes c2 on c2.id = e.cliente_id
                             where c2.documento = cl.documento order by e.creado_en desc limit 1),
          'ventas', (select e.ventas_mensuales_promedio from evaluaciones e join clientes c2 on c2.id = e.cliente_id
                             where c2.documento = cl.documento order by e.creado_en desc limit 1),
          'calendario', (select jsonb_build_object('meses_altos', k.meses_altos, 'meses_bajos', k.meses_bajos, 'meses_compra', k.meses_compra)
                           from calendarios_negocio k join evaluaciones e on e.id = k.evaluacion_id join clientes c2 on c2.id = e.cliente_id
                          where c2.documento = cl.documento order by e.creado_en desc limit 1),
          'propuestas', (select count(*) from propuestas p join evaluaciones e on e.id = p.evaluacion_id
                           join clientes c2 on c2.id = e.cliente_id where c2.documento = cl.documento),
          'ultimo_estado', (select p.estado from propuestas p join evaluaciones e on e.id = p.evaluacion_id
                           join clientes c2 on c2.id = e.cliente_id where c2.documento = cl.documento order by p.creado_en desc limit 1)
        ) as x
          from clientes cl
          join sectores s on s.id = cl.sector_id
          join zonas z on z.id = cl.zona_id
          left join perfiles pf on pf.id = cl.asesor_id
         where lower(cl.nombre) like v_t or lower(cl.negocio) like v_t or cl.documento like v_t or coalesce(cl.ruc, '') like v_t
         order by cl.documento, cl.creado_en desc
         limit 300
      ) t), '[]'::jsonb);
end $$;

-- Historial de propuestas de un cliente -----------------------------------
create or replace function public.propuestas_cliente(p_documento text)
returns jsonb language plpgsql stable security definer set search_path = public as $$
begin
  if auth.uid() is null then raise exception 'Inicia sesión'; end if;
  return coalesce((
    select jsonb_agg(jsonb_build_object(
             'id', p.id, 'fecha', p.creado_en, 'monto', p.monto, 'plazo_meses', p.plazo_meses, 'estado', p.estado,
             'version', p.version, 'alternativa', p.alternativa, 'asesor', pf.nombre, 'asesor_id', p.asesor_id) order by p.creado_en desc)
      from propuestas p
      join evaluaciones e on e.id = p.evaluacion_id
      join clientes cl on cl.id = e.cliente_id
      left join perfiles pf on pf.id = p.asesor_id
     where cl.documento = regexp_replace(coalesce(p_documento, ''), '\D', '', 'g')), '[]'::jsonb);
end $$;

revoke execute on function public.buscar_cliente(text) from public, anon;
revoke execute on function public.listar_clientes(text) from public, anon;
revoke execute on function public.propuestas_cliente(text) from public, anon;
grant execute on function public.buscar_cliente(text) to authenticated;
grant execute on function public.listar_clientes(text) to authenticated;
grant execute on function public.propuestas_cliente(text) to authenticated;

-- Clientes de ejemplo (sintéticos) ----------------------------------------
-- Se asignan al primer usuario registrado. Si aún no hay usuarios, no se cargan:
-- crea tu usuario en la app y vuelve a ejecutar este archivo.
do $$
declare
  v_asesor uuid;
  r record;
  v_cli uuid;
  v_ev uuid;
begin
  select id into v_asesor from public.perfiles order by creado_en limit 1;
  if v_asesor is null then
    raise notice 'No hay usuarios todavía: crea uno en la app y vuelve a ejecutar este archivo para cargar los clientes de ejemplo.';
    return;
  end if;
  for r in
    select * from (values
      ('45678912', '10456789121', 'Rosa Paredes Vásquez',      'Librería Rosita (útiles escolares)',    'UTILES',       'TRU', true,  '949 123 456', 'Jr. Pizarro 512, Trujillo',             3800,  0.35, 300,  170, 0,   array[1,2,3,7],    array[4,5,6,8,9],     0.80, array[12],   0,  'Inicio de clases y campaña navideña', 'Cuaderno de ventas'),
      ('70123456', '20601234567', 'Juan Carlos Rojas León',    'Agroexportadora Rojas (acopio de espárrago)', 'AGROEXP', 'VIR', true,  '944 556 120', 'Carretera Panamericana km 512, Virú',   9000,  0.55, 630,  420, 210, array[8,9,10,11], array[1,2,3],         0.90, array[6,7],  30, 'Campaña de cosecha de agosto a noviembre', 'Boletas y facturas'),
      ('41234567', '10412345671', 'María Elena Cruz Díaz',     'Transportes Cruz (combi La Esperanza–Trujillo)', 'TRANSPORTE', 'LES', true, '948 770 331', 'Av. Condorcanqui 1180, La Esperanza', 6500, 0.45, 1020, 600, 340, array[1,7,12],   array[5,6,9],         0.30, array[]::int[], 0, 'Fiestas Patrias, Navidad y vacaciones', 'Billetera digital o POS'),
      ('42345678', null,          'Pedro Huamán Quispe',       'Bodega Don Pedro',                      'ABARROTES',    'TRU', false, '951 220 874', 'Calle Los Olivos 233, El Porvenir',     4200,  0.70, 250,  350, 0,   array[12],       array[2],             0.25, array[11],   0,  'Navidad', 'Estimación del asesor en la visita'),
      ('43456789', '10434567891', 'Lucía Ramírez Soto',        'Lácteos La Pradera (quesos y yogur)',   'GANADERIA',    'HCO', true,  '962 314 008', 'Jr. Dos de Mayo 845, Huánuco',          5000,  0.50, 600,  500, 200, array[7,8,9],     array[2,3,11],        0.40, array[4],    15, 'Fiestas de San Juan y Fiestas Patrias', 'Boletas y facturas'),
      ('44567890', '10445678901', 'Carlos Mendoza Ríos',       'Cevichería El Muelle',                  'RESTAURANTE',  'TRU', true,  '947 880 912', 'Av. Larco 1022, Huanchaco',             7000,  0.45, 1280, 680, 260, array[1,2,7,12],  array[6,9],           0.35, array[]::int[], 0, 'Verano, Fiestas Patrias y fin de año', 'Declaración SUNAT'),
      ('46789012', '20605678901', 'Ana Lucía Torres Vega',     'Instituto Futuro (cursos de computación)', 'CAPACITACION', 'TRU', true, '955 402 117', 'Av. España 1450, Trujillo',             5500,  0.25, 1080, 420, 0,   array[1,2,3,8],   array[7,11,12],       0.60, array[]::int[], 0, 'Ciclo de verano y ciclo de agosto', 'Declaración SUNAT'),
      ('47890123', null,          'José Luis Chávez Paz',      'Útiles y Bazar Chávez',                 'UTILES',       'LES', false, '943 118 560', 'Mercado La Esperanza, puesto 48',       2600,  0.40, 140,  320, 0,   array[2,3],       array[5,6,7,8,9,10],  1.00, array[1,11], 0,  'Inicio de clases', 'Cuaderno de ventas'),
      ('48901234', null,          'Rosa Elvira Flores Lara',   'Abarrotes Flores',                      'ABARROTES',    'HCO', false, '964 731 245', 'Jr. Huallayco 310, Huánuco',            3000,  0.72, 150,  250, 0, array[7,12],      array[2,3],           0.20, array[6,11], 0,  'Fiestas Patrias y Navidad', 'Estimación del asesor en la visita'),
      ('49012345', '10490123451', 'Miguel Ángel Paredes Cueva','Fundo Paredes (palta y arándano)',      'AGROEXP',      'VIR', true,  '949 667 301', 'Sector Santa Elena, Virú',              12000, 0.60, 600,  360, 320, array[5,6,7,8],   array[11,12,1,2],     1.20, array[3,4],  60, 'Cosecha de palta (mayo a agosto)', 'Boletas y facturas')
    ) as t(dni, ruc, nombre, negocio, sector, zona, formal, telefono, direccion, ventas, costo, gop, gfam, otras, altos, bajos, pct, compra, cobranza, fechas, verif)
  loop
    if exists (select 1 from public.clientes where documento = r.dni) then
      update public.clientes set ruc = coalesce(ruc, r.ruc), telefono = coalesce(telefono, r.telefono), direccion = coalesce(direccion, r.direccion)
       where documento = r.dni;
      continue;
    end if;
    insert into public.clientes (documento, ruc, nombre, negocio, sector_id, zona_id, formal, telefono, direccion, asesor_id)
    values (r.dni, r.ruc, r.nombre, r.negocio,
            (select id from public.sectores where codigo = r.sector), (select id from public.zonas where codigo = r.zona),
            r.formal, r.telefono, r.direccion, v_asesor)
    returning id into v_cli;
    insert into public.evaluaciones (cliente_id, asesor_id, ventas_mensuales_promedio, costo_ventas_pct, gastos_operativos,
                                     gastos_familiares, otras_cuotas, tipo_solicitud, verificacion_ventas, creado_en)
    values (v_cli, v_asesor, r.ventas, r.costo, r.gop, r.gfam, r.otras, 'admision', r.verif, now() - interval '6 months')
    returning id into v_ev;
    insert into public.calendarios_negocio (evaluacion_id, meses_altos, meses_bajos, pct_mes_bueno, meses_compra, dias_cobranza, fechas_especiales)
    values (v_ev, r.altos, r.bajos, r.pct, r.compra, r.cobranza, r.fechas);
  end loop;
end $$;

-- Comprobación: cantidad de clientes en la cartera
select count(distinct documento) as clientes_en_cartera from public.clientes;
