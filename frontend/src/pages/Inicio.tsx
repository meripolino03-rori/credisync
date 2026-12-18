import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useEstado } from '../estado'
import { ESTADOS, fecha, soles } from '../lib/formato'

interface Fila {
  id: string; estado: string; alternativa: string; version: number; monto: number; creado_en: string
  evaluaciones: { clientes: { nombre: string; negocio: string } | null } | null
}

export default function Inicio() {
  const { sesion, perfil } = useEstado()
  const [filas, setFilas] = useState<Fila[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!sesion) return
    supabase.from('propuestas')
      .select('id, estado, alternativa, version, monto, creado_en, evaluaciones(clientes(nombre, negocio))')
      .eq('asesor_id', sesion.user.id).order('creado_en', { ascending: false })
      .then(({ data, error }) => { if (error) setError(error.message); else setFilas((data ?? []) as unknown as Fila[]) })
  }, [sesion])

  return (
    <section>
      <div className="encabezado">
        <div><h1>Hola, {perfil?.nombre || 'asesor'}</h1><p className="tenue">Tus propuestas de cronograma por ciclo y su estado.</p></div>
        <Link to="/nueva" className="boton">+ Nueva evaluación</Link>
      </div>
      {error && <p className="aviso">{error}</p>}
      {filas.length === 0 ? (
        <div className="tarjeta vacio">Aún no tienes propuestas. Empieza con una <Link to="/nueva">nueva evaluación</Link> (puedes cargar el cliente de ejemplo).</div>
      ) : (
        <div className="tarjeta"><table>
          <thead><tr><th>Cliente</th><th>Negocio</th><th>Alternativa</th><th className="d">Monto</th><th>Versión</th><th>Estado</th><th>Fecha</th><th></th></tr></thead>
          <tbody>{filas.map(f => (
            <tr key={f.id}>
              <td>{f.evaluaciones?.clientes?.nombre}</td><td>{f.evaluaciones?.clientes?.negocio}</td><td>{f.alternativa}</td>
              <td className="d">{soles(f.monto)}</td><td>{f.version}</td><td><span className={`estado ${f.estado}`}>{ESTADOS[f.estado]}</span></td>
              <td>{fecha(f.creado_en)}</td><td><Link to={`/propuesta/${f.id}`}>Ver</Link></td>
            </tr>))}
          </tbody>
        </table></div>
      )}
    </section>
  )
}
