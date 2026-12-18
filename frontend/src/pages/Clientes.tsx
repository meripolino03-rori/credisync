import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useEstado } from '../estado'
import { Accion, Aviso } from '../components/Comunes'
import { MiniCalendario, TablaCartera, useCartera } from '../components/Cartera'
import { ESTADOS, fecha, soles } from '../lib/formato'
import type { ClienteCartera, PropuestaCliente } from '../types'

export default function Clientes() {
  const { perfil, sesion } = useEstado()
  const nav = useNavigate()
  const [texto, setTexto] = useState('')
  const { filas, error, cargando } = useCartera(texto)
  const [sel, setSel] = useState<ClienteCartera | null>(null)
  const [historial, setHistorial] = useState<PropuestaCliente[]>([])
  const revisor = !!perfil && ['riesgos', 'comite', 'admin'].includes(perfil.rol)

  useEffect(() => { if (!sel && filas.length) setSel(filas[0]) }, [filas, sel])
  useEffect(() => {
    if (!sel) return
    supabase.rpc('propuestas_cliente', { p_documento: sel.documento }).then(({ data }) => setHistorial((data ?? []) as PropuestaCliente[]))
  }, [sel])

  return (
    <section className="pantalla">
      <div className="encabezado">
        <div><p className="sobre">Base de clientes de la Caja · {filas.length} cliente(s)</p><h1>Cartera de clientes</h1></div>
        <input className="buscar-cartera" type="search" placeholder="Buscar por nombre, negocio, DNI o RUC" value={texto} onChange={e => setTexto(e.target.value)} />
      </div>
      {error && <Aviso titulo="No se pudo leer la cartera">{error}</Aviso>}
      <div className="zona" style={{ gridTemplateColumns: '1.55fr 1fr' }}>
        <div className="panel flex">
          <div className="cab-cartera"><span>Cliente</span><span>Documentos</span><span>Rubro y zona</span><span className="d">Utilidad</span><span>Último crédito</span></div>
          <div className="estira scroll">
            {cargando && !filas.length ? <p className="vacio">Cargando…</p>
              : filas.length ? <TablaCartera filas={filas} elegido={sel?.documento} onElegir={setSel} />
              : <p className="vacio">No hay clientes que coincidan con “{texto}”.</p>}
          </div>
        </div>

        {sel ? (
          <div className="panel flex blanco">
            <div className="perfil-cab">
              <span className="iniciales grande">{sel.nombre.split(' ').slice(0, 2).map(x => x[0]).join('')}</span>
              <div><h2 style={{ margin: 0 }}>{sel.nombre}</h2><p className="tenue">{sel.negocio}</p></div>
            </div>
            <div className="estira scroll">
              <dl className="resumen">
                <dt>DNI</dt><dd>{sel.documento}</dd>
                <dt>RUC</dt><dd>{sel.ruc ?? 'No tiene'}<small>{sel.formal ? 'Negocio formal' : 'Negocio informal'}</small></dd>
                <dt>Rubro</dt><dd>{sel.sector_nombre}</dd>
                <dt>Zona</dt><dd>{sel.zona_nombre}</dd>
                <dt>Teléfono</dt><dd>{sel.telefono ?? '—'}</dd>
                <dt>Dirección</dt><dd>{sel.direccion ?? '—'}</dd>
                <dt>Última evaluación</dt><dd>{sel.utilidad_neta !== null ? `${soles(Number(sel.utilidad_neta))} de utilidad al mes` : '—'}<small>{sel.ventas ? `ventas de ${soles(Number(sel.ventas))} al mes` : ''}</small></dd>
                <dt>Calendario</dt><dd><MiniCalendario c={sel.calendario} /></dd>
                <dt>Registrado por</dt><dd>{sel.asesor ?? '—'}<small>{fecha(sel.registrado)}</small></dd>
              </dl>
              <h3 style={{ marginTop: 14 }}>Historial en CrediSync</h3>
              {historial.length === 0 ? <p className="tenue" style={{ fontSize: 12.5 }}>Aún no tiene propuestas de cronograma por ciclo.</p>
                : historial.map(h => {
                  const puedeAbrir = revisor || h.asesor_id === sesion?.user.id
                  const contenido = <><span><b>{soles(Number(h.monto)).replace('.00', '')}</b> · {h.plazo_meses} meses · v{h.version}<small>{fecha(h.fecha)} · {h.asesor ?? ''}</small></span><span className={`estado ${h.estado}`}>{ESTADOS[h.estado]}</span></>
                  return puedeAbrir
                    ? <Link key={h.id} to={`/propuesta/${h.id}`} className="fila-hist">{contenido}</Link>
                    : <div key={h.id} className="fila-hist" title="Propuesta de otro asesor">{contenido}</div>
                })}
            </div>
            <Accion color="petroleo" onClick={() => nav(`/nueva?doc=${sel.documento}`)}>Nueva evaluación con este cliente</Accion>
          </div>
        ) : <div className="panel"><p className="vacio">Elige un cliente para ver su perfil.</p></div>}
      </div>
    </section>
  )
}
