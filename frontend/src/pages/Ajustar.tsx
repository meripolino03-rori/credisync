import { useEffect, useRef, useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useEstado } from '../estado'
import { api } from '../lib/api'
import { Accion, Aviso, ListaReglas, colorEtapa } from '../components/Comunes'
import { MESES, num, pct, soles } from '../lib/formato'
import type { Plan } from '../types'

const PISTA: Record<string, string> = { petroleo: 'var(--petroleo)', lavanda: 'var(--lavanda)', carbon: 'var(--carbon)', gris: '#A9A9A9' }
const fechaCorta = (iso: string) => `${Number(iso.slice(8, 10))} ${MESES[Number(iso.slice(5, 7)) - 1].toLowerCase()} ${iso.slice(0, 4)}`

export default function Ajustar() {
  const { trabajo, setTrabajo, planActual } = useEstado()
  const nav = useNavigate()
  const base = planActual()
  const r = trabajo?.respuesta
  const original = r && trabajo ? r.alternativas[(trabajo.elegida ?? r.recomendada) as 'equilibrada' | 'prudente' | 'campana'] : null
  const [cuotas, setCuotas] = useState<number[]>(() => base?.cuotas.map(c => c.cuota) ?? [])
  const [resultado, setResultado] = useState<(Plan & { sugerencias: string[] }) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const ultima = useRef(JSON.stringify(base?.cuotas.map(c => c.cuota) ?? []))

  const editables = (xs: number[]) => JSON.stringify(xs.slice(0, -1).map(x => Math.round(x * 100) / 100))

  // Recalcula al instante: espera a que el asesor deje de mover y valida con el motor
  useEffect(() => {
    if (!trabajo || !base || editables(cuotas) === editables(JSON.parse(ultima.current))) return
    const t = setTimeout(async () => {
      setOcupado(true); setError(null)
      try {
        const v = await api.validar({
          sector: trabajo.cliente.sector, zona: trabajo.cliente.zona, producto: trabajo.credito.producto, monto: trabajo.credito.monto,
          tea: trabajo.credito.tea, plazo_meses: trabajo.credito.plazo_meses, fecha_desembolso: trabajo.credito.fecha_desembolso,
          evaluacion: trabajo.evaluacion, calendario: trabajo.calendario, factor_asesor: trabajo.credito.factor_asesor,
          grupos: base.grupos, cuotas: [...cuotas.slice(0, -1), null],
        })
        const nuevas = v.cuotas.map(c => c.cuota)
        ultima.current = JSON.stringify(nuevas)
        setResultado(v); setCuotas(nuevas)
      } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
    }, 650)
    return () => clearTimeout(t)
  }, [cuotas]) // eslint-disable-line react-hooks/exhaustive-deps

  if (!trabajo || !r || !base || !original) return <Navigate to="/planes" />
  const vista = resultado ?? base
  const tope = Math.ceil(Math.max(...base.cuotas.map(c => Math.max(c.cuota, c.utilidad_esperada ?? 0))) * 1.15 / 100) * 100
  const n = base.cuotas.length
  const peor = vista.cuotas.reduce((a, c) => ((c.ratio_p50 ?? 0) > (a.ratio_p50 ?? 0) ? c : a), vista.cuotas[0])
  const fueraFactor = (peor.ratio_p50 ?? 0) > r.producto.factor
  const volver = () => {
    const xs = original.cuotas.map(c => c.cuota)
    ultima.current = JSON.stringify(xs); setCuotas(xs); setResultado(null)
    setTrabajo({ ...trabajo, ajustada: null })
  }

  return (
    <section>
      <div className="encabezado">
        <div><p className="sobre">Opción {original.nombre.toLowerCase()} · mueve el monto de cualquier cuota</p><h1>Ajustar cuotas</h1></div>
        <span className="contador c-gris">{ocupado ? 'Recalculando…' : 'Recalcula al instante'}</span>
      </div>

      {base.cuotas.slice(0, -1).map((c, i) => {
        const cambiada = Math.abs((cuotas[i] ?? 0) - (original.cuotas[i]?.cuota ?? 0)) > 0.5
        const color = cambiada ? 'var(--lavanda)' : PISTA[colorEtapa(c.etapa)]
        const v = cuotas[i] ?? 0
        return (
          <div className={`ajuste ${cambiada ? 'cambiada' : ''}`} key={c.numero} title={`Utilidad esperada del periodo: ${soles(c.utilidad_esperada)}`}>
            <span className="n">{c.numero}</span>
            <span className="f">{fechaCorta(c.fecha_vencimiento)}</span>
            <input type="range" min={0} max={tope} step={10} value={Math.min(v, tope)}
              style={{ ['--p' as string]: `${(Math.min(v, tope) / tope) * 100}%`, ['--pista' as string]: color }}
              onChange={e => { const x = [...cuotas]; x[i] = +e.target.value; setCuotas(x) }} />
            <input type="number" min={0} step={10} value={Math.round(v * 100) / 100}
              onChange={e => { const x = [...cuotas]; x[i] = +e.target.value; setCuotas(x) }} />
          </div>
        )
      })}
      <div className="ajuste final">
        <span className="n">{n}</span>
        <span>{fechaCorta(base.cuotas[n - 1].fecha_vencimiento)} · se recalcula sola para cerrar el saldo en cero</span>
        <b>{soles(vista.cuotas[n - 1]?.cuota)}</b>
      </div>

      {error && <Aviso titulo="El motor no pudo validar el ajuste">{error}</Aviso>}
      {resultado && resultado.sugerencias.length > 0 && (
        <Aviso titulo={resultado.sugerencias[0]}>
          {resultado.sugerencias.length > 1 && <ul>{resultado.sugerencias.slice(1).map(s => <li key={s}>{s}</li>)}</ul>}
        </Aviso>
      )}

      <div className="grilla2 separa" style={{ marginTop: 18 }}>
        <div className="panel"><h3>Reglas</h3><ListaReglas reglas={vista.reglas} /></div>
        <div className="panel">
          <h3>Efecto del ajuste</h3>
          <ul className="lista-reglas">
            <li><i>·</i><div>Concentración: la cuota mayor es el <b>{pct(vista.indicadores.concentracion_max, 1)}</b> del capital; las tres mayores, {pct(vista.indicadores.concentracion_top3, 1)}.</div></li>
            <li className={fueraFactor ? 'falla' : ''}><i>{fueraFactor ? '!' : '·'}</i><div>{MESES[peor.meses[0] - 1]}: Cuota/Utilidad <b>{num(peor.ratio_p50)}</b>{fueraFactor ? ' (supera el factor)' : ` (límite ${num(r.producto.factor)})`}</div></li>
            <li><i>·</i><div>Interés total: {soles(vista.indicadores.total_interes)} ({vista.indicadores.total_interes >= original.indicadores.total_interes ? '+' : '−'}{soles(Math.abs(vista.indicadores.total_interes - original.indicadores.total_interes))} frente a la opción del sistema).</div></li>
            <li><i>·</i><div>El ajuste queda registrado en el sustento.</div></li>
          </ul>
        </div>
      </div>

      <div className="acciones">
        <button onClick={volver}>Volver a la recomendada</button>
        <button onClick={() => nav('/detalle')}>Ver detalle</button>
        <Accion color="carbon" disabled={!resultado || !resultado.viable || ocupado}
          onClick={() => { if (resultado) { setTrabajo({ ...trabajo, ajustada: resultado }); nav('/detalle') } }}>
          {resultado && !resultado.viable ? 'Corrige las reglas para guardar' : 'Guardar ajuste'}
        </Accion>
      </div>
    </section>
  )
}
