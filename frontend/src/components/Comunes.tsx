import { Bar, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, ReferenceLine } from 'recharts'
import type { Ciclo, Cuota, Plan, Regla } from '../types'
import { MESES, fecha, num, pct, periodo, soles } from '../lib/formato'

export function SelectorMeses({ valor, onChange, etiqueta }: { valor: number[]; onChange: (v: number[]) => void; etiqueta: string }) {
  const alternar = (m: number) => onChange(valor.includes(m) ? valor.filter(x => x !== m) : [...valor, m].sort((a, b) => a - b))
  return (
    <div className="campo">
      <span className="etiqueta">{etiqueta}</span>
      <div className="meses">
        {MESES.map((n, i) => (
          <button type="button" key={n} className={valor.includes(i + 1) ? 'mes on' : 'mes'} onClick={() => alternar(i + 1)}>{n}</button>
        ))}
      </div>
    </div>
  )
}

/** Utilidad mensual del cliente (P10 y P50), patrón del sector y cuota del plan (equivalente mensual). */
export function GraficoCiclo({ ciclo, plan, fija, mesInicial }: { ciclo: Ciclo; plan?: Plan | null; fija?: Plan | null; mesInicial: number }) {
  const meses = Array.from({ length: plan?.plazo_meses ?? 12 }, (_, o) => ((mesInicial + o) % 12) + 1)
  const media = ciclo.utilidad_anual_p50 / 12
  const datos = meses.map((m, o) => {
    const c = ciclo.meses[m - 1]
    const fila: Record<string, number | string | null> = {
      mes: MESES[m - 1] + (meses.length > 12 ? ` ${Math.floor(o / 12) + 1}` : ''),
      'Utilidad esperada (P50)': Math.round(c.utilidad_p50),
      'Utilidad pesimista (P10)': Math.round(c.utilidad_p10),
      'Patrón del sector': Math.round(c.indice_sector * media),
    }
    if (plan?.grupos) {
      const i = plan.grupos.findIndex(g => g.includes(o))
      if (i >= 0) fila['Cuota del plan (equiv. mensual)'] = Math.round(plan.cuotas[i].cuota / plan.grupos[i].length)
    }
    if (fija?.cuotas?.[o]) fila['Cuota fija'] = Math.round(fija.cuotas[o].cuota)
    return fila
  })
  return (
    <ResponsiveContainer width="100%" height={300}>
      <ComposedChart data={datos} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
        <XAxis dataKey="mes" fontSize={12} />
        <YAxis fontSize={12} tickFormatter={v => `${(v / 1000).toFixed(1)}k`} />
        <Tooltip formatter={(v: number) => soles(v)} />
        <Legend wrapperStyle={{ fontSize: 12 }} />
        <Bar dataKey="Utilidad esperada (P50)" fill="#A3E0CC" isAnimationActive={false} />
        <Bar dataKey="Utilidad pesimista (P10)" fill="#C9EADF" isAnimationActive={false} />
        <Line dataKey="Patrón del sector" stroke="#9A8FD9" strokeDasharray="5 4" dot={false} strokeWidth={2} isAnimationActive={false} />
        {plan && <Line dataKey="Cuota del plan (equiv. mensual)" stroke="#0B5566" strokeWidth={3} type="stepAfter" dot={false} isAnimationActive={false} />}
        {fija && <Line dataKey="Cuota fija" stroke="#262626" strokeDasharray="2 3" dot={false} isAnimationActive={false} />}
        <ReferenceLine y={0} stroke="#999" />
      </ComposedChart>
    </ResponsiveContainer>
  )
}

export function TablaCuotas({ cuotas, factor, conExplicacion = true }: { cuotas: Cuota[]; factor: number; conExplicacion?: boolean }) {
  return (
    <div className="tabla-scroll">
      <table>
        <thead><tr>
          <th>N.º</th><th>Periodo</th><th>Vence</th><th>Días</th><th>Etapa</th><th className="d">Seguro</th><th className="d">Interés</th>
          <th className="d">Capital</th><th className="d">Cuota</th><th className="d">Saldo</th><th className="d">Cuota/Utilidad</th>
          {conExplicacion && <th>Por qué</th>}
        </tr></thead>
        <tbody>
          {cuotas.map(c => (
            <tr key={c.numero}>
              <td>{c.numero}</td><td>{periodo(c.meses)}</td><td>{fecha(c.fecha_vencimiento)}</td><td>{c.dias}</td>
              <td><span className={`etapa ${c.etapa}`}>{c.etapa}</span></td>
              <td className="d">{num(c.seguro)}</td><td className="d">{num(c.interes)}</td><td className="d">{num(c.capital)}</td>
              <td className="d"><b>{num(c.cuota)}</b></td><td className="d">{num(c.saldo_final)}</td>
              <td className={`d ${c.ratio_p50 !== null && c.ratio_p50 > factor ? 'mal' : ''}`}>{c.ratio_p50 === null ? '—' : num(c.ratio_p50)}</td>
              {conExplicacion && <td className="expl">{c.explicacion}</td>}
            </tr>
          ))}
        </tbody>
        <tfoot><tr>
          <td colSpan={5}>Total</td>
          <td className="d">{num(cuotas.reduce((a, c) => a + c.seguro, 0))}</td>
          <td className="d">{num(cuotas.reduce((a, c) => a + c.interes, 0))}</td>
          <td className="d">{num(cuotas.reduce((a, c) => a + c.capital, 0))}</td>
          <td className="d">{num(cuotas.reduce((a, c) => a + c.cuota, 0))}</td>
          <td colSpan={conExplicacion ? 3 : 2}></td>
        </tr></tfoot>
      </table>
    </div>
  )
}

export function ListaReglas({ reglas }: { reglas: Regla[] }) {
  return (
    <ul className="reglas">
      {reglas.map(r => <li key={r.regla} className={r.cumple ? 'ok' : 'falla'}><b>{r.cumple ? '✔' : '✘'} {r.regla}.</b> {r.detalle}</li>)}
    </ul>
  )
}

export function TablaRiesgo({ plan, fija }: { plan: Plan; fija: Plan }) {
  return (
    <table>
      <thead><tr><th>Escenario</th><th className="d">Impago: plan</th><th className="d">Impago: cuota fija</th><th className="d">Pérdida esperada: plan</th><th className="d">Pérdida esperada: fija</th></tr></thead>
      <tbody>
        {Object.entries(plan.simulacion).map(([k, e]) => (
          <tr key={k}><td>{e.nombre}</td><td className="d">{pct(e.prob_impago, 1)}</td><td className="d">{pct(fija.simulacion[k].prob_impago, 1)}</td>
            <td className="d">{soles(e.perdida_esperada)}</td><td className="d">{soles(fija.simulacion[k].perdida_esperada)}</td></tr>
        ))}
      </tbody>
    </table>
  )
}

export function Kpi({ titulo, valor, nota }: { titulo: string; valor: string; nota?: string }) {
  return <div className="kpi"><span>{titulo}</span><b>{valor}</b>{nota && <small>{nota}</small>}</div>
}
