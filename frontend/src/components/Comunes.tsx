import type { ReactNode } from 'react'
import type { Ciclo, Cuota, Escenario, Plan, Regla } from '../types'
import { MESES, fecha, num, pct, periodo, soles } from '../lib/formato'
import { ICheck, IFlecha } from './Iconos'

export type Color = 'petroleo' | 'lavanda' | 'carbon' | 'gris' | 'lavanda-clara' | 'blanco'

/** Color de cada etapa del ciclo: petróleo = más venta, lavanda = compra, carbón = repunte/fecha especial. */
export const colorEtapa = (etapa: string): Color =>
  etapa === 'Campaña' ? 'petroleo' : etapa === 'Abastecimiento' ? 'lavanda' : etapa === 'Repunte' ? 'carbon' : 'gris'

/** Botón principal: píldora de color con la flecha en un círculo blanco. */
export function Accion({ children, color = 'carbon', onClick, disabled, type = 'button', chica }: {
  children: ReactNode; color?: Color; onClick?: () => void; disabled?: boolean; type?: 'button' | 'submit'; chica?: boolean
}) {
  return (
    <button type={type} className={`accion c-${color}`} onClick={onClick} disabled={disabled}>
      <span>{children}</span><span className={`flecha ${chica ? 'chica' : ''}`}><IFlecha /></span>
    </button>
  )
}

export function Kpi({ titulo, valor, nota, color = 'gris' }: { titulo: string; valor: string; nota?: string; color?: Color }) {
  return <div className={`kpi c-${color}`}><span>{titulo}</span><b>{valor}</b>{nota && <small>{nota}</small>}</div>
}

export function Aviso({ titulo, children, color = 'lavanda' }: { titulo?: string; children?: ReactNode; color?: Color }) {
  return (
    <div className={`aviso c-${color}`}>
      <span className="marca-aviso">!</span>
      <div>{titulo && <b>{titulo}</b>}{children}</div>
    </div>
  )
}

/** Frase corta que describe el ciclo, como en la pantalla "Así es su negocio". */
export function fraseCiclo(ciclo: Ciclo) {
  const por = (f: string) => ciclo.meses.filter(m => m.fase === f).map(m => m.mes)
  const tramo = (ms: number[]) => {
    if (!ms.length) return ''
    const largos = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']
    const consecutivos = ms.every((m, i) => i === 0 || m === ms[i - 1] + 1)
    if (consecutivos && ms.length > 2) return `${largos[ms[0] - 1]} a ${largos[ms[ms.length - 1] - 1]}`
    return ms.map(m => largos[m - 1]).join(ms.length === 2 ? ' y ' : ', ')
  }
  const alto = por('Campaña'), rep = por('Repunte'), bajo = por('Valle'), compra = por('Abastecimiento')
  return (
    <>
      {alto.length > 0 && <>Gana más de <b>{tramo(alto)}</b></>}
      {rep.length > 0 && <>, repunta en <b>{tramo(rep)}</b></>}
      {bajo.length > 0 && <> y sus meses más flojos son <b>{tramo(bajo)}</b></>}
      {compra.length > 0 && <>. Compra mercadería en <b>{tramo(compra)}</b></>}.
    </>
  )
}

const corto = (v: number) => v >= 1000 ? `${(v / 1000).toFixed(1).replace('.0', '')} mil` : `${Math.round(v)}`

/** Nivel de confianza de la estimación del ciclo, explicado en palabras. */
export function Confianza({ ciclo, compacta }: { ciclo: Ciclo; compacta?: boolean }) {
  const nivel = ciclo.confianza === 'alta' ? 3 : ciclo.confianza === 'media' ? 2 : 1
  const propio = Math.round(ciclo.peso_cliente * 100)
  const texto = `${propio}% sale de lo que contó el cliente y ${100 - propio}% del patrón de su rubro en la zona.`
  return (
    <div className={`confianza ${compacta ? 'compacta' : ''}`} title={`${texto} Sube si registras más meses de ventas reales del cliente.`}>
      <div className="confianza-cab">
        <span>Confianza de la estimación</span>
        <b>{ciclo.confianza[0].toUpperCase() + ciclo.confianza.slice(1)}</b>
        <span className="medidor" aria-hidden>{[1, 2, 3].map(i => <i key={i} className={i <= nivel ? 'on' : ''} />)}</span>
      </div>
      {!compacta && <small>{texto} {nivel < 3 ? 'Sube si registras ventas reales del cliente.' : ''}</small>}
    </div>
  )
}

/** "Así es su negocio": utilidad esperada de cada mes, su rango y la cuota del plan. */
export function GraficoCiclo({ ciclo, plan, mesInicial }: { ciclo: Ciclo; plan?: Plan | null; mesInicial: number }) {
  const n = Math.min(plan?.plazo_meses ?? 12, 12)
  const meses = Array.from({ length: 12 }, (_, o) => ((mesInicial + o) % 12) + 1)
  const cuotaMes = (o: number) => {
    if (!plan?.grupos || o >= n) return null
    const i = plan.grupos.findIndex(g => g.includes(o))
    return i >= 0 ? plan.cuotas[i].cuota / plan.grupos[i].length : null
  }
  const maxDato = Math.max(...ciclo.meses.map(m => m.utilidad_p90), 1)
  const paso = [250, 500, 1000, 2000, 2500, 5000, 10000].find(x => maxDato / x <= 4) ?? 20000
  const tope = Math.ceil(maxDato / paso) * paso
  const lineas = Array.from({ length: Math.round(tope / paso) + 1 }, (_, i) => i * paso)
  const y = (v: number) => `${Math.max(0, Math.min(v / tope, 1)) * 100}%`
  return (
    <div className="graf-ciclo">
      <div className="graf-area">
        <div className="graf-eje">{[...lineas].reverse().map(v => <span key={v}>{v === 0 ? '0' : corto(v)}</span>)}</div>
        <div className="graf-plot">
          {lineas.map(v => <i key={v} className="graf-linea" style={{ bottom: y(v) }} />)}
          <div className="graf-cols" style={{ gridTemplateColumns: `repeat(${meses.length}, 1fr)` }}>
            {meses.map((m, o) => {
              const c = ciclo.meses[m - 1]
              const q = cuotaMes(o)
              return (
                <div className="graf-col" key={o} title={`${MESES[m - 1]} (${c.fase === 'Abastecimiento' ? 'compra mercadería' : c.fase.toLowerCase()}): le quedan ${soles(c.utilidad_p50)}; en un mes malo ${soles(c.utilidad_p10)} y en uno bueno ${soles(c.utilidad_p90)}${q ? `. Cuota del plan: ${soles(q)} por mes` : ''}`}>
                  <i className="graf-rango" style={{ bottom: y(c.utilidad_p10), height: `calc(${y(c.utilidad_p90)} - ${y(c.utilidad_p10)})` }} />
                  <i className={`graf-barra fase-${c.fase}`} style={{ height: y(c.utilidad_p50) }}><em>{corto(c.utilidad_p50)}</em></i>
                  {q !== null && <i className="graf-cuota" style={{ bottom: y(q) }} />}
                </div>
              )
            })}
          </div>
        </div>
      </div>
      <div className="graf-meses" style={{ gridTemplateColumns: `repeat(${meses.length}, 1fr)` }}>{meses.map((m, o) => <span key={o}>{MESES[m - 1]}</span>)}</div>
      <div className="leyenda-graf">
        <span><i className="fase-Campaña" />vende más</span><span><i className="fase-Repunte" />repunte</span>
        <span><i className="fase-Abastecimiento" />compra mercadería</span><span><i className="fase-Valle" />mes flojo</span><span><i className="fase-Intermedio" />normal</span>
        <span><i className="graf-ley-rango" />de un mes malo a uno bueno</span>
        {plan && <span><i className="graf-ley-cuota" />cuota del plan, por mes</span>}
        <span className="tenue">· soles que le quedan al mes (utilidad neta)</span>
      </div>
    </div>
  )
}

/** Pantalla 2 · "Por qué cada cuota es así". */
export function PorQue({ cuotas, factor }: { cuotas: Cuota[]; factor: number }) {
  return (
    <div className="porque">
      {cuotas.map(c => (
        <FilaPorQue key={c.numero} c={c} factor={factor} />
      ))}
    </div>
  )
}
function FilaPorQue({ c, factor }: { c: Cuota; factor: number }) {
  const mal = c.ratio_p50 !== null && c.ratio_p50 > factor
  return (
    <>
      <span>{periodo(c.meses)}</span>
      <div className={`barra-cuota c-${colorEtapa(c.etapa)}`} title={`${c.explicacion}\nVence ${fecha(c.fecha_vencimiento)} · capital ${soles(c.capital)} · interés ${soles(c.interes)} · seguro ${soles(c.seguro)}`}>
        <span className="texto">{c.explicacion.split(/\.\s/)[0].replace(/\.$/, '')}</span>
        <span className="monto">{soles(c.cuota).replace('.00', '')}</span>
        <span className={`ratio ${mal ? 'mal' : ''}`}>{c.ratio_p50 === null ? '—' : num(c.ratio_p50)}</span>
      </div>
    </>
  )
}

/** Pantalla 7 · "Cuota vs. utilidad por periodo". */
export function CuotaVsUtilidad({ cuotas, fija, factor }: { cuotas: Cuota[]; fija?: Plan | null; factor: number }) {
  const tope = Math.max(...cuotas.map(c => Math.max(c.utilidad_esperada ?? 0, c.cuota)), 1)
  const fijaPeriodo = (c: Cuota, i: number) => {
    if (!fija?.cuotas?.length) return null
    // meses del plazo que cubre esta cuota
    const inicio = cuotas.slice(0, i).reduce((a, x) => a + x.meses.length, 0)
    return fija.cuotas.slice(inicio, inicio + c.meses.length).reduce((a, x) => a + x.cuota, 0)
  }
  return (
    <>
      <div className="columnas" style={{ gridTemplateColumns: `repeat(${cuotas.length}, 1fr)` }}>
        {cuotas.map((c, i) => {
          const f = fijaPeriodo(c, i)
          const mal = c.ratio_p50 !== null && c.ratio_p50 > factor
          return (
            <div className="columna" key={c.numero}>
              <div className="pista">
                <div className="util" style={{ height: `${((c.utilidad_esperada ?? 0) / tope) * 100}%` }} />
                <div className={`cuota c-${colorEtapa(c.etapa) === 'gris' ? 'petroleo' : colorEtapa(c.etapa)}`} style={{ height: `${Math.max(c.cuota / tope, 0.03) * 100}%` }} />
                {f !== null && <div className="fija" style={{ bottom: `calc(${Math.min(f / tope, 1) * 100}% - 2px)` }} />}
              </div>
              <span>{periodo(c.meses)}</span>
              <em className={mal ? 'mal' : ''}>{c.ratio_p50 === null ? '—' : num(c.ratio_p50)}</em>
            </div>
          )
        })}
      </div>
      <div className="leyenda-graf">
        <span><i className="c-petroleo" />cuota CrediSync</span><span><i style={{ background: '#E4E4E4' }} />utilidad del periodo</span>
        {fija && <span><i style={{ background: 'var(--lavanda)', height: 4 }} />cuota fija</span>}
        <span>· el número es Cuota/Utilidad (límite {num(factor)})</span>
      </div>
    </>
  )
}

/** Escenarios de la simulación (plan frente a cuota fija). */
export function Escenarios({ plan, fija }: { plan: Record<string, Escenario>; fija?: Record<string, Escenario> | null }) {
  return (
    <div className="escenarios">
      <div className="tit">Escenario</div><div className="tit">Plan</div><div className="tit">{fija ? 'Cuota fija' : ''}</div>
      {Object.entries(plan).map(([k, e]) => (
        <Fila key={k} nombre={e.nombre} p={e} f={fija?.[k]} />
      ))}
    </div>
  )
}
function Fila({ nombre, p, f }: { nombre: string; p: Escenario; f?: Escenario }) {
  return (
    <>
      <div className="nombre">{nombre}</div>
      <div className="c-petroleo">{pct(p.prob_impago, 0)}<small>{soles(p.perdida_esperada).replace('.00', '')}</small></div>
      {f ? <div className="c-carbon">{pct(f.prob_impago, 0)}<small>{soles(f.perdida_esperada).replace('.00', '')}</small></div> : <div />}
    </>
  )
}

export function ListaReglas({ reglas }: { reglas: Regla[] }) {
  return (
    <ul className="lista-reglas">
      {reglas.map(r => <li key={r.regla} className={r.cumple ? 'ok' : 'falla'}><i>{r.cumple ? '✓' : '!'}</i><div><b>{r.regla}</b><small>{r.detalle}</small></div></li>)}
    </ul>
  )
}

export function ChipsReglas({ reglas }: { reglas: Regla[] }) {
  const tonos = ['var(--petroleo)', 'var(--carbon)', 'var(--lavanda)']
  return (
    <div className="chips">
      {reglas.map((r, i) => (
        <span className="chip" key={r.regla} title={r.detalle}>
          <i style={{ background: r.cumple ? tonos[i % 3] : '#B03A2E' }}>{r.cumple ? <ICheck /> : '!'}</i>{r.regla}
        </span>
      ))}
    </div>
  )
}

export function TablaCuotas({ cuotas, factor, conExplicacion = false }: { cuotas: Cuota[]; factor: number; conExplicacion?: boolean }) {
  return (
    <div className="tabla-scroll">
      <table>
        <thead><tr>
          <th>N.º</th><th>Periodo</th><th>Vence</th><th>Días</th><th>Etapa</th><th className="d">Seguro</th><th className="d">Interés</th>
          <th className="d">Capital</th><th className="d">Cuota</th><th className="d">Saldo</th><th className="d">Cuota/Util.</th>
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

export function Cronograma({ cuotas, factor, abierto = false, titulo = 'Cronograma completo' }: { cuotas: Cuota[]; factor: number; abierto?: boolean; titulo?: string }) {
  return (
    <details className="cronograma" open={abierto}>
      <summary>{titulo} · {cuotas.length} cuotas</summary>
      <TablaCuotas cuotas={cuotas} factor={factor} />
    </details>
  )
}

export function Pestanas<T extends string>({ opciones, valor, onChange }: { opciones: [T, string][]; valor: T; onChange: (v: T) => void }) {
  return (
    <div className="pestanas">
      {opciones.map(([k, t]) => <button type="button" key={k} className={valor === k ? 'on' : ''} onClick={() => onChange(k)}>{t}</button>)}
    </div>
  )
}
