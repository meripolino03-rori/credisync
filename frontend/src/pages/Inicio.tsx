import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useEstado } from '../estado'
import { Accion, Aviso, Kpi } from '../components/Comunes'
import { IFlecha } from '../components/Iconos'
import { ESTADOS, fechaHora, soles } from '../lib/formato'

interface Fila {
  id: string; estado: string; alternativa: string; version: number; monto: number; plazo_meses: number; creado_en: string
  evaluaciones: { clientes: { nombre: string; negocio: string } | null } | null
}

export default function Inicio() {
  const { sesion, perfil, trabajo } = useEstado()
  const nav = useNavigate()
  const [filas, setFilas] = useState<Fila[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    if (!sesion) return
    supabase.from('propuestas')
      .select('id, estado, alternativa, version, monto, plazo_meses, creado_en, evaluaciones(clientes(nombre, negocio))')
      .eq('asesor_id', sesion.user.id).order('creado_en', { ascending: false })
      .then(({ data, error }) => { if (error) setError(error.message); else setFilas((data ?? []) as unknown as Fila[]) })
  }, [sesion])

  const cuenta = (...e: string[]) => filas.filter(f => e.includes(f.estado)).length

  return (
    <section className="pantalla">
      <div className="encabezado">
        <div><p className="sobre">{perfil?.rol === 'asesor' ? 'Asesor de negocios' : `Rol: ${perfil?.rol ?? ''}`}</p><h1>Hola, {perfil?.nombre || 'asesor'}</h1></div>
        <div className="botones">
          {trabajo?.respuesta && <button onClick={() => nav('/planes')}>Seguir con {trabajo.cliente.nombre}</button>}
          <Accion color="carbon" onClick={() => nav('/nueva')}>Nueva evaluación</Accion>
        </div>
      </div>
      {error && <Aviso titulo="No se pudieron leer tus propuestas">{error}</Aviso>}
      <div className="kpis">
        <Kpi color="carbon" titulo="Enviadas a Riesgos" valor={String(cuenta('propuesto'))} nota="esperan validación" />
        <Kpi color="lavanda" titulo="En revisión" valor={String(cuenta('validado', 'en_comite', 'observado'))} nota="validadas, en comité u observadas" />
        <Kpi color="petroleo" titulo="Aprobadas" valor={String(cuenta('aprobado'))} nota="cronograma por ciclo" />
        <Kpi color="gris" titulo="Borradores" valor={String(cuenta('borrador'))} nota="sin enviar" />
      </div>
      <div className="panel flex estira">
        <h3>Tus propuestas</h3>
        <div className="scroll estira">
        {filas.length === 0 ? (
          <p className="vacio">Aún no tienes propuestas. Empieza con una <Link to="/nueva">nueva evaluación</Link>; puedes cargar el cliente de ejemplo.</p>
        ) : filas.map(f => (
          <Link key={f.id} to={`/propuesta/${f.id}`} className="fila-exp">
            <div><b>{f.evaluaciones?.clientes?.nombre}</b><small>{f.evaluaciones?.clientes?.negocio}</small></div>
            <div><b>{soles(f.monto)}</b><small>{f.plazo_meses} meses · {f.alternativa}</small></div>
            <div><b>Exp. {f.id.slice(0, 8).toUpperCase()} · v{f.version}</b><small>creado por ti · {fechaHora(f.creado_en)}</small></div>
            <span className={`estado ${f.estado}`}>{ESTADOS[f.estado]}</span>
            <span className="flecha chica"><IFlecha /></span>
          </Link>
        ))}
        </div>
      </div>
    </section>
  )
}
