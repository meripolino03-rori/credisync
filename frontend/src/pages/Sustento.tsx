import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useEstado } from '../estado'
import { api } from '../lib/api'
import { supabase } from '../lib/supabase'
import { Kpi, TablaCuotas } from '../components/Comunes'
import { fecha, num, pct, soles } from '../lib/formato'
import type { Plan, Sustento as TSustento, Trabajo } from '../types'

export async function guardarPropuesta(trabajo: Trabajo, plan: Plan, sustento: TSustento | null, enviar: boolean): Promise<string> {
  const r = trabajo.respuesta!
  const prod = await supabase.from('productos').select('id').eq('codigo', trabajo.credito.producto).single()
  if (prod.error) throw prod.error
  const p = await supabase.from('propuestas').insert({
    evaluacion_id: trabajo.evaluacion_id, producto_id: prod.data.id, monto: plan.monto, tea: plan.tea, plazo_meses: plan.plazo_meses,
    fecha_desembolso: plan.fecha_desembolso, alternativa: plan.alternativa, tcea: plan.indicadores.tcea,
    total_interes: plan.indicadores.total_interes, total_seguro: plan.indicadores.total_seguro, total_pagar: plan.indicadores.total_pagar,
    ratio_max_p50: plan.indicadores.ratio_max_p50, ratio_max_p10: Math.min(plan.indicadores.ratio_max_p10, 99),
    impago_simulado: plan.simulacion.base.prob_impago, impago_simulado_fija: r.fija.simulacion.base.prob_impago,
    perdida_esperada: plan.simulacion.base.perdida_esperada, ciclo: r.ciclo, simulacion: { plan: plan.simulacion, fija: r.fija.simulacion },
    sustento,
  }).select('id').single()
  if (p.error) throw p.error
  const filas = plan.cuotas.map(c => ({
    propuesta_id: p.data.id, numero: c.numero, fecha_vencimiento: c.fecha_vencimiento, dias: c.dias, etapa: c.etapa, meses: c.meses,
    saldo_inicial: c.saldo_inicial, seguro: c.seguro, interes: c.interes, capital: c.capital, cuota: c.cuota, saldo_final: c.saldo_final,
    utilidad_esperada: c.utilidad_esperada, ratio_p50: c.ratio_p50, ratio_p10: c.ratio_p10, explicacion: c.explicacion,
  }))
  const q = await supabase.from('cuotas').insert(filas)
  if (q.error) throw q.error
  if (enviar) {
    const e = await supabase.rpc('cambiar_estado', { p_propuesta: p.data.id, p_nuevo: 'propuesto', p_comentario: 'Enviado a Riesgos desde CrediSync' })
    if (e.error) throw e.error
  }
  return p.data.id
}

export default function Sustento() {
  const { trabajo, planActual, setTrabajo } = useEstado()
  const nav = useNavigate()
  const plan = planActual()
  const [s, setS] = useState<TSustento | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  useEffect(() => {
    if (!trabajo?.respuesta || !plan) return
    const r = trabajo.respuesta
    api.sustento({
      cliente: { nombre: trabajo.cliente.nombre, negocio: trabajo.cliente.negocio, sector: r.ciclo.sector, zona: r.ciclo.zona },
      plan, fija: r.fija, ciclo: r.ciclo, factor: r.producto.factor, producto: r.producto.nombre,
    }).then(setS).catch(e => setError(e.message))
  }, [trabajo, plan])

  if (!trabajo?.respuesta || !plan) return <Navigate to="/planes" />
  const r = trabajo.respuesta

  const guardar = async (enviar: boolean) => {
    setOcupado(true); setError(null)
    try {
      const id = await guardarPropuesta(trabajo, plan, s, enviar)
      setTrabajo(null)
      nav(`/propuesta/${id}`)
    } catch (e) { setError(e instanceof Error ? e.message : String((e as { message?: string }).message ?? e)) } finally { setOcupado(false) }
  }

  return (
    <section>
      <div className="encabezado no-imprimir">
        <div><h1>Sustento para el comité</h1><p className="tenue">Pantalla 4 · informe de una página con las cifras del motor.</p></div>
        <div className="botones">
          <button className="sec" onClick={() => window.print()}>Imprimir o guardar PDF</button>
          <button className="sec" disabled={ocupado || !plan.viable} onClick={() => guardar(false)}>Guardar borrador</button>
          <button disabled={ocupado || !plan.viable} onClick={() => guardar(true)}>Enviar a Riesgos</button>
        </div>
      </div>
      {error && <p className="aviso">{error}</p>}
      <article className="tarjeta hoja">
        <header className="hoja-cab">
          <div className="marca"><span className="logo" />CrediSync</div>
          <div className="tenue">Propuesta de cronograma por ciclo · {fecha(new Date().toISOString())}</div>
        </header>
        <h2>{s?.titulo ?? 'Preparando el sustento…'}</h2>
        {s && <>
          <p>{s.resumen}</p>
          <div className="kpis">
            <Kpi titulo="Monto y plazo" valor={soles(plan.monto)} nota={`${plan.plazo_meses} meses · TEA ${pct(plan.tea, 2)}`} />
            <Kpi titulo="TCEA" valor={pct(plan.indicadores.tcea, 2)} />
            <Kpi titulo="Cuota/Utilidad máx." valor={num(plan.indicadores.ratio_max_p50)} nota={`límite ${num(r.producto.factor)}`} />
            <Kpi titulo="Impago simulado" valor={pct(plan.simulacion.base.prob_impago, 1)} nota={`cuota fija: ${pct(r.fija.simulacion.base.prob_impago, 1)}`} />
          </div>
          <h4>Puntos clave</h4><ul>{s.puntos.map(x => <li key={x}>{x}</li>)}</ul>
          <h4>Prueba de riesgo</h4><ul>{s.riesgo.map(x => <li key={x}>{x}</li>)}</ul>
          <h4>Cronograma</h4><TablaCuotas cuotas={plan.cuotas} factor={r.producto.factor} conExplicacion={false} />
          <h4>Reglas de la Caja</h4><ul className="reglas">{s.reglas.map(x => <li key={x}>{x}</li>)}</ul>
          <p className="destacado"><b>Recomendación:</b> {s.recomendacion}</p>
          <p className="tenue pequeno">Elaborado con CrediSync. Cifras calculadas por el motor; el asistente solo redacta. Prototipo con datos sintéticos.</p>
        </>}
      </article>
    </section>
  )
}
