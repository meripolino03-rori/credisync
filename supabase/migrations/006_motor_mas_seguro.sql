-- =====================================================================
-- 006: Ajuste de los clientes de ejemplo para la versión del motor que se
-- protege contra una campaña retrasada.
--  · Rosa Paredes: julio marcado como mes de más venta (uniformes), igual que el caso del informe.
--  · Clientes de ejemplo con gastos que permiten un crédito (antes algunos tenían meses con utilidad negativa).
-- Solo cambia la evaluación que cargó el archivo 005 (hace 6 meses); no toca evaluaciones hechas en la app.
-- Se puede ejecutar dos veces.
-- =====================================================================
update public.evaluaciones e
   set gastos_operativos = v.gop, gastos_familiares = v.gfam, otras_cuotas = v.otras
  from public.clientes c,
       (values ('70123456', 630, 420, 210), ('41234567', 1020, 600, 340), ('44567890', 1280, 680, 260),
               ('46789012', 1080, 420, 0), ('47890123', 140, 320, 0), ('49012345', 600, 360, 320), ('48901234', 150, 250, 0))
       as v(dni, gop, gfam, otras)
 where e.cliente_id = c.id and c.documento = v.dni and e.creado_en < now() - interval '150 days';

update public.calendarios_negocio k
   set meses_altos = array[1,2,3,7]
  from public.evaluaciones e join public.clientes c on c.id = e.cliente_id
 where k.evaluacion_id = e.id and c.documento = '45678912' and e.creado_en < now() - interval '150 days'
   and not (7 = any(k.meses_altos));

-- Comprobación: utilidad neta mensual de los clientes de ejemplo
select c.nombre, e.utilidad_neta_mensual
  from public.clientes c join public.evaluaciones e on e.cliente_id = c.id
 where e.creado_en < now() - interval '150 days'
 order by c.nombre;
