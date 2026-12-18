import { useEffect, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useEstado } from '../estado'
import { api } from '../lib/api'
import { supabase } from '../lib/supabase'
import { Accion, Aviso } from '../components/Comunes'
import { Informe, InformeImprimible, imprimirInforme, type DatosInforme } from '../components/Informe'
import { IArchivo } from '../components/Iconos'
import { pct, soles } from '../lib/formato'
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
    perdida_esperada: plan.simulacion.base.perdida_esperada, ciclo: r.ciclo,
    simulacion: {
      plan: plan.simulacion, fija: r.fija.simulacion, fija_indicadores: r.fija.indicadores, fija_cuota: r.fija.cuotas[0]?.cuota ?? null,
      reglas: plan.reglas, plan_periodos_sobre_factor: plan.indicadores.periodos_sobre_factor,
    },
    sustento, version: trabajo.padre ? trabajo.padre.version + 1 : 1, propuesta_padre_id: trabajo.padre?.id ?? null,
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

function descargarCsv(plan: Plan, nombre: string) {
  const cab = ['numero', 'vence', 'dias', 'etapa', 'seguro', 'interes', 'capital', 'cuota', 'saldo', 'cuota_utilidad', 'explicacion']
  const filas = plan.cuotas.map(c => [c.numero, c.fecha_vencimiento, c.dias, c.etapa, c.seguro, c.interes, c.capital, c.cuota, c.saldo_final, c.ratio_p50 ?? '', `"${c.explicacion.replace(/"/g, "'")}"`].join(','))
  const blob = new Blob(['\ufeff' + [cab.join(','), ...filas].join('\n')], { type: 'text/csv;charset=utf-8' })
  const a = document.createElement('a')
  a.href = URL.createObjectURL(blob); a.download = `Cronograma por ciclo - ${nombre}.csv`; a.click()
  URL.revokeObjectURL(a.href)
}

export default function Sustento() {
  const { trabajo, planActual, setTrabajo, perfil } = useEstado()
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
  if (trabajo?.elegida === 'fija') return <Navigate to="/detalle" />
  const r = trabajo.respuesta

  const datos: DatosInforme = {
    version: trabajo.padre ? trabajo.padre.version + 1 : 1, estado: 'borrador', fechaEmision: new Date().toISOString(),
    asesor: perfil?.nombre || 'Asesor de negocios', tienda: perfil?.tienda,
    cliente: { nombre: trabajo.cliente.nombre, documento: trabajo.cliente.documento, ruc: trabajo.cliente.ruc, telefono: trabajo.cliente.telefono, direccion: trabajo.cliente.direccion, negocio: trabajo.cliente.negocio, rubro: r.ciclo.sector, zona: r.ciclo.zona,
      formal: trabajo.cliente.formal, tipo: trabajo.solicitud?.tipo, verificacion: trabajo.solicitud?.verificacion },
    credito: { producto: r.producto.nombre, monto: plan.monto, tea: plan.tea, plazo: plan.plazo_meses, desembolso: plan.fecha_desembolso, factor: r.producto.factor, alternativa: trabajo.ajustada ? 'ajustada' : plan.alternativa },
    evaluacion: trabajo.evaluacion, ciclo: r.ciclo, cuotas: plan.cuotas,
    plan: { ...plan.indicadores },
    fija: { ...r.fija.indicadores, cuota: r.fija.cuotas[0]?.cuota ?? 0 },
    simulacion: { plan: plan.simulacion, fija: r.fija.simulacion }, reglas: plan.reglas, sustento: s,
  }
  const nombrePdf = `Informe para comite - ${trabajo.cliente.nombre}`

  const guardar = async (enviar: boolean) => {
    setOcupado(true); setError(null)
    try {
      const id = await guardarPropuesta(trabajo, plan, s, enviar)
      setTrabajo(null)
      nav(`/propuesta/${id}`)
    } catch (e) { setError(e instanceof Error ? e.message : String((e as { message?: string }).message ?? e)) } finally { setOcupado(false) }
  }

  return (
    <section className="pantalla">
      <div className="encabezado no-imprimir">
        <div><p className="sobre">Sistema core (simulado) · {trabajo.cliente.nombre}</p><h1>Propuesta de crédito</h1></div>
      </div>
      <div className="zona" style={{ gridTemplateColumns: '1fr 1.4fr' }}>
        <div className="col no-imprimir">
          {error && <Aviso titulo="No se pudo completar">{error}</Aviso>}
          <div>
            <div className="fila-core c-gris"><span>Producto</span><b>{r.producto.nombre}</b></div>
            <div className="fila-core c-gris"><span>Monto · TEA</span><b>{soles(plan.monto).replace('.00', '')} · {pct(plan.tea, 0)}</b></div>
            <div className="fila-core c-petroleo"><span>Cronograma</span><b>Por ciclo · {plan.cuotas.length} cuotas</b></div>
            <div className="fila-core c-gris"><span>Opción</span><b>{plan.nombre}{trabajo.ajustada ? ' (ajustada)' : ''}</b></div>
          </div>
          <div>
            <h3>Adjuntos</h3>
            <button className="adjunto" onClick={() => imprimirInforme(nombrePdf)} disabled={!s}><i className="c-lavanda"><IArchivo /></i>Informe para comité.pdf</button>
            <button className="adjunto" onClick={() => descargarCsv(plan, trabajo.cliente.nombre)}><i className="c-carbon"><IArchivo /></i>Cronograma por ciclo.csv</button>
          </div>
          <div className="estira" />
          <button disabled={ocupado || !plan.viable} onClick={() => guardar(false)}>Guardar borrador</button>
          <Accion color="carbon" disabled={ocupado || !plan.viable} onClick={() => guardar(true)}>{ocupado ? 'Guardando…' : 'Enviar a Riesgos'}</Accion>
        </div>

        <div className="hoja-papel scroll">
          {s ? <Informe d={datos} /> : <p className="vacio">Preparando el informe…</p>}
        </div>
        {s && <InformeImprimible d={datos} />}
      </div>
    </section>
  )
}
