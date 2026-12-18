import { useCallback, useEffect, useState } from 'react'
import { useParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useEstado } from '../estado'
import { Accion, Aviso, CuotaVsUtilidad, Escenarios, Kpi, Pestanas, TablaCuotas } from '../components/Comunes'
import { ICheck } from '../components/Iconos'
import { ESTADOS, fecha, num, pct, soles } from '../lib/formato'
import type { Cuota, Escenario, Sustento } from '../types'

interface Propuesta {
  id: string; estado: string; alternativa: string; version: number; monto: number; tea: number; plazo_meses: number; fecha_desembolso: string
  tcea: number; total_interes: number; total_pagar: number; ratio_max_p50: number; ratio_max_p10: number
  impago_simulado: number; impago_simulado_fija: number; asesor_id: string; sustento: Sustento | null
  simulacion: { plan: Record<string, Escenario>; fija: Record<string, Escenario> } | null
  ciclo: { confianza: string; peso_cliente: number } | null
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
  const [vista, setVista] = useState<'escenarios' | 'grafico' | 'tabla' | 'sustento' | 'historial'>('escenarios')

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

  if (error && !p) return <Aviso titulo="No se pudo abrir la propuesta">{error}</Aviso>
  if (!p) return <p className="tenue">Cargando…</p>
  const rol = perfil?.rol ?? 'asesor'
  const factor = Number(p.productos?.factor_cuota_utilidad ?? 0.85)
  const botones = acciones(p.estado, rol, p.asesor_id === sesion?.user.id)
  const principal = botones.find(([k]) => !['observado', 'rechazado'].includes(k))
  const secundarios = botones.filter(([k]) => ['observado', 'rechazado'].includes(k))

  // Controles automáticos (pantalla 6)
  const capitales = cuotas.map(c => c.capital).sort((a, b) => b - a)
  const top1 = (capitales[0] ?? 0) / p.monto
  const top3 = capitales.slice(0, 3).reduce((a, x) => a + x, 0) / p.monto
  const sinCapital = cuotas.filter(c => c.capital < 0.01).length
  const retrasoPlan = p.simulacion?.plan?.campana_retrasada_nino
  const retrasoFija = p.simulacion?.fija?.campana_retrasada_nino
  const retrasoAtencion = !!retrasoPlan && (retrasoPlan.prob_impago > 0.1 || (!!retrasoFija && retrasoPlan.prob_impago > retrasoFija.prob_impago))
  const peor = cuotas.reduce<Cuota | null>((a, c) => (a === null || (c.ratio_p50 ?? 0) > (a.ratio_p50 ?? 0) ? c : a), null)
  const controles: [boolean, string, string][] = [
    [p.ratio_max_p50 <= factor, 'Cuota/Utilidad ≤ factor', `máx. ${num(p.ratio_max_p50)} · límite ${num(factor)}`],
    [top1 <= 0.2 + 1e-6 && top3 <= 0.55 + 1e-6, 'Concentración de capital', `${pct(top1, 1)} · ${pct(top3, 1)}`],
    [sinCapital === 0, 'Gracia y pendientes', sinCapital === 0 ? 'ninguno' : `${sinCapital} cuota(s) sin capital`],
    [!retrasoAtencion, 'Campaña retrasada 1 mes + El Niño', retrasoPlan ? `impago ${pct(retrasoPlan.prob_impago, 0)}${retrasoFija ? ` · fija ${pct(retrasoFija.prob_impago, 0)}` : ''}` : 'sin dato'],
  ]

  // Avance del expediente
  const ORDEN = ['borrador', 'propuesto', 'validado', 'en_comite', 'aprobado']
  const idx = p.estado === 'observado' ? 0 : p.estado === 'rechazado' ? 3 : ORDEN.indexOf(p.estado)
  const pasos: [string, string][] = [
    ['Propuesta', idx >= 1 ? 'hecho' : 'ahora'],
    ['Riesgos', idx >= 2 ? 'hecho' : idx === 1 ? 'ahora' : 'futuro'],
    ['Comité', idx >= 4 || p.estado === 'rechazado' ? 'hecho' : idx === 3 ? 'ahora' : 'futuro'],
  ]
  const expediente = p.id.slice(0, 4).toUpperCase()

  return (
    <section className="pantalla">
      <div className="encabezado">
        <div className="expediente">
          <span className="logo grande" />
          <div><p className="sobre">{rol === 'comite' ? 'Comité de créditos' : rol === 'riesgos' ? `Revisión de riesgos · ${perfil?.nombre}` : 'Expediente'} · {expediente} · versión {p.version} · {p.alternativa}, {p.plazo_meses} meses</p>
            <h1>{p.evaluaciones?.clientes?.nombre} · {p.evaluaciones?.clientes?.negocio}</h1></div>
        </div>
        <div className="flujo">
          {pasos.map(([t, e]) => <span key={t} className={e}>{t}</span>)}
          {['aprobado', 'rechazado', 'observado', 'borrador'].includes(p.estado) &&
            <span className={p.estado === 'aprobado' ? 'aprobado' : p.estado === 'rechazado' ? 'rechazado' : `estado ${p.estado}`}>{ESTADOS[p.estado]}</span>}
        </div>
      </div>
      {error && <Aviso titulo="No se pudo cambiar el estado">{error}</Aviso>}

      <div className="zona" style={{ gridTemplateColumns: '1fr 1.2fr' }}>
        <div className="col">
          <div className="kpis dos">
            <Kpi color="petroleo" titulo="Cuota/Utilidad máx." valor={num(p.ratio_max_p50)} nota={`pesimista ${num(p.ratio_max_p10)}`} />
            <Kpi color="lavanda" titulo="Capital en 3 mayores" valor={pct(top3, 0)} nota={`mayor cuota ${pct(top1, 1)}`} />
            <Kpi color="carbon" titulo="Interés total" valor={soles(p.total_interes).replace(/\.\d\d$/, '')} nota={`total ${soles(p.total_pagar)}`} />
            <Kpi color="gris" titulo="TCEA" valor={pct(p.tcea, 2)} nota={`${p.productos?.nombre} · TEA ${pct(p.tea, 0)}`} />
          </div>
          <div className="panel blanco estira scroll">
            <div className="panel-cab">
              <h3>Controles y supuestos</h3>
              {p.ciclo && <span className="contador c-gris">Confianza <b style={{ color: 'var(--lavanda-osc)' }}>{p.ciclo.confianza}</b></span>}
            </div>
            {controles.map(([ok, t, d]) => (
              <div key={t} className={`control ${ok ? '' : 'atencion'}`}>
                <i className={ok ? 'c-petroleo' : 'c-lavanda'}>{ok ? <ICheck /> : '!'}</i><b>{t}</b><span>{d}</span>
              </div>
            ))}
            <p className="tenue" style={{ fontSize: 11.5 }}>sector + calendario · desembolso {fecha(p.fecha_desembolso)}{peor ? ` · cuota más exigente: N.º ${peor.numero}` : ''}</p>
          </div>
          {botones.length > 0 && (
            <div className="panel" style={{ flex: 'none' }}>
              <input placeholder="Comentario (obligatorio para observar o rechazar)" value={comentario} onChange={e => setComentario(e.target.value)} style={{ marginBottom: 8 }} />
              <div className="acciones">
                {secundarios.map(([k, t]) => <button key={k} className="blanco" onClick={() => cambiar(k)}>{k === 'observado' ? (rol === 'comite' ? 'Pedir ajustes' : 'Observar') : t}</button>)}
                {principal && <Accion color={principal[0] === 'propuesto' ? 'carbon' : 'petroleo'} onClick={() => cambiar(principal[0])}>{principal[0] === 'aprobado' ? 'Aprobar plan' : principal[1]}</Accion>}
              </div>
            </div>
          )}
        </div>

        <div className="panel flex">
          <div className="panel-cab">
            <Pestanas valor={vista} onChange={setVista} opciones={[['escenarios', 'Escenarios'], ['grafico', 'Cuota vs. utilidad'], ['tabla', 'Cronograma'], ['sustento', 'Sustento'], ['historial', `Historial ${eventos.length}`]]} />
          </div>
          <div className="estira scroll" style={{ display: 'flex', flexDirection: 'column' }}>
            {vista === 'escenarios' && <>
              {p.simulacion ? <Escenarios plan={p.simulacion.plan} fija={p.simulacion.fija} /> : <p className="tenue">Sin simulación guardada.</p>}
              {p.sustento && <p className="destacado" style={{ marginTop: 10 }}>{p.sustento.recomendacion}</p>}
            </>}
            {vista === 'grafico' && <CuotaVsUtilidad cuotas={cuotas} factor={factor} />}
            {vista === 'tabla' && <TablaCuotas cuotas={cuotas} factor={factor} />}
            {vista === 'sustento' && (p.sustento ? <>
              <p style={{ fontSize: 13 }}>{p.sustento.resumen}</p>
              <ul className="lista-reglas" style={{ marginTop: 8 }}>{p.sustento.reglas.map(x => { const ok = !x.startsWith('✘'); return <li key={x} className={ok ? '' : 'falla'}><i>{ok ? '✓' : '!'}</i><div>{x.replace(/^[✔✘]\s*/, '')}</div></li> })}</ul>
            </> : <p className="tenue">Sin sustento.</p>)}
            {vista === 'historial' && <ul className="historial">{eventos.map(e => (
              <li key={e.id}><b>{fecha(e.creado_en)}</b> · {e.perfiles?.nombre ?? '—'} · {e.accion === 'crear' ? 'creó la propuesta' : `${ESTADOS[e.estado_anterior ?? ''] ?? e.estado_anterior} → ${ESTADOS[e.estado_nuevo ?? ''] ?? e.estado_nuevo}`}
                {e.comentario && <><br /><i>{e.comentario}</i></>}</li>))}
            </ul>}
          </div>
        </div>
      </div>
    </section>
  )
}
