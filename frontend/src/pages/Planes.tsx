import { Navigate, useNavigate } from 'react-router-dom'
import { useEstado } from '../estado'
import { GraficoCiclo, Kpi } from '../components/Comunes'
import { num, pct, soles } from '../lib/formato'
import type { Plan } from '../types'

const ORDEN = ['equilibrada', 'prudente', 'campana'] as const
const DESCRIPCION: Record<string, string> = {
  equilibrada: 'Cuotas bajas en los meses flojos y altas en la temporada alta. Recomendada para la mayoría de negocios estacionales.',
  prudente: 'Sigue el ciclo con más margen y paga capital incluso en los meses flojos. Para rubros más riesgosos o con poca información.',
  campana: 'Pocos pagos grandes al cierre de cada campaña. Para negocios con un solo pico al año.',
}

export default function Planes() {
  const { trabajo, setTrabajo } = useEstado()
  const nav = useNavigate()
  if (!trabajo?.respuesta) return <Navigate to="/nueva" />
  const r = trabajo.respuesta
  const elegida = trabajo.elegida ?? r.recomendada
  const plan = elegida ? r.alternativas[elegida as keyof typeof r.alternativas] : null
  const mesInicial = Number(trabajo.credito.fecha_desembolso.slice(5, 7)) % 12
  const elegir = (k: string) => setTrabajo({ ...trabajo, elegida: k, ajustada: null })

  const tarjeta = (k: string, p: Plan, esFija = false) => (
    <div key={k} className={`plan ${elegida === k ? 'elegido' : ''} ${esFija ? 'fija' : ''} ${!p.viable && !esFija ? 'inviable' : ''}`}>
      <div className="plan-cab">
        <h3>{p.nombre}</h3>
        {k === r.recomendada && <span className="sello">Recomendada</span>}
        {esFija && <span className="sello gris">Referencia</span>}
      </div>
      {!esFija && <p className="tenue">{DESCRIPCION[k]}</p>}
      {p.cuotas ? (
        <>
          <dl>
            <dt>Cuotas</dt><dd>{p.cuotas.length}</dd>
            <dt>Cuota/Utilidad máx.</dt><dd className={p.indicadores.ratio_max_p50 > r.producto.factor ? 'mal' : ''}>{num(p.indicadores.ratio_max_p50)}</dd>
            <dt>Periodos sobre el factor</dt><dd>{p.indicadores.periodos_sobre_factor}</dd>
            <dt>Interés total</dt><dd>{soles(p.indicadores.total_interes)}</dd>
            <dt>TCEA</dt><dd>{pct(p.indicadores.tcea, 2)}</dd>
            <dt>Impago simulado (base)</dt><dd>{pct(p.simulacion.base.prob_impago, 1)}</dd>
            <dt>Capital a 3 meses</dt><dd>{pct(p.indicadores.capital_3_meses)}</dd>
          </dl>
          {!esFija && p.viable && <button onClick={() => { elegir(k); nav('/detalle') }}>{elegida === k ? 'Ver detalle' : 'Elegir este plan'}</button>}
          {!esFija && p.viable && elegida !== k && <button className="enlace" onClick={() => elegir(k)}>Ver en el gráfico</button>}
        </>
      ) : <p className="aviso">{p.motivo}</p>}
    </div>
  )

  return (
    <section>
      <div className="encabezado">
        <div><h1>Elige el plan de pagos</h1>
          <p className="tenue">{trabajo.cliente.nombre} · {trabajo.cliente.negocio} · {soles(trabajo.credito.monto)} a {trabajo.credito.plazo_meses} meses, TEA {pct(trabajo.credito.tea, 2)}</p></div>
      </div>
      {!r.apto && (
        <div className="aviso grande">
          <b>No hay un plan seguro para este monto.</b> {r.mensaje}
          <div className="acciones izq"><button onClick={() => nav('/nueva')}>Volver a la evaluación</button></div>
        </div>
      )}
      <div className="tarjeta">
        <div className="kpis">
          <Kpi titulo="Utilidad anual esperada" valor={soles(r.ciclo.utilidad_anual_p50)} />
          <Kpi titulo="Confianza del ciclo" valor={r.ciclo.confianza} nota={`peso del dato propio: ${pct(r.ciclo.peso_cliente)}`} />
          <Kpi titulo="Factor del producto" valor={num(r.producto.factor)} nota={r.producto.nombre} />
          <Kpi titulo="Rubro y zona" valor={r.ciclo.sector} nota={r.ciclo.zona} />
        </div>
        <GraficoCiclo ciclo={r.ciclo} plan={plan} fija={r.fija} mesInicial={mesInicial} />
      </div>
      <div className="planes">
        {ORDEN.map(k => tarjeta(k, r.alternativas[k]))}
        {tarjeta('fija', r.fija, true)}
      </div>
    </section>
  )
}
