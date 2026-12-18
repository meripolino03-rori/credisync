import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useEstado } from '../estado'
import { Kpi, TablaCuotas } from '../components/Comunes'
import { ESTADOS, fecha, num, pct, soles } from '../lib/formato'
import type { Cuota, Escenario, Sustento } from '../types'

interface Propuesta {
  id: string; estado: string; alternativa: string; version: number; monto: number; tea: number; plazo_meses: number; fecha_desembolso: string
  tcea: number; total_interes: number; total_pagar: number; ratio_max_p50: number; ratio_max_p10: number
  impago_simulado: number; impago_simulado_fija: number; asesor_id: string; sustento: Sustento | null
  simulacion: { plan: Record<string, Escenario>; fija: Record<string, Escenario> } | null
  productos: { nombre: string; factor_cuota_utilidad: number } | null
  evaluaciones: { clientes: { nombre: string; negocio: string } | null } | null
}
interface Evento { id: number; accion: string; estado_anterior: string | null; estado_nuevo: string | null; comentario: string | null; creado_en: string; perfiles: { nombre: string } | null }

// Acciones disponibles según el estado y el rol (la base de datos vuelve a validarlas en cambiar_estado)
function acciones(estado: string, rol: string, esAutor: boolean): [string, string][] {
  const a: [string, string][] = []
  if ((estado === 'borrador' || estado === 'observado') && (esAutor || rol === 'admin')) a.push(['propuesto', 'Enviar a Riesgos'])
  if (estado === 'propuesto' && ['riesgos', 'admin'].includes(rol)) a.push(['validado', 'Validar'], ['observado', 'Observar'])
  if (estado === 'validado' && (['riesgos', 'admin'].includes(rol) || esAutor)) a.push(['en_comite', 'Pasar a comité'])
  if (estado === 'en_comite' && ['comite', 'admin'].includes(rol)) a.push(['aprobado', 'Aprobar'], ['observado', 'Observar'], ['rechazado', 'Rechazar'])
  return a
}

export default function VerPropuesta() {
  const { id } = useParams()
  const { perfil, sesion } = useEstado()
  const [p, setP] = useState<Propuesta | null>(null)
  const [cuotas, setCuotas] = useState<Cuota[]>([])
  const [eventos, setEventos] = useState<Evento[]>([])
  const [comentario, setComentario] = useState('')
  const [error, setError] = useState<string | null>(null)

  const cargar = useCallback(async () => {
    const [a, b, c] = await Promise.all([
      supabase.from('propuestas').select('*, productos(nombre, factor_cuota_utilidad), evaluaciones(clientes(nombre, negocio))').eq('id', id!).single(),
      supabase.from('cuotas').select('*').eq('propuesta_id', id!).order('numero'),
      supabase.from('eventos_auditoria').select('*, perfiles(nombre)').eq('propuesta_id', id!).order('id'),
    ])
    if (a.error) { setError(a.error.message); return }
    setP(a.data as unknown as Propuesta)
    setCuotas(((b.data ?? []) as Record<string, unknown>[]).map(x => ({ ...x, pendiente_seguro: 0, pendiente_interes: 0, utilidad_p10: null } as unknown as Cuota)))
    setEventos((c.data ?? []) as unknown as Evento[])
  }, [id])
  useEffect(() => { cargar() }, [cargar])

  const cambiar = async (nuevo: string) => {
    setError(null)
    const r = await supabase.rpc('cambiar_estado', { p_propuesta: id, p_nuevo: nuevo, p_comentario: comentario || null })
    if (r.error) setError(r.error.message)
    else { setComentario(''); cargar() }
  }

  if (error && !p) return <p className="aviso">{error}</p>
  if (!p) return <p>Cargando…</p>
  const factor = Number(p.productos?.factor_cuota_utilidad ?? 0.85)
  const botones = acciones(p.estado, perfil?.rol ?? 'asesor', p.asesor_id === sesion?.user.id)

  return (
    <section>
      <div className="encabezado">
        <div><h1>{p.evaluaciones?.clientes?.nombre} · {p.evaluaciones?.clientes?.negocio}</h1>
          <p className="tenue">{p.productos?.nombre} · alternativa {p.alternativa} · versión {p.version} · desembolso {fecha(p.fecha_desembolso)}</p></div>
        <span className={`estado grande ${p.estado}`}>{ESTADOS[p.estado]}</span>
      </div>
      {error && <p className="aviso">{error}</p>}
      <div className="kpis">
        <Kpi titulo="Monto" valor={soles(p.monto)} nota={`${p.plazo_meses} meses · TEA ${pct(p.tea, 2)}`} />
        <Kpi titulo="TCEA" valor={pct(p.tcea, 2)} />
        <Kpi titulo="Total a pagar" valor={soles(p.total_pagar)} nota={`interés ${soles(p.total_interes)}`} />
        <Kpi titulo="Cuota/Utilidad máx." valor={num(p.ratio_max_p50)} nota={`pesimista ${num(p.ratio_max_p10)} · límite ${num(factor)}`} />
        <Kpi titulo="Impago simulado" valor={pct(p.impago_simulado, 1)} nota={`cuota fija ${pct(p.impago_simulado_fija, 1)}`} />
      </div>
      {botones.length > 0 && (
        <div className="tarjeta">
          <h3>Tu decisión</h3>
          <label>Comentario (obligatorio para observar)<textarea value={comentario} onChange={e => setComentario(e.target.value)} rows={2} /></label>
          <div className="acciones izq">{botones.map(([k, t]) => <button key={k} className={k === 'observado' || k === 'rechazado' ? 'sec' : ''} onClick={() => cambiar(k)}>{t}</button>)}</div>
        </div>
      )}
      <div className="tarjeta"><h3>Cronograma</h3><TablaCuotas cuotas={cuotas} factor={factor} /></div>
      <div className="grilla2">
        {p.sustento && (
          <div className="tarjeta"><h3>Sustento</h3><p>{p.sustento.resumen}</p><ul className="reglas">{p.sustento.reglas.map(x => <li key={x}>{x}</li>)}</ul></div>
        )}
        <div className="tarjeta"><h3>Historial (auditoría)</h3>
          <ul className="historial">{eventos.map(e => (
            <li key={e.id}><b>{fecha(e.creado_en)}</b> · {e.perfiles?.nombre ?? '—'} · {e.accion === 'crear' ? 'creó la propuesta' : `${ESTADOS[e.estado_anterior ?? ''] ?? e.estado_anterior} → ${ESTADOS[e.estado_nuevo ?? ''] ?? e.estado_nuevo}`}
              {e.comentario && <><br /><i>{e.comentario}</i></>}</li>))}
          </ul></div>
      </div>
    </section>
  )
}
