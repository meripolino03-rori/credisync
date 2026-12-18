-- =====================================================================
-- Asignar roles (ejecutar DESPUÉS de que cada persona se registre en la app)
-- Cambia los correos por los que usaste al registrarte.
-- Roles: asesor (por defecto), riesgos, comite, admin
-- =====================================================================
update public.perfiles set rol = 'riesgos'
where id = (select id from auth.users where email = 'riesgos@tucorreo.com');

update public.perfiles set rol = 'comite'
where id = (select id from auth.users where email = 'comite@tucorreo.com');

update public.perfiles set rol = 'admin'
where id = (select id from auth.users where email = 'admin@tucorreo.com');

-- Ver cómo quedaron:
select u.email, p.nombre, p.rol from public.perfiles p join auth.users u on u.id = p.id order by p.rol;
