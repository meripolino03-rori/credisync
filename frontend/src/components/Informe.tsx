import { createPortal } from 'react-dom'
import type { Ciclo, Cuota, EvaluacionDatos, Escenario, Regla, Sustento } from '../types'
import { MESES, fecha, num, pct, periodo } from '../lib/formato'

/** Todo lo que necesita el informe formal para el comité de créditos. */
export interface DatosInforme {
  expediente?: string; version: number; estado: string; fechaEmision: string
  asesor: string; tienda?: string | null
  cliente: { nombre: string; documento: string; ruc?: string | null; telefono?: string | null; direccion?: string | null; negocio: string; rubro: string; zona: string; formal: boolean; tipo?: string | null; verificacion?: string | null; rubroNuevo?: boolean }
  credito: { producto: string; monto: number; tea: number; plazo: number; desembolso: string; factor: number; alternativa: string }
  evaluacion?: EvaluacionDatos | null
  ciclo?: Ciclo | null
  cuotas: Cuota[]
  plan: { tcea: number; total_interes: number; total_pagar: number; ratio_max_p50: number; ratio_max_p10: number; periodos_sobre_factor?: number }
  fija?: { tcea: number; total_interes: number; total_pagar: number; ratio_max_p50: number; ratio_max_p10: number; periodos_sobre_factor: number; cuota: number } | null
  simulacion?: { plan: Record<string, Escenario>; fija?: Record<string, Escenario> } | null
  reglas: Regla[]
  sustento?: Sustento | null
  historial?: { fecha: string; usuario: string; accion: string; comentario?: string | null }[]
  firmas?: { asesor?: string; riesgos?: string; comite?: string; fechaRiesgos?: string; fechaComite?: string }
}

const TIPO: Record<string, string> = { admision: 'Admisión (cliente nuevo)', ampliacion: 'Ampliación', recuperacion: 'Recuperación de cliente' }
const ALTERNATIVA: Record<string, string> = { equilibrada: 'Equilibrada', prudente: 'Prudente', campana: 'Por campaña', ajustada: 'Ajustada por el asesor', fija: 'Cuota fija' }
const ESTADO: Record<string, string> = { borrador: 'Borrador', propuesto: 'Propuesto a Riesgos', validado: 'Validado por Riesgos', observado: 'Observado', en_comite: 'En comité', aprobado: 'Aprobado', rechazado: 'Rechazado' }
const M = (v: number) => Number(v).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
const S = (v: number | null | undefined) => v === null || v === undefined || Number.isNaN(v) ? '—' : `S/ ${Number(v).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

/** Informe de propuesta de crédito: documento formal A4 para el comité. */
export function Informe({ d }: { d: DatosInforme }) {
  const cuotaMax = Math.max(...d.cuotas.map(c => c.cuota), 0)
  const cuotaMin = Math.min(...d.cuotas.map(c => c.cuota))
  const capitales = d.cuotas.map(c => c.capital).sort((a, b) => b - a)
  const top3 = capitales.slice(0, 3).reduce((a, x) => a + x, 0) / d.credito.monto
  const top1 = (capitales[0] ?? 0) / d.credito.monto
  const ev = d.evaluacion
  const bruta = ev ? ev.ventas_mensuales_promedio * (1 - ev.costo_ventas_pct) : 0
  const operativa = ev ? bruta - ev.gastos_operativos : 0
  const neta = ev ? operativa - ev.gastos_familiares - ev.otras_cuotas : 0
  const n = (k: number) => <span className="num">{k}.</span>

  return (
    <article className="informe">
      <header className="inf-cab">
        <div className="inf-marca">
          <span className="logo" />
          <div><b>CrediSync</b><small>Cronogramas de pago por ciclo del negocio</small></div>
        </div>
        <div className="inf-ref">
          <b>INFORME DE PROPUESTA DE CRÉDITO</b>
          <span>Expediente N.º {d.expediente ?? 'por asignar'} · Versión {d.version}</span>
          <span>Estado: {ESTADO[d.estado] ?? d.estado} · Emitido: {fecha(d.fechaEmision)}</span>
        </div>
      </header>

      <p className="inf-para">
        Dirigido al <b>Comité de Créditos</b>. Se presenta la propuesta de cronograma por ciclo para el crédito solicitado por
        {' '}<b>{d.cliente.nombre}</b>, elaborada por el asesor de negocios {d.asesor}{d.tienda ? ` (${d.tienda})` : ''}, con las cifras
        calculadas por el motor de CrediSync.
      </p>

      <h2>{n(1)} Datos de la solicitud</h2>
      <table className="inf-kv"><tbody>
        <tr><th>Cliente</th><td>{d.cliente.nombre}</td><th>DNI</th><td>{d.cliente.documento}</td></tr>
        <tr><th>Negocio</th><td>{d.cliente.negocio}</td><th>RUC</th><td>{d.cliente.ruc || 'No tiene'}</td></tr>
        <tr><th>Rubro</th><td>{d.cliente.rubro}{d.cliente.rubroNuevo ? ' (rubro nuevo; patrón de un rubro similar)' : ''}</td><th>Zona</th><td>{d.cliente.zona}</td></tr>
        <tr><th>Dirección</th><td>{d.cliente.direccion || '—'}</td><th>Teléfono</th><td>{d.cliente.telefono || '—'}</td></tr>
        <tr><th>Tipo de solicitud</th><td>{TIPO[d.cliente.tipo ?? ''] ?? '—'}</td><th>Formalidad</th><td>{d.cliente.formal ? 'Formal' : 'Informal'}</td></tr>
        <tr><th>Producto</th><td>{d.credito.producto}</td><th>Monto solicitado</th><td>{S(d.credito.monto)}</td></tr>
        <tr><th>TEA</th><td>{pct(d.credito.tea, 2)}</td><th>Plazo</th><td>{d.credito.plazo} meses</td></tr>
        <tr><th>Desembolso</th><td>{fecha(d.credito.desembolso)}</td><th>Factor Cuota/Utilidad</th><td>{num(d.credito.factor)}</td></tr>
        <tr><th>Modalidad</th><td colSpan={3}>Cronograma por ciclo del negocio · opción {ALTERNATIVA[d.credito.alternativa] ?? d.credito.alternativa}</td></tr>
      </tbody></table>

      {ev && <>
        <h2>{n(2)} Evaluación económica del mes promedio</h2>
        <table className="inf-tabla inf-eerr"><tbody>
          <tr><td>Ventas mensuales</td><td className="d">{S(ev.ventas_mensuales_promedio)}</td></tr>
          <tr><td>(−) Costo de ventas ({pct(ev.costo_ventas_pct, 0)})</td><td className="d">{S(ev.ventas_mensuales_promedio * ev.costo_ventas_pct)}</td></tr>
          <tr className="sub"><td>Utilidad bruta</td><td className="d">{S(bruta)}</td></tr>
          <tr><td>(−) Gastos del negocio</td><td className="d">{S(ev.gastos_operativos)}</td></tr>
          <tr className="sub"><td>Utilidad operativa</td><td className="d">{S(operativa)}</td></tr>
          <tr><td>(−) Gastos familiares</td><td className="d">{S(ev.gastos_familiares)}</td></tr>
          <tr><td>(−) Cuotas de otras deudas</td><td className="d">{S(ev.otras_cuotas)}</td></tr>
          <tr className="total"><td>Utilidad neta mensual</td><td className="d">{S(neta)}</td></tr>
        </tbody></table>
        <p className="inf-nota">Ventas verificadas con: {d.cliente.verificacion || 'no registrado'}. CrediSync no modifica la evaluación; solo distribuye la utilidad anual según el ciclo del negocio.</p>
      </>}

      {d.ciclo && <>
        <h2>{n(3)} Ciclo del negocio estimado</h2>
        <table className="inf-tabla inf-ciclo">
          <thead><tr><th>Mes</th>{MESES.map(m => <th key={m}>{m}</th>)}</tr></thead>
          <tbody>
            <tr><td>Fase</td>{d.ciclo.meses.map(m => <td key={m.mes} className="fase">{m.fase === 'Abastecimiento' ? 'Compra' : m.fase === 'Intermedio' ? 'Medio' : m.fase}</td>)}</tr>
            <tr><td>Utilidad P10</td>{d.ciclo.meses.map(m => <td key={m.mes}>{Math.round(m.utilidad_p10).toLocaleString('es-PE')}</td>)}</tr>
            <tr><td>Utilidad P50</td>{d.ciclo.meses.map(m => <td key={m.mes}><b>{Math.round(m.utilidad_p50).toLocaleString('es-PE')}</b></td>)}</tr>
            <tr><td>Utilidad P90</td>{d.ciclo.meses.map(m => <td key={m.mes}>{Math.round(m.utilidad_p90).toLocaleString('es-PE')}</td>)}</tr>
          </tbody>
        </table>
        <p className="inf-nota">Utilidad neta mensual en soles: P50 es el escenario esperado; P10, el pesimista; P90, el optimista. Confianza de la estimación: {d.ciclo.confianza}
          {' '}({pct(d.ciclo.peso_cliente, 0)} proviene de la información del cliente y {pct(1 - d.ciclo.peso_cliente, 0)} del patrón del rubro en la zona). Utilidad anual esperada: {S(d.ciclo.utilidad_anual_p50)}.</p>
      </>}

      <h2>{n(d.ciclo ? 4 : 3)} Cronograma propuesto</h2>
      <table className="inf-tabla">
        <thead><tr><th>N.º</th><th>Periodo</th><th>Vence</th><th>Días</th><th>Etapa</th><th className="d">Seguro S/</th><th className="d">Interés S/</th><th className="d">Capital S/</th><th className="d">Cuota S/</th><th className="d">Saldo S/</th><th className="d">Cuota/Util.</th></tr></thead>
        <tbody>{d.cuotas.map(c => (
          <tr key={c.numero}><td>{c.numero}</td><td>{periodo(c.meses)}</td><td>{fecha(c.fecha_vencimiento)}</td><td>{c.dias}</td><td>{c.etapa}</td>
            <td className="d">{M(c.seguro)}</td><td className="d">{M(c.interes)}</td><td className="d">{M(c.capital)}</td><td className="d"><b>{M(c.cuota)}</b></td>
            <td className="d">{M(c.saldo_final)}</td><td className="d">{c.ratio_p50 === null ? '—' : num(c.ratio_p50)}</td></tr>
        ))}</tbody>
        <tfoot><tr><td colSpan={5}>Totales</td>
          <td className="d">{M(d.cuotas.reduce((a, c) => a + c.seguro, 0))}</td><td className="d">{M(d.cuotas.reduce((a, c) => a + c.interes, 0))}</td>
          <td className="d">{M(d.cuotas.reduce((a, c) => a + c.capital, 0))}</td><td className="d">{M(d.cuotas.reduce((a, c) => a + c.cuota, 0))}</td><td colSpan={2} /></tr></tfoot>
      </table>
      <p className="inf-nota">Interés por días con base 360 sobre el saldo al inicio de cada periodo; el pago se aplica a seguro, luego interés y luego capital. Cuota mayor {S(cuotaMax)} y menor {S(cuotaMin)}.</p>

      <h2>{n(d.ciclo ? 5 : 4)} Indicadores y comparación con la cuota fija</h2>
      <table className="inf-tabla">
        <thead><tr><th>Indicador</th><th className="d">Cronograma por ciclo</th><th className="d">Cuota fija</th><th>Referencia</th></tr></thead>
        <tbody>
          <tr><td>TCEA</td><td className="d">{pct(d.plan.tcea, 2)}</td><td className="d">{d.fija ? pct(d.fija.tcea, 2) : '—'}</td><td>Misma TEA en ambos</td></tr>
          <tr><td>Interés total</td><td className="d">{S(d.plan.total_interes)}</td><td className="d">{d.fija ? S(d.fija.total_interes) : '—'}</td><td></td></tr>
          <tr><td>Total a pagar</td><td className="d">{S(d.plan.total_pagar)}</td><td className="d">{d.fija ? S(d.fija.total_pagar) : '—'}</td><td></td></tr>
          <tr><td>Cuota/Utilidad máxima (esperado)</td><td className="d">{num(d.plan.ratio_max_p50)}</td><td className="d">{d.fija ? num(d.fija.ratio_max_p50) : '—'}</td><td>≤ {num(d.credito.factor)}</td></tr>
          <tr><td>Cuota/Utilidad máxima (pesimista)</td><td className="d">{num(d.plan.ratio_max_p10)}</td><td className="d">{d.fija ? num(d.fija.ratio_max_p10) : '—'}</td><td>≤ 1.00</td></tr>
          <tr><td>Capital en la cuota mayor / en las tres mayores</td><td className="d">{pct(top1, 1)} / {pct(top3, 1)}</td><td className="d">—</td><td>≤ 20% / ≤ 55%</td></tr>
          {d.fija && <tr><td>Periodos con cuota sobre el factor</td><td className="d">{d.plan.periodos_sobre_factor ?? '—'}</td><td className="d">{d.fija.periodos_sobre_factor}</td><td>0</td></tr>}
        </tbody>
      </table>

      {d.simulacion && <>
        <h2>{n(d.ciclo ? 6 : 5)} Prueba de riesgo</h2>
        <table className="inf-tabla">
          <thead><tr><th>Escenario</th><th className="d">Impago (ciclo)</th><th className="d">Pérdida esperada (ciclo)</th><th className="d">Impago (fija)</th><th className="d">Pérdida esperada (fija)</th></tr></thead>
          <tbody>{Object.entries(d.simulacion.plan).map(([k, e]) => {
            const f = d.simulacion?.fija?.[k]
            return <tr key={k}><td>{e.nombre}</td><td className="d">{pct(e.prob_impago, 1)}</td><td className="d">{S(e.perdida_esperada)}</td>
              <td className="d">{f ? pct(f.prob_impago, 1) : '—'}</td><td className="d">{f ? S(f.perdida_esperada) : '—'}</td></tr>
          })}</tbody>
        </table>
        <p className="inf-nota">Simulación Monte Carlo de 2,000 trayectorias de ingreso por escenario, con datos sintéticos. Impago: probabilidad de que en algún periodo la caja del negocio no alcance para la cuota.</p>
      </>}

      <h2>{n(d.ciclo ? 7 : 6)} Cumplimiento de las reglas de la Caja</h2>
      <table className="inf-tabla">
        <thead><tr><th>Regla</th><th>Resultado</th><th>Detalle</th></tr></thead>
        <tbody>{d.reglas.map(r => <tr key={r.regla}><td>{r.regla}</td><td className={r.cumple ? 'ok' : 'falla'}>{r.cumple ? 'Cumple' : 'No cumple'}</td><td>{r.detalle}</td></tr>)}</tbody>
      </table>

      {d.sustento && <>
        <h2>{n(d.ciclo ? 8 : 7)} Sustento y recomendación</h2>
        <p className="inf-para">{d.sustento.resumen}</p>
        <ul className="inf-lista">{d.sustento.puntos.map(x => <li key={x}>{x}</li>)}{d.sustento.riesgo.map(x => <li key={x}>{x}</li>)}</ul>
        <p className="inf-recom"><b>Recomendación:</b> {d.sustento.recomendacion}</p>
      </>}

      {d.historial && d.historial.length > 0 && <>
        <h2>{n(d.ciclo ? 9 : 8)} Trazabilidad del expediente</h2>
        <table className="inf-tabla">
          <thead><tr><th>Fecha</th><th>Usuario</th><th>Acción</th><th>Comentario</th></tr></thead>
          <tbody>{d.historial.map((h, i) => <tr key={i}><td>{fecha(h.fecha)}</td><td>{h.usuario}</td><td>{h.accion}</td><td>{h.comentario ?? ''}</td></tr>)}</tbody>
        </table>
      </>}

      <div className="inf-firmas">
        {[['Asesor de negocios', d.firmas?.asesor ?? d.asesor, undefined], ['Analista de Riesgos', d.firmas?.riesgos, d.firmas?.fechaRiesgos], ['Comité de Créditos', d.firmas?.comite, d.firmas?.fechaComite]].map(([rol, nombre, f]) => (
          <div key={rol}><span className="linea" /><b>{nombre || '\u00a0'}</b><small>{rol}{f ? ` · ${fecha(f)}` : ''}</small></div>
        ))}
      </div>

      <footer className="inf-pie">Documento generado por CrediSync el {fecha(d.fechaEmision)}. Prototipo académico con datos sintéticos (Ingeniería Empresarial, UNHEVAL); no constituye aprobación de crédito.</footer>
    </article>
  )
}

/** Copia del informe que solo aparece al imprimir (Guardar como PDF). */
export function InformeImprimible({ d }: { d: DatosInforme | null }) {
  if (!d) return null
  return createPortal(<div className="solo-impresion"><Informe d={d} /></div>, document.body)
}

/** Abre el diálogo de impresión con un nombre de archivo sugerido. */
export function imprimirInforme(nombre: string) {
  const antes = document.title
  document.title = nombre
  window.print()
  setTimeout(() => { document.title = antes }, 500)
}
