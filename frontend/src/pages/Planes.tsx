import { Navigate, useNavigate } from 'react-router-dom'
import { useEstado } from '../estado'
import { Accion, Aviso, CapsulasCiclo, fraseCiclo, type Color } from '../components/Comunes'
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
  const plan = elegida ? r.alternativas[elegida as keyof typeof r.alternativas] : null
  const mesInicial = Number(trabajo.credito.fecha_desembolso.slice(5, 7)) % 12
  const elegir = (k: string) => setTrabajo({ ...trabajo, elegida: k, ajustada: null })
  const ir = (k: string) => { elegir(k); nav('/detalle') }
  const impago = (p: Plan) => `${pct(p.simulacion.base?.prob_impago, 0)} / ${pct(p.simulacion.ventas_menos_30?.prob_impago, 0)}`

  const tarjeta = (k: string, p: Plan) => {
    const esFija = k === 'fija'
    const usable = !esFija && p.viable
    const tag = esFija ? 'Comparación' : k === r.recomendada ? 'Recomendada' : 'Variante'
    return (
      <div key={k} className={`plan c-${COLOR[k]} ${elegida === k ? 'elegido' : ''} ${!p.viable && !esFija ? 'inviable' : ''}`}
        onClick={() => usable && elegir(k)} style={{ cursor: usable ? 'pointer' : 'default' }}>
        <div className="plan-cab">
          <h3>{esFija ? 'Cuota fija de hoy' : p.nombre}</h3>
          {(usable || esFija) && (
            <button className="flecha" aria-label={`Ver ${p.nombre}`} onClick={e => { e.stopPropagation(); if (usable) ir(k) }} disabled={esFija}
              title={esFija ? 'Solo para comparar' : 'Elegir y ver el detalle'}><IFlecha /></button>
          )}
        </div>
        <div><span className="etiqueta-pil">{tag}</span></div>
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
    <section>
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
          <div className="botones"><button className="chico" onClick={() => nav('/nueva')}>Volver a la evaluación</button></div>
        </Aviso>
      )}
      <div className="planes">
        {ORDEN.map(k => tarjeta(k, r.alternativas[k]))}
        {tarjeta('fija', r.fija)}
      </div>
      <div className="panel">
        <div className="ciclo-cab">
          <div>
            <h2>Así es su negocio</h2>
            <p>{fraseCiclo(r.ciclo)} Utilidad esperada en el año: <b>{soles(r.ciclo.utilidad_anual_p50)}</b>.</p>
          </div>
          <span className="contador c-lavanda-clara" title={`Peso del dato propio del cliente: ${pct(r.ciclo.peso_cliente)}`}>
            Confianza <b>{r.ciclo.confianza}</b></span>
        </div>
        <CapsulasCiclo ciclo={r.ciclo} plan={plan} mesInicial={mesInicial} />
        <p className="tenue pequeno">{r.ciclo.sector} · {r.ciclo.zona} · {r.producto.nombre} (factor {num(r.producto.factor)}). La barra muestra la utilidad esperada de cada mes y su parte clara el rango optimista; la marca lavanda es la cuota del plan elegido llevada a un mes.</p>
      </div>
    </section>
  )
}
