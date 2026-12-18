import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { api } from '../lib/api'
import { useEstado } from '../estado'
import { Accion, Aviso } from '../components/Comunes'
import { IEjemplo, IMas, IVolver } from '../components/Iconos'
import { TablaCartera, useCartera } from '../components/Cartera'
import { MESES, fecha, pct, soles } from '../lib/formato'
import type { Calendario, ClienteEncontrado, ClienteForm, CreditoForm, EvaluacionDatos, Producto, Sector, SolicitudForm, TipoSolicitud, Zona } from '../types'

type Form = { cliente: ClienteForm; evaluacion: EvaluacionDatos; calendario: Calendario; credito: CreditoForm; solicitud: SolicitudForm }

const EJEMPLO: Form = {
  cliente: { documento: '45678912', ruc: '10456789121', telefono: '949 123 456', direccion: 'Jr. Pizarro 512, Trujillo', nombre: 'Rosa Paredes Vásquez', negocio: 'Librería Rosita (útiles escolares)', sector: 'UTILES', zona: 'TRU', formal: true },
  evaluacion: { ventas_mensuales_promedio: 3800, costo_ventas_pct: 0.35, gastos_operativos: 300, gastos_familiares: 170, otras_cuotas: 0 },
  calendario: { meses_altos: [1, 2, 3, 7], meses_bajos: [4, 5, 6, 8, 9], pct_mes_bueno: 0.8, meses_compra: [12], dias_cobranza: 0, fechas_especiales: 'Inicio de clases (marzo), uniformes (julio) y campaña navideña', ventas_registradas: null },
  credito: { producto: 'MYPE-MICRO', monto: 12000, tea: 0.32, plazo_meses: 12, fecha_desembolso: '2026-12-31', factor_asesor: null },
  solicitud: { tipo: 'admision', verificacion: 'Cuaderno de ventas' },
}
const VACIO: Form = {
  cliente: { documento: '', ruc: '', telefono: '', direccion: '', nombre: '', negocio: '', sector: '', zona: '', formal: false },
  evaluacion: { ventas_mensuales_promedio: 0, costo_ventas_pct: 0.5, gastos_operativos: 0, gastos_familiares: 0, otras_cuotas: 0 },
  calendario: { meses_altos: [], meses_bajos: [], pct_mes_bueno: 0.3, meses_compra: [], dias_cobranza: 0, fechas_especiales: '', ventas_registradas: null },
  credito: { producto: 'MYPE-MICRO', monto: 5000, tea: 0.36, plazo_meses: 12, fecha_desembolso: new Date().toISOString().slice(0, 10), factor_asesor: null },
  solicitud: { tipo: 'admision', verificacion: '' },
}
const TIPOS: [TipoSolicitud, string, string][] = [
  ['admision', 'Admisión', 'Primer crédito con la Caja'],
  ['ampliacion', 'Ampliación', 'Cliente con crédito vigente que pide más'],
  ['recuperacion', 'Recuperación', 'Excliente que vuelve'],
]
const VERIFICACION = ['Cuaderno de ventas', 'Boletas y facturas', 'Declaración SUNAT', 'Billetera digital o POS', 'Estimación del asesor en la visita']
type EstadoMes = 'normal' | 'mas' | 'flojo' | 'compra'
const ESTILO: Record<EstadoMes, [string, string, string]> = {
  mas: ['c-petroleo', 'Vende más', 'Meses de campaña: vende mucho más que en un mes normal'],
  flojo: ['flojo', 'Mes flojo', 'Vende menos de lo normal'],
  compra: ['c-lavanda', 'Compra mercadería', 'Gasta en stock o insumos para la siguiente campaña'],
  normal: ['normal', 'Normal', 'Borra la marca del mes'],
}
const PASOS = ['Cliente y evaluación', 'Calendario del negocio', 'Crédito solicitado']

/** Los 12 meses anteriores al mes actual, como "AAAA-MM". */
function ultimos12(): string[] {
  const hoy = new Date(); const xs: string[] = []
  for (let i = 12; i >= 1; i--) { const d = new Date(hoy.getFullYear(), hoy.getMonth() - i, 1); xs.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`) }
  return xs
}

export default function NuevaEvaluacion() {
  const { trabajo, setTrabajo } = useEstado()
  const nav = useNavigate()
  const corrigiendo = trabajo?.padre && !trabajo.respuesta ? trabajo.padre : null
  const [productos, setProductos] = useState<Producto[]>([])
  const [sectores, setSectores] = useState<Sector[]>([])
  const [zonas, setZonas] = useState<Zona[]>([])
  const [f, setF] = useState<Form>(() => corrigiendo && trabajo
    ? { cliente: trabajo.cliente, evaluacion: trabajo.evaluacion, calendario: trabajo.calendario, credito: trabajo.credito, solicitud: trabajo.solicitud ?? VACIO.solicitud }
    : VACIO)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)
  const [paso, setPaso] = useState(1)
  const [pincel, setPincel] = useState<EstadoMes>('mas')
  const [busqueda, setBusqueda] = useState<{ doc: string; r: ClienteEncontrado | null } | null>(null)
  const [buscando, setBuscando] = useState(false)
  const [nuevoRubro, setNuevoRubro] = useState<{ nombre: string; base: string } | null>(null)
  const [verVentas, setVerVentas] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const [params] = useSearchParams()
  const [consulta, setConsulta] = useState('')
  const [verCartera, setVerCartera] = useState(false)
  const [textoCartera, setTextoCartera] = useState('')
  const cartera = useCartera(textoCartera, verCartera)

  const cargarSectores = async () => {
    const s = await supabase.from('sectores').select('*').order('nombre')
    if (!s.error) setSectores((s.data ?? []) as Sector[])
    return (s.data ?? []) as Sector[]
  }
  useEffect(() => {
    Promise.all([
      supabase.from('productos').select('*').eq('activo', true).order('id'),
      supabase.from('sectores').select('*').order('nombre'),
      supabase.from('zonas').select('*').order('nombre'),
    ]).then(([p, s, z]) => {
      const e = p.error || s.error || z.error
      if (e) setError(`No se pudieron leer los catálogos: ${e.message}. ¿Ejecutaste el archivo seed.sql en Supabase?`)
      setProductos((p.data ?? []) as Producto[]); setSectores((s.data ?? []) as Sector[]); setZonas((z.data ?? []) as Zona[])
    })
  }, [])

  useEffect(() => {
    const d = params.get('doc')
    if (d && !corrigiendo) { setConsulta(d); buscar(d) }
  }, []) // eslint-disable-line react-hooks/exhaustive-deps

  const cli = (k: keyof ClienteForm, v: string | boolean) => setF({ ...f, cliente: { ...f.cliente, [k]: v } })
  const eva = (k: keyof EvaluacionDatos, v: number) => setF({ ...f, evaluacion: { ...f.evaluacion, [k]: v } })
  const cal = <K extends keyof Calendario>(k: K, v: Calendario[K]) => setF({ ...f, calendario: { ...f.calendario, [k]: v } })
  const cre = <K extends keyof CreditoForm>(k: K, v: CreditoForm[K]) => setF({ ...f, credito: { ...f.credito, [k]: v } })
  const sol = <K extends keyof SolicitudForm>(k: K, v: SolicitudForm[K]) => setF({ ...f, solicitud: { ...f.solicitud, [k]: v } })
  const prod = productos.find(p => p.codigo === f.credito.producto)
  const e = f.evaluacion
  const costo = e.ventas_mensuales_promedio * e.costo_ventas_pct
  const bruta = e.ventas_mensuales_promedio - costo
  const operativa = bruta - e.gastos_operativos
  const utilidad = operativa - e.gastos_familiares - e.otras_cuotas

  // ---- Búsqueda del cliente en la base de la Caja ----
  const buscar = async (texto = consulta) => {
    const doc = texto.replace(/\D/g, '')
    if (doc.length < 8) { setError('Escribe un DNI (8 dígitos) o un RUC (11 dígitos), o elige al cliente en la cartera.'); return }
    setBuscando(true)
    const { data, error: err } = await supabase.rpc('buscar_cliente', { p_documento: doc })
    setBuscando(false)
    if (err) { setError(err.message.includes('buscar_cliente') ? 'Falta ejecutar el archivo 004_flujo_asesor.sql en Supabase para buscar clientes.' : err.message); return }
    const r = data as ClienteEncontrado | null
    setError(null)
    setBusqueda({ doc, r })
    if (!r) setF(prev => ({ ...prev, cliente: { ...VACIO.cliente, documento: doc.length === 8 ? doc : '', ruc: doc.length === 11 ? doc : '', formal: doc.length === 11 } }))
    if (r) {
      setF(prev => ({
        ...prev,
        cliente: { ...prev.cliente, documento: r.documento ?? doc, ruc: r.ruc ?? '', telefono: r.telefono ?? '', direccion: r.direccion ?? '', nombre: r.nombre, negocio: r.negocio, sector: r.sector, zona: r.zona, formal: r.formal },
        evaluacion: r.evaluacion ? {
          ventas_mensuales_promedio: Number(r.evaluacion.ventas_mensuales_promedio), costo_ventas_pct: Number(r.evaluacion.costo_ventas_pct),
          gastos_operativos: Number(r.evaluacion.gastos_operativos), gastos_familiares: Number(r.evaluacion.gastos_familiares), otras_cuotas: Number(r.evaluacion.otras_cuotas),
        } : prev.evaluacion,
        calendario: r.calendario ? { ...prev.calendario, ...r.calendario, pct_mes_bueno: Number(r.calendario.pct_mes_bueno) } : prev.calendario,
        solicitud: { tipo: r.aprobadas > 0 ? 'ampliacion' : 'admision', verificacion: r.evaluacion?.verificacion_ventas ?? prev.solicitud.verificacion },
      }))
    }
  }

  const guardarRubro = async () => {
    if (!nuevoRubro) return
    setError(null)
    const { data, error: err } = await supabase.rpc('crear_rubro', { p_nombre: nuevoRubro.nombre, p_base: nuevoRubro.base })
    if (err) { setError(err.message.includes('crear_rubro') && err.message.includes('function') ? 'Falta ejecutar el archivo 004_flujo_asesor.sql en Supabase para agregar rubros.' : err.message); return }
    await cargarSectores()
    cli('sector', data as string)
    setNuevoRubro(null)
  }

  // ---- Calendario ----
  const estadoMes = (m: number): EstadoMes =>
    f.calendario.meses_altos.includes(m) ? 'mas' : f.calendario.meses_compra.includes(m) ? 'compra' : f.calendario.meses_bajos.includes(m) ? 'flojo' : 'normal'
  const pintarMes = (m: number) => {
    const nuevo = estadoMes(m) === pincel ? 'normal' : pincel
    const sin = (xs: number[]) => xs.filter(x => x !== m)
    const con = (xs: number[]) => [...sin(xs), m].sort((a, b) => a - b)
    setF({ ...f, calendario: {
      ...f.calendario,
      meses_altos: nuevo === 'mas' ? con(f.calendario.meses_altos) : sin(f.calendario.meses_altos),
      meses_bajos: nuevo === 'flojo' ? con(f.calendario.meses_bajos) : sin(f.calendario.meses_bajos),
      meses_compra: nuevo === 'compra' ? con(f.calendario.meses_compra) : sin(f.calendario.meses_compra),
    } })
  }
  const meses12 = ultimos12()
  const ventasReg = f.calendario.ventas_registradas ?? {}
  const nVentas = Object.values(ventasReg).filter(v => v > 0).length
  const ponerVenta = (k: string, v: number) => {
    const x = { ...ventasReg }; if (v > 0) x[k] = v; else delete x[k]
    cal('ventas_registradas', Object.keys(x).length ? x : null)
  }

  // ---- Navegación del asistente ----
  const irA = (n: number) => {
    if (n > paso && formRef.current && !formRef.current.reportValidity()) return
    if (n > paso && paso === 1 && utilidad <= 0) { setError('La utilidad neta del mes promedio debe ser mayor que cero para evaluar un crédito.'); return }
    if (n > paso + 1) return
    setError(null); setPaso(n)
  }

  const enviar = async (ev: React.FormEvent) => {
    ev.preventDefault(); setError(null); setOcupado(true)
    try {
      const sector = sectores.find(s => s.codigo === f.cliente.sector)
      const zona = zonas.find(z => z.codigo === f.cliente.zona)
      const producto = productos.find(p => p.codigo === f.credito.producto)
      if (!sector || !zona || !producto) throw new Error('Elige el rubro, la zona y el producto')
      const { data: user } = await supabase.auth.getUser()
      const c = await supabase.from('clientes').upsert({
        documento: f.cliente.documento.trim(), ruc: f.cliente.ruc || null, telefono: f.cliente.telefono || null, direccion: f.cliente.direccion || null,
        nombre: f.cliente.nombre, negocio: f.cliente.negocio,
        sector_id: sector.id, zona_id: zona.id, formal: f.cliente.formal, asesor_id: user.user?.id,
      }, { onConflict: 'asesor_id,documento' }).select('id').single()
      if (c.error) throw new Error(/ruc|telefono|direccion/.test(c.error.message) ? 'Falta ejecutar el archivo 005_cartera_clientes.sql en Supabase.' : c.error.message)
      const evn = await supabase.from('evaluaciones').insert({
        cliente_id: c.data.id, ...f.evaluacion, tipo_solicitud: f.solicitud.tipo, verificacion_ventas: f.solicitud.verificacion || null,
      }).select('id').single()
      if (evn.error) throw new Error(evn.error.message.includes('tipo_solicitud') ? 'Falta ejecutar el archivo 004_flujo_asesor.sql en Supabase.' : evn.error.message)
      const ca = await supabase.from('calendarios_negocio').insert({ evaluacion_id: evn.data.id, ...f.calendario })
      if (ca.error) throw ca.error
      const respuesta = await api.plan({
        sector: f.cliente.sector, zona: f.cliente.zona, producto: f.credito.producto, monto: f.credito.monto, tea: f.credito.tea,
        plazo_meses: f.credito.plazo_meses, fecha_desembolso: f.credito.fecha_desembolso, evaluacion: f.evaluacion,
        calendario: f.calendario, factor_asesor: f.credito.factor_asesor,
      })
      setTrabajo({ ...f, evaluacion_id: evn.data.id, respuesta, elegida: respuesta.recomendada ?? undefined, ajustada: null, padre: corrigiendo })
      nav('/planes')
    } catch (err) {
      setError(err instanceof Error ? err.message : String((err as { message?: string }).message ?? err))
    } finally { setOcupado(false) }
  }
  const alEnviar = (ev: React.FormEvent) => { if (paso < 3) { ev.preventDefault(); irA(paso + 1); return } enviar(ev) }

  const sector = sectores.find(x => x.codigo === f.cliente.sector)
  const zona = zonas.find(x => x.codigo === f.cliente.zona)
  const nombresMeses = (xs: number[]) => xs.length ? xs.map(m => MESES[m - 1]).join(', ') : '—'
  const r = busqueda ? busqueda.r : undefined

  return (
    <form ref={formRef} className="pantalla" onSubmit={alEnviar}>
      <div className="encabezado">
        <div>
          <p className="sobre">{corrigiendo ? `Corrección de la versión ${corrigiendo.version} observada · se guardará como versión ${corrigiendo.version + 1}` : 'Nueva evaluación · se completa en la visita al negocio'}</p>
          <h1>{PASOS[paso - 1]}</h1>
        </div>
        {!corrigiendo && <button type="button" onClick={() => { setF(EJEMPLO); setBusqueda(null); setError(null) }}><IEjemplo />Cargar cliente de ejemplo</button>}
      </div>
      <nav className="asistente">
        {PASOS.map((t, i) => (
          <button type="button" key={t} className={paso === i + 1 ? 'on' : paso > i + 1 ? 'hecho' : ''} onClick={() => irA(i + 1)}>
            <b>{paso > i + 1 ? '✓' : i + 1}</b>{t}
          </button>
        ))}
      </nav>
      {corrigiendo?.observacion && paso === 1 && <Aviso titulo="Observación de la revisión">{corrigiendo.observacion}</Aviso>}
      {error && <Aviso titulo="Revisa esto">{error}</Aviso>}

      {paso === 1 && (
        <div className="zona" style={{ gridTemplateColumns: '1fr 1fr' }}>
          <div className="panel flex scroll">
            <h3>¿Quién es el cliente?</h3>
            <div className="buscador">
              <input value={consulta} inputMode="numeric" placeholder="DNI o RUC del cliente" aria-label="Buscar cliente por DNI o RUC"
                onChange={ev => setConsulta(ev.target.value.replace(/\D/g, '').slice(0, 11))}
                onKeyDown={ev => { if (ev.key === 'Enter') { ev.preventDefault(); buscar() } }} />
              <button type="button" onClick={() => buscar()} disabled={buscando || consulta.length < 8}>{buscando ? 'Buscando…' : 'Buscar'}</button>
              <button type="button" className="primario" onClick={() => setVerCartera(true)}>Ver cartera</button>
            </div>
            {r !== undefined && (r
              ? <p className="hallazgo si">Cliente registrado · {r.propuestas} propuesta(s){r.aprobadas > 0 ? `, ${r.aprobadas} aprobada(s), la última el ${fecha(r.ultima_aprobada!)}` : ''}. Se cargaron sus datos{r.evaluacion ? ` y su evaluación del ${fecha(r.evaluacion.fecha)}` : ''}: <b>verifícalos en la visita</b>.</p>
              : <p className="hallazgo">No está en la cartera de la Caja: es un cliente nuevo, completa sus datos.</p>)}
            <div className="segmentos" role="radiogroup" aria-label="Tipo de solicitud">
              {TIPOS.map(([k, t, d]) => (
                <button type="button" key={k} className={f.solicitud.tipo === k ? 'on' : ''} onClick={() => sol('tipo', k)} title={d}>{t}<small>{d}</small></button>
              ))}
            </div>
            <div className="grilla2">
              <label>Nombre completo<input value={f.cliente.nombre} onChange={ev => cli('nombre', ev.target.value)} required /></label>
              <label>DNI del titular<input value={f.cliente.documento} onChange={ev => cli('documento', ev.target.value.replace(/\D/g, '').slice(0, 8))} required inputMode="numeric" pattern="[0-9]{8}" title="8 dígitos" /></label>
              <label>Nombre del negocio<input value={f.cliente.negocio} onChange={ev => cli('negocio', ev.target.value)} required placeholder="Ej.: Librería Rosita" /></label>
              <label>RUC {f.cliente.formal ? '' : <small>si tiene</small>}<input value={f.cliente.ruc ?? ''} onChange={ev => { const v = ev.target.value.replace(/\D/g, '').slice(0, 11); setF({ ...f, cliente: { ...f.cliente, ruc: v, formal: v.length === 11 ? true : f.cliente.formal } }) }} required={f.cliente.formal} inputMode="numeric" pattern="(10|15|17|20)[0-9]{9}" title="11 dígitos, empieza con 10, 15, 17 o 20" /></label>
              {nuevoRubro ? (
                <div className="nuevo-rubro">
                  <div className="grilla2">
                    <label>Rubro nuevo<input autoFocus value={nuevoRubro.nombre} onChange={ev => setNuevoRubro({ ...nuevoRubro, nombre: ev.target.value })} placeholder="Ej.: Venta de chocolates" /></label>
                    <label>Se parece a…
                      <select value={nuevoRubro.base} onChange={ev => setNuevoRubro({ ...nuevoRubro, base: ev.target.value })}>
                        <option value="">Elige…</option>{sectores.map(x => <option key={x.id} value={x.codigo}>{x.nombre}</option>)}</select></label>
                  </div>
                  <div className="panel-cab" style={{ marginBottom: 0 }}>
                    <p className="ayuda" style={{ margin: 0 }}>Usará el patrón de ese rubro, con más margen de error.</p>
                    <div className="botones"><button type="button" className="chico" onClick={() => setNuevoRubro(null)}>Cancelar</button>
                      <button type="button" className="chico primario" disabled={nuevoRubro.nombre.trim().length < 3 || !nuevoRubro.base} onClick={guardarRubro}>Guardar rubro</button></div>
                  </div>
                </div>
              ) : (
                <label>Rubro
                  <span className="con-boton">
                    <select value={f.cliente.sector} onChange={ev => cli('sector', ev.target.value)} required>
                      <option value="">Elige el rubro…</option>{sectores.map(x => <option key={x.id} value={x.codigo}>{x.nombre}{x.basado_en ? ' (nuevo)' : ''}</option>)}</select>
                    <button type="button" className="redondo" title="Agregar un rubro que no está en la lista" aria-label="Agregar rubro nuevo" onClick={() => setNuevoRubro({ nombre: '', base: f.cliente.sector })}><IMas /></button>
                  </span>
                </label>
              )}
              <label>Zona<select value={f.cliente.zona} onChange={ev => cli('zona', ev.target.value)} required>
                <option value="">Elige la zona…</option>{zonas.map(z => <option key={z.id} value={z.codigo}>{z.nombre} ({z.region})</option>)}</select></label>
              <label>Teléfono<input value={f.cliente.telefono ?? ''} onChange={ev => cli('telefono', ev.target.value)} inputMode="tel" /></label>
              <label>Dirección del negocio<input value={f.cliente.direccion ?? ''} onChange={ev => cli('direccion', ev.target.value)} /></label>
              <label className="check"><input type="checkbox" checked={f.cliente.formal} onChange={ev => cli('formal', ev.target.checked)} /> Negocio formal (tiene RUC)</label>
            </div>
          </div>

          <div className="panel flex scroll">
            <div className="panel-cab" style={{ marginBottom: 2 }}><h3>Evaluación económica de un mes promedio</h3></div>
            <p className="ayuda" style={{ marginTop: 0, marginBottom: 8 }}>Es la misma evaluación que el asesor ya hace en la visita, verificando ventas, costos y gastos. CrediSync no la cambia: solo la reparte en el año según el ciclo. En producción llega desde el core de la Caja.</p>
            <div className="eerr">
              <span>Ventas del mes</span><input type="number" min={1} value={e.ventas_mensuales_promedio || ''} onChange={ev => eva('ventas_mensuales_promedio', +ev.target.value)} required aria-label="Ventas del mes" />
              <span>(−) Costo de lo vendido <input className="pct" type="number" min={0} max={99} value={Math.round(e.costo_ventas_pct * 100)} onChange={ev => eva('costo_ventas_pct', Math.min(99, +ev.target.value) / 100)} aria-label="Costo de ventas en porcentaje" /> %</span><em>{soles(costo)}</em>
              <b>= Utilidad bruta</b><b>{soles(bruta)}</b>
              <span>(−) Gastos del negocio <small>alquiler, sueldos, luz, transporte</small></span><input type="number" min={0} value={e.gastos_operativos} onChange={ev => eva('gastos_operativos', +ev.target.value)} aria-label="Gastos del negocio" />
              <b>= Utilidad operativa</b><b>{soles(operativa)}</b>
              <span>(−) Gastos de la familia</span><input type="number" min={0} value={e.gastos_familiares} onChange={ev => eva('gastos_familiares', +ev.target.value)} aria-label="Gastos de la familia" />
              <span>(−) Cuotas de otras deudas</span><input type="number" min={0} value={e.otras_cuotas} onChange={ev => eva('otras_cuotas', +ev.target.value)} aria-label="Otras cuotas" />
            </div>
            <div className={`utilidad-viva ${utilidad > 0 ? 'c-petroleo' : 'c-lavanda'}`}><span>= Utilidad neta: lo que le queda para pagar</span><b>{soles(utilidad)}</b></div>
            <div className="estira" />
            <label style={{ marginTop: 10, marginBottom: 0 }}>¿Cómo se verificaron las ventas?
              <select value={f.solicitud.verificacion} onChange={ev => sol('verificacion', ev.target.value)} required>
                <option value="">Elige…</option>{VERIFICACION.map(v => <option key={v}>{v}</option>)}</select></label>
          </div>
        </div>
      )}

      {paso === 2 && (
        <div className="zona" style={{ gridTemplateColumns: '1.35fr 1fr' }}>
          <div className="panel flex">
            <h3>1 · ¿Cómo le va en cada mes del año?</h3>
            <p className="ayuda" style={{ marginTop: 0, marginBottom: 10 }}>Elige una marca y luego toca los meses. Tocar otra vez el mismo mes lo borra.</p>
            <div className="pinceles">
              {(['mas', 'flojo', 'compra', 'normal'] as EstadoMes[]).map(k => (
                <button type="button" key={k} className={`pincel ${pincel === k ? 'on' : ''}`} onClick={() => setPincel(k)} title={ESTILO[k][2]}>
                  <i className={`muestra ${ESTILO[k][0]}`} />{k === 'normal' ? 'Borrar' : ESTILO[k][1]}
                </button>
              ))}
            </div>
            <div className="calendario estira">
              {MESES.map((n, i) => {
                const [clase, texto] = ESTILO[estadoMes(i + 1)]
                return <button type="button" key={n} className={`mes ${clase}`} onClick={() => pintarMes(i + 1)}><span>{n}</span><small>{texto}</small></button>
              })}
            </div>
          </div>
          <div className="col">
            <div className="pregunta">
              <b>2 · En un mes bueno, ¿cuánto vende comparado con uno normal?</b>
              <div className="opciones">
                {[1.3, 1.5, 1.8, 2, 3].map(x => (
                  <button type="button" key={x} className={Math.abs(1 + f.calendario.pct_mes_bueno - x) < 0.01 ? 'on' : ''} onClick={() => cal('pct_mes_bueno', +(x - 1).toFixed(2))}>{x}×</button>
                ))}
                <input type="number" min={1} max={6} step={0.1} aria-label="Otro valor" value={Number((1 + f.calendario.pct_mes_bueno).toFixed(2))} onChange={ev => cal('pct_mes_bueno', Math.max(0, +ev.target.value - 1))} style={{ width: 78 }} />
              </div>
              <small>{pct(f.calendario.pct_mes_bueno)} más que un mes normal</small>
            </div>
            <div className="pregunta">
              <b>3 · ¿Cuándo le pagan sus clientes?</b>
              <div className="opciones">
                {[[0, 'Al contado'], [15, '15 días'], [30, '30 días'], [60, '60 días']].map(([d, t]) => (
                  <button type="button" key={d} className={f.calendario.dias_cobranza === d ? 'on' : ''} onClick={() => cal('dias_cobranza', d as number)}>{t}</button>
                ))}
              </div>
            </div>
            <div className="pregunta">
              <b>4 · ¿Qué fechas especiales mueven su negocio?</b>
              <input placeholder="Ej.: inicio de clases, Fiestas Patrias, Navidad" value={f.calendario.fechas_especiales ?? ''} onChange={ev => cal('fechas_especiales', ev.target.value)} />
            </div>
            <div className="pregunta estira">
              <div className="panel-cab" style={{ marginBottom: 0 }}>
                <b>5 · ¿Tiene ventas registradas? <span className="tenue" style={{ fontWeight: 500 }}>(opcional)</span></b>
                <button type="button" className="chico" onClick={() => setVerVentas(!verVentas)}>{verVentas ? 'Ver resumen' : nVentas ? `Editar (${nVentas} meses)` : 'Agregar'}</button>
              </div>
              {verVentas ? <>
                <small>Ventas por mes de SUNAT, billetera digital o POS, con autorización del cliente. Con 6 meses o más, su propio patrón pesa más.</small>
                <div className="ventas-reg">
                  {meses12.map(k => (
                    <label key={k}>{MESES[Number(k.slice(5)) - 1]} {k.slice(2, 4)}
                      <input type="number" min={0} value={ventasReg[k] ?? ''} onChange={ev => ponerVenta(k, +ev.target.value)} /></label>
                  ))}
                </div>
              </> : (
                <div className="resumen-cal">
                  <span><i className="muestra c-petroleo" />Vende más: <b>{nombresMeses(f.calendario.meses_altos)}</b></span>
                  <span><i className="muestra flojo" />Flojos: <b>{nombresMeses(f.calendario.meses_bajos)}</b></span>
                  <span><i className="muestra c-lavanda" />Compra: <b>{nombresMeses(f.calendario.meses_compra)}</b></span>
                  <small>{nVentas >= 6 ? `${nVentas} meses de ventas registradas: se usarán como evidencia.` : nVentas ? `${nVentas} meses registrados: se necesitan 6 para usarlos.` : 'Sin ventas registradas: se usa el calendario y el patrón del rubro.'}</small>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {paso === 3 && (
        <div className="zona" style={{ gridTemplateColumns: '1.2fr 1fr' }}>
          <div className="panel">
            <h3>¿Qué crédito pide?</h3>
            <div className="grilla2">
              <label>Producto<select value={f.credito.producto} onChange={ev => { const p = productos.find(x => x.codigo === ev.target.value); setF({ ...f, credito: { ...f.credito, producto: ev.target.value, tea: p ? Number(p.tea_referencial) : f.credito.tea } }) }}>
                {productos.map(p => <option key={p.id} value={p.codigo}>{p.nombre}</option>)}</select></label>
              <label>Monto (S/) {prod && <small>de {soles(Number(prod.monto_min)).replace('.00', '')} a {soles(Number(prod.monto_max)).replace('.00', '')}</small>}
                <input type="number" min={prod ? Number(prod.monto_min) : 1} max={prod ? Number(prod.monto_max) : undefined} value={f.credito.monto} onChange={ev => cre('monto', +ev.target.value)} required /></label>
              <label>Plazo en meses {prod && <small>de {prod.plazo_min_meses} a {prod.plazo_max_meses}</small>}<input type="number" min={prod?.plazo_min_meses ?? 3} max={prod?.plazo_max_meses ?? 60} value={f.credito.plazo_meses} onChange={ev => cre('plazo_meses', +ev.target.value)} required /></label>
              <label>Tasa efectiva anual, TEA (%)<input type="number" min={1} max={150} step={0.01} value={+(f.credito.tea * 100).toFixed(2)} onChange={ev => cre('tea', +ev.target.value / 100)} required /></label>
              <label>Fecha de desembolso<input type="date" value={f.credito.fecha_desembolso} onChange={ev => cre('fecha_desembolso', ev.target.value)} required /></label>
              <label>Factor del asesor <small>opcional; más bajo = más prudente</small><input type="number" min={0.1} max={prod ? Number(prod.factor_cuota_utilidad) : 0.99} step={0.01} placeholder={prod ? `máx. ${Number(prod.factor_cuota_utilidad).toFixed(2)}` : ''} value={f.credito.factor_asesor ?? ''} onChange={ev => cre('factor_asesor', ev.target.value ? +ev.target.value : null)} /></label>
            </div>
            {prod && <p className="ayuda">{prod.nombre}: en cada periodo la cuota no puede pasar del {pct(Number(prod.factor_cuota_utilidad))} de la utilidad esperada de ese periodo.</p>}
          </div>
          <div className="panel flex">
            <h3>Resumen antes de generar</h3>
            <dl className="resumen">
              <dt>Cliente</dt><dd>{f.cliente.nombre || '—'}<small>{f.cliente.negocio} · {TIPOS.find(t => t[0] === f.solicitud.tipo)?.[1]}</small></dd>
              <dt>Rubro y zona</dt><dd>{sector?.nombre ?? '—'}<small>{zona?.nombre}{sector?.basado_en ? ' · rubro nuevo, patrón prestado' : ''}</small></dd>
              <dt>Utilidad neta</dt><dd>{soles(utilidad)} al mes<small>ventas verificadas con: {f.solicitud.verificacion || '—'}</small></dd>
              <dt>Vende más</dt><dd>{nombresMeses(f.calendario.meses_altos)}</dd>
              <dt>Meses flojos</dt><dd>{nombresMeses(f.calendario.meses_bajos)}</dd>
              <dt>Compra mercadería</dt><dd>{nombresMeses(f.calendario.meses_compra)}</dd>
            </dl>
            <div className="estira" />
            <p className="ayuda" style={{ marginBottom: 4 }}>CrediSync estimará el ciclo del negocio y calculará tres planes de pago, además de la cuota fija para comparar.</p>
          </div>
        </div>
      )}

      {verCartera && (
        <div className="modal" role="dialog" aria-modal="true" aria-label="Cartera de clientes" onClick={() => setVerCartera(false)}>
          <div className="modal-caja" onClick={ev => ev.stopPropagation()}>
            <div className="panel-cab">
              <h2 style={{ margin: 0 }}>Elegir de la cartera de la Caja</h2>
              <button type="button" className="chico" onClick={() => setVerCartera(false)}>Cerrar</button>
            </div>
            <input autoFocus type="search" placeholder="Buscar por nombre, negocio, DNI o RUC" value={textoCartera} onChange={ev => setTextoCartera(ev.target.value)} style={{ marginBottom: 10 }} />
            {cartera.error && <Aviso>{cartera.error}</Aviso>}
            <div className="scroll estira">
              <TablaCartera filas={cartera.filas} onElegir={c => { setVerCartera(false); setConsulta(c.documento); buscar(c.documento) }} />
              {!cartera.cargando && !cartera.filas.length && !cartera.error && <p className="vacio">Sin resultados.</p>}
            </div>
          </div>
        </div>
      )}

      <div className="acciones pie-asistente">
        {paso > 1 ? <button type="button" onClick={() => setPaso(paso - 1)}><IVolver />Atrás</button> : <span />}
        {paso < 3
          ? <Accion key="siguiente" color="petroleo" onClick={() => irA(paso + 1)}>Siguiente: {PASOS[paso]}</Accion>
          : <Accion key="enviar" type="submit" color="carbon" disabled={ocupado}>{ocupado ? 'Calculando los planes… (la primera vez del día puede tardar hasta un minuto)' : 'Generar planes de pago'}</Accion>}
      </div>
    </form>
  )
}
