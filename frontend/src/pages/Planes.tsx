import { Navigate, useNavigate } from 'react-router-dom'
import { useEstado } from '../estado'
import { Accion, Aviso, Confianza, GraficoCiclo, fraseCiclo, type Color } from '../components/Comunes'
import { MESES } from '../lib/formato'
import { IFlecha } from '../components/Iconos'
import { num, pct, soles } from '../lib/formato'
import type { Plan } from '../types'

const ORDEN = ['equilibrada', 'prudente', 'campana'] as const
const COLOR: Record<string, Color> = { equilibrada: 'petroleo', prudente: 'lavanda', campana: 'gris', fija: 'carbon' }
const DESCRIPCION: Record<string, string> = {
  equilibrada: 'Paga más en campaña y menos en los meses flojos.',
  prudente: 'Más margen en todos los periodos.',
  campana: 'Pocos pagos grandes al cierre de cada campaña.',
}

export default function Planes() {
  const { trabajo, setTrabajo } = useEstado()
  const nav = useNavigate()
  if (!trabajo?.respuesta) return <Navigate to="/nueva" />
  const r = trabajo.respuesta
  const elegida = trabajo.elegida ?? r.recomendada
  const plan = elegida === 'fija' ? r.fija : elegida ? r.alternativas[elegida as keyof typeof r.alternativas] : null
  const mesInicial = Number(trabajo.credito.fecha_desembolso.slice(5, 7)) % 12
  const elegir = (k: string) => setTrabajo({ ...trabajo, elegida: k, ajustada: null })
  const ir = (k: string) => { elegir(k); nav('/detalle') }
  const mejor = r.ciclo.meses.reduce((a, m) => (m.utilidad_p50 > a.utilidad_p50 ? m : a))
  const peor = r.ciclo.meses.reduce((a, m) => (m.utilidad_p50 < a.utilidad_p50 ? m : a))
  const impago = (p: Plan) => `${pct(p.simulacion.base?.prob_impago, 0)} / ${pct(p.simulacion.ventas_menos_30?.prob_impago, 0)}`

  const tarjeta = (k: string, p: Plan) => {
    const esFija = k === 'fija'
    const usable = esFija || p.viable
    const tag = esFija ? 'Comparación' : k === r.recomendada ? 'Recomendada' : 'Variante'
    const peor = !esFija && p.peor_que_fija?.length ? p.peor_que_fija : null
    return (
      <div key={k} className={`plan c-${COLOR[k]} ${elegida === k ? 'elegido' : ''} ${!p.viable && !esFija ? 'inviable' : ''}`}
        onClick={() => usable && elegir(k)} style={{ cursor: usable ? 'pointer' : 'default' }}>
        <div className="plan-cab">
          <h3>{esFija ? 'Cuota fija de hoy' : p.nombre}</h3>
          {usable && (
            <button className="flecha" aria-label={`Ver ${p.nombre}`} onClick={e => { e.stopPropagation(); ir(k) }}
              title={esFija ? 'Ver el detalle de la cuota fija (solo para comparar)' : 'Elegir y ver el detalle'}><IFlecha /></button>
          )}
        </div>
        <div className="etiquetas-plan">
          <span className="etiqueta-pil">{tag}</span>
          {!esFija && p.viable && !peor && <span className="etiqueta-pil suave" title="Igual o menos riesgo que la cuota fija en todos los escenarios simulados">✓ Más seguro que la fija</span>}
          {peor && <span className="etiqueta-pil alerta" title={`Más riesgo que la cuota fija si: ${peor.join(', ')}`}>! Riesgo si {peor[0].toLowerCase().replace('campaña retrasada 1 mes + el niño', 'la campaña se retrasa')}</span>}
        </div>
        <p className="desc">{esFija ? `${p.cuotas.length} × ${soles(p.cuotas[0]?.cuota)}, igual todos los meses.` : DESCRIPCION[k]}</p>
        {p.cuotas?.length ? (
          <dl>
            {esFija
              ? <><dt>Meses sobre el factor</dt><dd>{p.indicadores.periodos_sobre_factor} de {p.cuotas.length}</dd>
                <dt>Capital a 3 meses</dt><dd>{pct(p.indicadores.capital_3_meses)}</dd></>
              : <><dt>Cuota/Utilidad máx.</dt><dd className={p.indicadores.ratio_max_p50 > r.producto.factor ? 'mal' : ''}>{num(p.indicadores.ratio_max_p50)}</dd>
                <dt>Capital en 3 mayores</dt><dd>{pct(p.indicadores.concentracion_top3, 1)}</dd></>}
            <dt>Interés total</dt><dd>{soles(p.indicadores.total_interes).replace(/\.\d\d$/, '')}</dd>
            <dt>Impago sim. base / −30%</dt><dd>{impago(p)}</dd>
          </dl>
        ) : <p className="motivo">{p.motivo}</p>}
      </div>
    )
  }

  return (
    <section className="pantalla">
      <div className="encabezado">
        <div>
          <p className="sobre">{trabajo.cliente.nombre} · {soles(trabajo.credito.monto).replace('.00', '')} · {trabajo.credito.plazo_meses} meses · TEA {pct(trabajo.credito.tea, 0)}</p>
          <h1>Elige el plan de pagos</h1>
        </div>
        {r.recomendada && <Accion color="carbon" chica onClick={() => ir(r.recomendada!)}>Usar recomendado</Accion>}
      </div>
      {!r.apto && (
        <Aviso titulo="No hay un plan seguro para este monto.">
          {r.mensaje}
          <div className="botones"><button className="chico blanco" onClick={() => nav('/nueva')}>Volver a la evaluación</button></div>
        </Aviso>
      )}
      <div className="planes">
        {ORDEN.map(k => tarjeta(k, r.alternativas[k]))}
        {tarjeta('fija', r.fija)}
      </div>
      <div className="panel flex estira">
        <div className="panel-cab" style={{ alignItems: 'flex-start' }}>
          <div>
            <h3 style={{ marginBottom: 2 }}>Así es su negocio: lo que le queda cada mes</h3>
            <p className="tenue" style={{ fontSize: 12.5 }}>{fraseCiclo(r.ciclo)}</p>
            <div className="datos-ciclo">
              <span>Mejor mes <b>{MESES[mejor.mes - 1]} · {soles(mejor.utilidad_p50).replace(/\.\d\d$/, '')}</b></span>
              <span>Mes más flojo <b>{MESES[peor.mes - 1]} · {soles(peor.utilidad_p50).replace(/\.\d\d$/, '')}</b></span>
              <span>En el año <b>{soles(r.ciclo.utilidad_anual_p50).replace(/\.\d\d$/, '')}</b></span>
              {plan && <span>{elegida === 'fija' ? 'Cuota fija' : 'Cuota más alta'} <b>{soles(Math.max(...plan.cuotas.map(c => c.cuota))).replace(/\.\d\d$/, '')}</b></span>}
            </div>
          </div>
          <Confianza ciclo={r.ciclo} />
        </div>
        <GraficoCiclo ciclo={r.ciclo} plan={plan} mesInicial={mesInicial} />
      </div>
    </section>
  )
}
