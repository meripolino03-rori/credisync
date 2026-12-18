import { Navigate, useNavigate } from 'react-router-dom'
import { useEstado } from '../estado'
import { Accion, ChipsReglas, Cronograma, CuotaVsUtilidad, Escenarios, Kpi, PorQue } from '../components/Comunes'
import { num, pct, soles } from '../lib/formato'

export default function Detalle() {
  const { trabajo, planActual } = useEstado()
  const nav = useNavigate()
  const plan = planActual()
  if (!trabajo?.respuesta || !plan) return <Navigate to="/planes" />
  const r = trabajo.respuesta
  const ind = plan.indicadores
  const fija = r.fija.indicadores
  const usoFactor = Math.min(ind.ratio_max_p50 / r.producto.factor, 1)
  const retraso = plan.simulacion.campana_retrasada_nino

  return (
    <section>
      <div className="encabezado">
        <div>
          <p className="sobre">Opción {plan.nombre.toLowerCase()}{trabajo.ajustada ? ' · ajustada por el asesor' : ''} · {trabajo.cliente.nombre}</p>
          <h1>Por qué cada cuota es así</h1>
        </div>
        <span className="tenue">periodo · cuota · Cuota/Utilidad</span>
      </div>
      {plan.resumen && <p className="destacado separa">{plan.resumen}</p>}
      <div className="separa"><PorQue cuotas={plan.cuotas} factor={r.producto.factor} /></div>

      <div className="panel">
        <div className="ciclo-cab">
          <h2>Holgura recomendada</h2>
          <span className="contador c-blanco" style={{ background: 'white' }}>factor {num(r.producto.factor)} <b>{num(ind.ratio_max_p50)}</b></span>
        </div>
        <div className="holgura-pista">
          <div className="lleno c-petroleo" style={{ width: `max(52px, ${usoFactor * 100}%)` }} />
          <div className="perilla" style={{ left: `max(52px, ${usoFactor * 100}%)` }} />
        </div>
        <p style={{ margin: 0, color: '#555' }}>La cuota más exigente usa el <b>{pct(usoFactor)}</b> del límite del producto; en el escenario pesimista llega a {num(ind.ratio_max_p10)}. <b>El asesor puede bajarla</b> en el paso Ajustar según lo que vio en campo.</p>
        <ChipsReglas reglas={plan.reglas} />
      </div>

      <div className="kpis">
        <Kpi color="petroleo" titulo="Cuota/Utilidad máx." valor={num(ind.ratio_max_p50)} nota={`pesimista ${num(ind.ratio_max_p10)}`} />
        <Kpi color="lavanda" titulo="Capital en 3 mayores" valor={pct(ind.concentracion_top3, 0)} nota={`mayor cuota ${pct(ind.concentracion_max, 1)}`} />
        <Kpi color="carbon" titulo="Interés total" valor={soles(ind.total_interes).replace(/\.\d\d$/, '')} nota={`fija: ${soles(fija.total_interes).replace(/\.\d\d$/, '')}`} />
        <Kpi color="gris" titulo="TCEA" valor={pct(ind.tcea, 2)} nota={`mismo TEA ${pct(plan.tea, 0)}`} />
      </div>

      <div className="grilla2 separa">
        <div className="panel"><h3>Cuota vs. utilidad por periodo</h3><CuotaVsUtilidad cuotas={plan.cuotas} fija={r.fija} factor={r.producto.factor} /></div>
        <div className="panel">
          <h3>Escenarios · impago y pérdida esperada</h3>
          <Escenarios plan={plan.simulacion} fija={r.fija.simulacion} />
          {retraso && <p className="destacado" style={{ marginTop: 14 }}>
            Si la campaña se retrasa un mes y llega El Niño, el impago simulado del plan es {pct(retraso.prob_impago, 0)} frente a {pct(r.fija.simulacion.campana_retrasada_nino?.prob_impago, 0)} de la cuota fija. Simulación Monte Carlo de 2,000 trayectorias con datos sintéticos.</p>}
        </div>
      </div>

      <Cronograma cuotas={plan.cuotas} factor={r.producto.factor} />
      <div className="acciones">
        <button onClick={() => nav('/planes')}>Cambiar de plan</button>
        <button onClick={() => nav('/ajustar')}>Ajustar cuotas</button>
        <Accion color="petroleo" onClick={() => nav('/sustento')}>Preparar sustento</Accion>
      </div>
    </section>
  )
}
