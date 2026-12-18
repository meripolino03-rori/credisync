import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useEstado } from '../estado'
import { api } from '../lib/api'
import { ListaReglas, TablaCuotas } from '../components/Comunes'
import { periodo, soles } from '../lib/formato'
import type { Plan } from '../types'

export default function Ajustar() {
  const { trabajo, setTrabajo, planActual } = useEstado()
  const nav = useNavigate()
  const base = planActual()
  const [cuotas, setCuotas] = useState<number[]>(() => base?.cuotas.map(c => c.cuota) ?? [])
  const [resultado, setResultado] = useState<(Plan & { sugerencias: string[] }) | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  if (!trabajo?.respuesta || !base) return <Navigate to="/planes" />
  const r = trabajo.respuesta

  const recalcular = async () => {
    setOcupado(true); setError(null)
    try {
      const v = await api.validar({
        sector: trabajo.cliente.sector, zona: trabajo.cliente.zona, producto: trabajo.credito.producto, monto: trabajo.credito.monto,
        tea: trabajo.credito.tea, plazo_meses: trabajo.credito.plazo_meses, fecha_desembolso: trabajo.credito.fecha_desembolso,
        evaluacion: trabajo.evaluacion, calendario: trabajo.calendario, factor_asesor: trabajo.credito.factor_asesor,
        grupos: base.grupos, cuotas: [...cuotas.slice(0, -1), null],
      })
      setResultado(v)
      setCuotas(v.cuotas.map(c => c.cuota))
    } catch (e) { setError(e instanceof Error ? e.message : String(e)) } finally { setOcupado(false) }
  }

  return (
    <section>
      <div className="encabezado">
        <div><h1>Ajustar cuotas</h1><p className="tenue">Pantalla 3 · cambia los montos; la última cuota se recalcula para cerrar el saldo.</p></div>
      </div>
      {error && <p className="aviso">{error}</p>}
      <div className="tarjeta">
        <div className="ajustes">
          {base.cuotas.map((c, i) => (
            <label key={c.numero}>Cuota {c.numero} · {periodo(c.meses)}
              <input type="number" step={10} min={0} disabled={i === base.cuotas.length - 1} value={cuotas[i] ?? 0}
                onChange={e => { const n = [...cuotas]; n[i] = +e.target.value; setCuotas(n) }} />
              <small>utilidad esperada {soles(c.utilidad_esperada)}</small>
            </label>
          ))}
        </div>
        <div className="acciones izq">
          <button onClick={recalcular} disabled={ocupado}>{ocupado ? 'Recalculando…' : 'Recalcular y revisar reglas'}</button>
          <button className="sec" onClick={() => { setCuotas(base.cuotas.map(c => c.cuota)); setResultado(null) }}>Deshacer cambios</button>
        </div>
      </div>
      {resultado && (
        <>
          {resultado.sugerencias.length > 0 && (
            <div className="aviso"><b>Sugerencias:</b><ul>{resultado.sugerencias.map(s => <li key={s}>{s}</li>)}</ul></div>
          )}
          <div className="tarjeta"><h3>Cronograma ajustado</h3><TablaCuotas cuotas={resultado.cuotas} factor={r.producto.factor} conExplicacion={false} /></div>
          <div className="tarjeta"><h3>Reglas</h3><ListaReglas reglas={resultado.reglas} />
            <div className="acciones izq">
              <button disabled={!resultado.viable} onClick={() => { setTrabajo({ ...trabajo, ajustada: resultado }); nav('/detalle') }}>
                {resultado.viable ? 'Usar este cronograma' : 'Corrige las reglas para poder usarlo'}</button>
            </div></div>
        </>
      )}
    </section>
  )
}
