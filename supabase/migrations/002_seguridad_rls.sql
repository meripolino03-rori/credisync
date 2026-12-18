-- =====================================================================
-- CrediSync · Seguridad a nivel de filas (RLS)
-- Regla general:
--   · El asesor ve y edita solo sus clientes, evaluaciones y propuestas.
--   · Riesgos, comité y admin pueden ver todo y cambian estados con cambiar_estado().
--   · Los catálogos los lee cualquier usuario autenticado; solo admin los modifica.
-- =====================================================================

alter table public.perfiles             enable row level security;
alter table public.productos            enable row level security;
alter table public.sectores             enable row level security;
alter table public.zonas                enable row level security;
alter table public.series_sector_zona   enable row level security;
alter table public.indices_estacionales enable row level security;
alter table public.clientes             enable row level security;
alter table public.evaluaciones         enable row level security;
alter table public.calendarios_negocio  enable row level security;
alter table public.propuestas           enable row level security;
alter table public.cuotas               enable row level security;
alter table public.eventos_auditoria    enable row level security;

-- Perfiles
drop policy if exists perfiles_leer on public.perfiles;
create policy perfiles_leer on public.perfiles for select to authenticated
  using (id = auth.uid() or public.rol_actual() in ('riesgos','comite','admin'));
drop policy if exists perfiles_editar_propio on public.perfiles;
create policy perfiles_editar_propio on public.perfiles for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid() and rol = public.rol_actual());  -- nadie puede cambiarse su propio rol
drop policy if exists perfiles_admin on public.perfiles;
create policy perfiles_admin on public.perfiles for all to authenticated
  using (public.rol_actual() = 'admin') with check (public.rol_actual() = 'admin');

-- Catálogos: lectura para todos los autenticados, escritura solo admin
do $$
declare t text;
begin
  foreach t in array array['productos','sectores','zonas','series_sector_zona','indices_estacionales'] loop
    execute format('drop policy if exists %1$s_leer on public.%1$s', t);
    execute format('create policy %1$s_leer on public.%1$s for select to authenticated using (true)', t);
    execute format('drop policy if exists %1$s_admin on public.%1$s', t);
    execute format('create policy %1$s_admin on public.%1$s for all to authenticated using (public.rol_actual() = ''admin'') with check (public.rol_actual() = ''admin'')', t);
  end loop;
end $$;

-- Clientes
drop policy if exists clientes_leer on public.clientes;
create policy clientes_leer on public.clientes for select to authenticated
  using (asesor_id = auth.uid() or public.rol_actual() in ('riesgos','comite','admin'));
drop policy if exists clientes_crear on public.clientes;
create policy clientes_crear on public.clientes for insert to authenticated
  with check (asesor_id = auth.uid());
drop policy if exists clientes_editar on public.clientes;
create policy clientes_editar on public.clientes for update to authenticated
  using (asesor_id = auth.uid()) with check (asesor_id = auth.uid());
drop policy if exists clientes_borrar on public.clientes;
create policy clientes_borrar on public.clientes for delete to authenticated
  using (asesor_id = auth.uid());

-- Evaluaciones
drop policy if exists eval_leer on public.evaluaciones;
create policy eval_leer on public.evaluaciones for select to authenticated
  using (asesor_id = auth.uid() or public.rol_actual() in ('riesgos','comite','admin'));
drop policy if exists eval_crear on public.evaluaciones;
create policy eval_crear on public.evaluaciones for insert to authenticated
  with check (asesor_id = auth.uid()
              and exists (select 1 from public.clientes c where c.id = cliente_id and c.asesor_id = auth.uid()));
drop policy if exists eval_editar on public.evaluaciones;
create policy eval_editar on public.evaluaciones for update to authenticated
  using (asesor_id = auth.uid()) with check (asesor_id = auth.uid());

-- Calendario del negocio (hereda el permiso de su evaluación)
drop policy if exists cal_leer on public.calendarios_negocio;
create policy cal_leer on public.calendarios_negocio for select to authenticated
  using (exists (select 1 from public.evaluaciones e where e.id = evaluacion_id
                 and (e.asesor_id = auth.uid() or public.rol_actual() in ('riesgos','comite','admin'))));
drop policy if exists cal_escribir on public.calendarios_negocio;
create policy cal_escribir on public.calendarios_negocio for all to authenticated
  using (exists (select 1 from public.evaluaciones e where e.id = evaluacion_id and e.asesor_id = auth.uid()))
  with check (exists (select 1 from public.evaluaciones e where e.id = evaluacion_id and e.asesor_id = auth.uid()));

-- Propuestas: el asesor crea y edita solo borradores; los estados se cambian con cambiar_estado()
drop policy if exists prop_leer on public.propuestas;
create policy prop_leer on public.propuestas for select to authenticated
  using (asesor_id = auth.uid() or public.rol_actual() in ('riesgos','comite','admin'));
drop policy if exists prop_crear on public.propuestas;
create policy prop_crear on public.propuestas for insert to authenticated
  with check (asesor_id = auth.uid() and estado = 'borrador'
              and exists (select 1 from public.evaluaciones e where e.id = evaluacion_id and e.asesor_id = auth.uid()));
drop policy if exists prop_editar_borrador on public.propuestas;
create policy prop_editar_borrador on public.propuestas for update to authenticated
  using (asesor_id = auth.uid() and estado = 'borrador')
  with check (asesor_id = auth.uid() and estado = 'borrador');
drop policy if exists prop_borrar_borrador on public.propuestas;
create policy prop_borrar_borrador on public.propuestas for delete to authenticated
  using (asesor_id = auth.uid() and estado = 'borrador');

-- Cuotas (heredan el permiso de su propuesta; solo se escriben mientras es borrador)
drop policy if exists cuotas_leer on public.cuotas;
create policy cuotas_leer on public.cuotas for select to authenticated
  using (exists (select 1 from public.propuestas p where p.id = propuesta_id
                 and (p.asesor_id = auth.uid() or public.rol_actual() in ('riesgos','comite','admin'))));
drop policy if exists cuotas_escribir on public.cuotas;
create policy cuotas_escribir on public.cuotas for all to authenticated
  using (exists (select 1 from public.propuestas p where p.id = propuesta_id and p.asesor_id = auth.uid() and p.estado = 'borrador'))
  with check (exists (select 1 from public.propuestas p where p.id = propuesta_id and p.asesor_id = auth.uid() and p.estado = 'borrador'));

-- Auditoría: solo lectura (la escriben las funciones)
drop policy if exists audit_leer on public.eventos_auditoria;
create policy audit_leer on public.eventos_auditoria for select to authenticated
  using (exists (select 1 from public.propuestas p where p.id = propuesta_id
                 and (p.asesor_id = auth.uid() or public.rol_actual() in ('riesgos','comite','admin'))));

-- Permisos de ejecución
revoke all on function public.cambiar_estado(uuid, text, text) from public, anon;
grant execute on function public.cambiar_estado(uuid, text, text) to authenticated;
grant execute on function public.rol_actual() to authenticated;
grant select on public.v_bandeja to authenticated;
