-- =====================================================================
-- Asignar roles (ejecutar DESPUÉS de que cada persona se registre en la app)
-- Todos se registran como "asesor"; este script cambia a los demás.
-- Roles: asesor (por defecto), riesgos, comite, admin
-- =====================================================================
update public.perfiles p set rol = v.rol, nombre = coalesce(nullif(p.nombre, ''), v.nombre)
  from auth.users u,
       (values ('asesor@credisync.pe',  'asesor',  'Asesor de prueba'),
               ('riesgos@credisync.pe', 'riesgos', 'Analista de Riesgos'),
               ('comite@credisync.pe',  'comite',  'Comité de Créditos'),
               ('admin@credisync.pe',   'admin',   'Administrador'))
       as v(correo, rol, nombre)
 where u.id = p.id and lower(u.email) = v.correo;

-- Ver cómo quedaron (deben salir 4 filas, cada una con su rol):
select u.email, p.nombre, p.rol from public.perfiles p join auth.users u on u.id = p.id order by p.rol;
