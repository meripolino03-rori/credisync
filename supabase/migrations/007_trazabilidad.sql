-- =====================================================================
-- 007: Trazabilidad en la bandeja
--  · Cada perfil guarda su correo (para identificar quién creó cada propuesta)
--  · La bandeja muestra quién la creó (nombre, rol y correo), cuándo, y quién hizo el último movimiento
--  · Nombres claros para las 4 cuentas de prueba
-- Ejecutar después de 006. Se puede ejecutar dos veces.
-- =====================================================================

alter table public.perfiles add column if not exists correo text;

update public.perfiles p set correo = u.email
  from auth.users u where u.id = p.id and p.correo is distinct from u.email;

create or replace function public.crear_perfil()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.perfiles (id, nombre, correo)
  values (new.id, coalesce(new.raw_user_meta_data->>'nombre', split_part(new.email, '@', 1)), new.email)
  on conflict (id) do update set correo = excluded.correo;
  return new;
end $$;

-- Nombres legibles para las cuentas de prueba (solo si conservan el nombre automático)
update public.perfiles p set nombre = v.nombre
  from (values ('asesor@credisync.pe',  'Asesor de negocios'),
               ('riesgos@credisync.pe', 'Analista de Riesgos'),
               ('comite@credisync.pe',  'Comité de Créditos'),
               ('admin@credisync.pe',   'Administrador')) as v(correo, nombre)
 where lower(p.correo) = v.correo and p.nombre = split_part(v.correo, '@', 1);

-- Bandeja con autoría y último movimiento (las columnas nuevas van al final)
create or replace view public.v_bandeja with (security_invoker = true) as
select p.id, p.estado, p.alternativa, p.version, p.monto, p.tea, p.plazo_meses, p.fecha_desembolso,
       p.tcea, p.ratio_max_p50, p.ratio_max_p10, p.impago_simulado, p.impago_simulado_fija,
       p.creado_en, p.actualizado_en,
       c.nombre as cliente, c.negocio, s.nombre as sector, z.nombre as zona,
       pr.nombre as producto, pf.nombre as asesor,
       pf.rol as asesor_rol, pf.correo as asesor_correo, c.documento, p.asesor_id,
       ult.usuario as ultimo_usuario, ult.rol as ultimo_rol, ult.accion as ultima_accion, ult.estado_nuevo as ultimo_estado, ult.creado_en as ultimo_movimiento
from public.propuestas p
join public.evaluaciones e on e.id = p.evaluacion_id
join public.clientes c     on c.id = e.cliente_id
join public.sectores s     on s.id = c.sector_id
join public.zonas z        on z.id = c.zona_id
join public.productos pr   on pr.id = p.producto_id
join public.perfiles pf    on pf.id = p.asesor_id
left join lateral (
  select coalesce(u.nombre, 'Usuario') as usuario, u.rol, ev.accion, ev.estado_nuevo, ev.creado_en
    from public.eventos_auditoria ev
    left join public.perfiles u on u.id = ev.usuario_id
   where ev.propuesta_id = p.id
   order by ev.creado_en desc, ev.id desc
   limit 1
) ult on true;

grant select on public.v_bandeja to authenticated;

-- Comprobación: cada propuesta con su autor
select cliente, version, estado, asesor, asesor_rol, asesor_correo, ultimo_usuario
  from public.v_bandeja order by creado_en desc limit 10;
