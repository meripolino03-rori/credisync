import { Navigate, useNavigate } from 'react-router-dom'
import { useEstado } from '../estado'
import { Kpi, ListaReglas, TablaCuotas, TablaRiesgo } from '../components/Comunes'
import { num, pct, soles } from '../lib/formato'

export default function Detalle() {
  const { trabajo, planActual } = useEstado()
  const nav = useNavigate()
  const plan = planActual()
  if (!trabajo?.respuesta || !plan) return <Navigate to="/planes" />
  const r = trabajo.respuesta
  const ind = plan.indicadores
  return (
    <section>
      <div className="encabezado">
        <div><h1>Detalle · {plan.nombre}</h1><p className="tenue">Pantalla 2 · cuota por cuota, con la explicación de cada una.</p></div>
        <div className="botones"><button className="sec" onClick={() => nav('/ajustar')}>Ajustar cuotas</button><button onClick={() => nav('/sustento')}>Preparar sustento</button></div>
      </div>
      {plan.resumen && <p className="destacado">{plan.resumen}</p>}
      <div className="kpis">
        <Kpi titulo="Total a pagar" valor={soles(ind.total_pagar)} nota={`interés ${soles(ind.total_interes)} · seguro ${soles(ind.total_seguro)}`} />
        <Kpi titulo="TCEA" valor={pct(ind.tcea, 2)} nota={`TEA ${pct(plan.tea, 2)}`} />
        <Kpi titulo="Cuota/Utilidad máxima" valor={num(ind.ratio_max_p50)} nota={`pesimista: ${num(ind.ratio_max_p10)} · límite ${num(r.producto.factor)}`} />
        <Kpi titulo="Concentración" valor={pct(ind.concentracion_max, 1)} nota={`tres mayores: ${pct(ind.concentracion_top3, 1)}`} />
        <Kpi titulo="Interés frente a cuota fija" valor={soles(r.fija.indicadores.total_interes - ind.total_interes)} nota="ahorro para el cliente" />
      </div>
      <div className="tarjeta"><h3>Cronograma</h3><TablaCuotas cuotas={plan.cuotas} factor={r.producto.factor} /></div>
      <div className="grilla2">
        <div className="tarjeta"><h3>Reglas de la Caja</h3><ListaReglas reglas={plan.reglas} /></div>
        <div className="tarjeta"><h3>Prueba de riesgo (Monte Carlo, 2,000 trayectorias)</h3><TablaRiesgo plan={plan} fija={r.fija} />
          <p className="tenue pequeno">Simulación con datos sintéticos. El cliente empieza con un pequeño colchón y guarda una parte de lo que le sobra en cada periodo.</p></div>
      </div>
    </section>
  )
}
