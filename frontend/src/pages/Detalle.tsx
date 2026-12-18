import { useState } from 'react'
import { Navigate, useNavigate } from 'react-router-dom'
import { useEstado } from '../estado'
import { Accion, Aviso, ListaReglas, CuotaVsUtilidad, Escenarios, Kpi, Pestanas, PorQue, TablaCuotas } from '../components/Comunes'
import { num, pct, soles } from '../lib/formato'

type Vista = 'porque' | 'grafico' | 'reglas' | 'tabla'

export default function Detalle() {
  const { trabajo, planActual, setTrabajo } = useEstado()
  const nav = useNavigate()
  const [vista, setVista] = useState<Vista>('porque')
  const plan = planActual()
  if (!trabajo?.respuesta || !plan) return <Navigate to="/planes" />
  const r = trabajo.respuesta
  const ind = plan.indicadores
  const fija = r.fija.indicadores
  const usoFactor = Math.min(ind.ratio_max_p50 / r.producto.factor, 1)
  const cumplidas = plan.reglas.filter(x => x.cumple).length
  const esFija = plan.alternativa === 'fija'
  const peor = plan.peor_que_fija ?? []
  const retraso = plan.simulacion.campana_retrasada_nino
  const retrasoFija = r.fija.simulacion.campana_retrasada_nino

  return (
    <section className="pantalla">
      <div className="encabezado">
        <div>
          <p className="sobre">{esFija ? 'Cuota fija de hoy · solo para comparar' : `Opción ${plan.nombre.toLowerCase()}${trabajo.ajustada ? ' · ajustada por el asesor' : ''}`} · {trabajo.cliente.nombre} · {plan.cuotas.length} cuotas</p>
          <h1>{esFija ? 'Así le iría con la cuota fija' : 'Por qué cada cuota es así'}</h1>
        </div>
      </div>

      {esFija && <Aviso titulo="Este es el cronograma que se usa hoy.">La misma cuota todos los meses: en {plan.indicadores.periodos_sobre_factor} de {plan.cuotas.length} meses pasa el límite de {num(r.producto.factor)} de la utilidad. Se muestra solo para comparar; para enviar una propuesta elige un plan por ciclo.</Aviso>}
      {!esFija && peor.length > 0 && <Aviso titulo={`Ojo: este plan tiene más riesgo que la cuota fija si ${peor.join(', ').toLowerCase()}.`}>Prefiere la alternativa recomendada o ajusta la primera cuota de campaña.</Aviso>}
      <div className="zona" style={{ gridTemplateColumns: '1.3fr 1fr' }}>
        <div className="panel flex">
          <div className="panel-cab">
            <Pestanas<Vista> valor={vista} onChange={setVista}
              opciones={[['porque', 'Por qué cada cuota'], ['grafico', 'Cuota vs. utilidad'], ['reglas', `Reglas ${cumplidas}/${plan.reglas.length}`], ['tabla', 'Cronograma']]} />
            <span className="tenue" style={{ fontSize: 11.5 }}>{vista === 'porque' ? 'periodo · cuota · Cuota/Utilidad' : ''}</span>
          </div>
          <div className="estira scroll" style={{ display: 'flex', flexDirection: 'column' }}>
            {vista === 'porque' && <PorQue cuotas={plan.cuotas} factor={r.producto.factor} />}
            {vista === 'grafico' && <CuotaVsUtilidad cuotas={plan.cuotas} fija={esFija ? null : r.fija} factor={r.producto.factor} />}
            {vista === 'reglas' && <ListaReglas reglas={plan.reglas} />}
            {vista === 'tabla' && <TablaCuotas cuotas={plan.cuotas} factor={r.producto.factor} />}
          </div>
        </div>

        <div className="col">
          <div className="kpis dos compacta">
            <Kpi color="petroleo" titulo="Cuota/Util. máx." valor={num(ind.ratio_max_p50)} nota={`pesimista ${num(ind.ratio_max_p10)}`} />
            <Kpi color="lavanda" titulo="3 mayores" valor={pct(ind.concentracion_top3, 0)} nota={`mayor ${pct(ind.concentracion_max, 0)}`} />
            <Kpi color="carbon" titulo="Interés" valor={soles(ind.total_interes).replace(/\.\d\d$/, '')} nota={esFija ? 'cronograma actual' : `fija ${soles(fija.total_interes).replace(/\.\d\d$/, '')}`} />
            <Kpi color="gris" titulo="TCEA" valor={pct(ind.tcea, 2)} nota={`TEA ${pct(plan.tea, 0)}`} />
          </div>
          <div className="panel" style={{ flex: 'none' }}>
            <div className="panel-cab" style={{ marginBottom: 4 }}>
              <h3>Holgura recomendada</h3>
              <span className="contador c-blanco">factor {num(r.producto.factor)} <b style={{ background: 'var(--gris-2)' }}>{num(ind.ratio_max_p50)}</b></span>
            </div>
            <div className="holgura-pista">
              <div className="lleno c-petroleo" style={{ width: `max(30px, ${usoFactor * 100}%)` }} />
              <div className="perilla" style={{ left: `max(30px, ${usoFactor * 100}%)` }} />
            </div>
            <p style={{ fontSize: 12.5, color: '#555' }}>La cuota más exigente usa el <b>{pct(usoFactor)}</b> del límite.{esFija ? '' : <> <b>El asesor puede bajarla</b> en Ajustar.</>} Reglas de la Caja: <b>{cumplidas} de {plan.reglas.length}</b> cumplidas.</p>
            {!esFija && retraso && retrasoFija && (
              <p className={`proteccion ${retraso.prob_impago <= retrasoFija.prob_impago + 0.005 ? 'ok' : 'mal'}`}>
                {retraso.prob_impago <= retrasoFija.prob_impago + 0.005 ? '✓' : '!'} Si la campaña llega un mes tarde con El Niño: impago {pct(retraso.prob_impago, 0)} frente a {pct(retrasoFija.prob_impago, 0)} con la cuota fija.
                {plan.proteccion_estres ? ' La primera cuota de campaña se bajó para proteger ese escenario.' : ''}
              </p>
            )}
          </div>
          <div className="panel flex estira">
            <h3>Escenarios · impago y pérdida esperada</h3>
            <div className="scroll"><Escenarios plan={plan.simulacion} fija={esFija ? null : r.fija.simulacion} /></div>
          </div>
          <div className="acciones">
            {esFija ? <>
              <button onClick={() => nav('/planes')}>Volver a los planes</button>
              <Accion color="petroleo" onClick={() => { setTrabajo({ ...trabajo, elegida: r.recomendada ?? undefined, ajustada: null }); nav('/detalle') }}>Ver el plan recomendado</Accion>
            </> : <>
              <button onClick={() => nav('/ajustar')}>Ajustar cuotas</button>
              <Accion color="petroleo" onClick={() => nav('/sustento')}>Preparar sustento</Accion>
            </>}
          </div>
        </div>
      </div>
    </section>
  )
}
