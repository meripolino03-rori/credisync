-- =====================================================================
-- 003: Permisos de tablas para la API de Supabase
-- Los proyectos nuevos de Supabase ya no dan permisos automáticos a las
-- tablas creadas por SQL. Sin esto aparece "permission denied for table".
-- La seguridad fila por fila sigue a cargo de las políticas RLS (002).
-- =====================================================================
grant usage on schema public to anon, authenticated, service_role;

-- Backend (secret key): acceso completo, lo usa el motor
grant all on all tables    in schema public to service_role;
grant all on all sequences in schema public to service_role;
grant execute on all functions in schema public to service_role;

-- Usuarios con sesión iniciada: RLS decide qué filas ve cada rol
grant select, insert, update, delete on all tables in schema public to authenticated;
grant usage, select on all sequences in schema public to authenticated;
grant execute on all functions in schema public to authenticated;

-- Tablas futuras
alter default privileges in schema public grant all on tables    to service_role;
alter default privileges in schema public grant all on sequences to service_role;
alter default privileges in schema public grant select, insert, update, delete on tables to authenticated;
alter default privileges in schema public grant usage, select on sequences to authenticated;

-- Comprobación: debe devolver 12 filas con "true" en las dos columnas
select c.relname as tabla,
       has_table_privilege('service_role', c.oid, 'SELECT') as backend,
       has_table_privilege('authenticated', c.oid, 'SELECT') as usuarios
from pg_class c join pg_namespace n on n.oid = c.relnamespace
where n.nspname = 'public' and c.relkind = 'r'
order by 1;
