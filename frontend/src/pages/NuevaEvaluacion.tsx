import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { api } from '../lib/api'
import { useEstado } from '../estado'
import { Accion, Aviso } from '../components/Comunes'
import { MESES } from '../lib/formato'
import { soles } from '../lib/formato'
import type { Calendario, ClienteForm, CreditoForm, EvaluacionDatos, Producto, Sector, Zona } from '../types'

const EJEMPLO = {
  cliente: { documento: '45678912', nombre: 'Rosa Paredes', negocio: 'Librería Rosita (útiles escolares)', sector: 'UTILES', zona: 'TRU', formal: true } as ClienteForm,
  evaluacion: { ventas_mensuales_promedio: 3800, costo_ventas_pct: 0.35, gastos_operativos: 300, gastos_familiares: 170, otras_cuotas: 0 } as EvaluacionDatos,
  calendario: { meses_altos: [1, 2, 3], meses_bajos: [4, 5, 6, 8, 9], pct_mes_bueno: 0.8, meses_compra: [12], dias_cobranza: 0, fechas_especiales: 'Inicio de clases (marzo) y campaña navideña' } as Calendario,
  credito: { producto: 'MYPE-MICRO', monto: 12000, tea: 0.32, plazo_meses: 12, fecha_desembolso: '2026-12-31', factor_asesor: null } as CreditoForm,
}
const VACIO = {
  cliente: { documento: '', nombre: '', negocio: '', sector: '', zona: '', formal: false } as ClienteForm,
  evaluacion: { ventas_mensuales_promedio: 0, costo_ventas_pct: 0.5, gastos_operativos: 0, gastos_familiares: 0, otras_cuotas: 0 } as EvaluacionDatos,
  calendario: { meses_altos: [], meses_bajos: [], pct_mes_bueno: 0.3, meses_compra: [], dias_cobranza: 0, fechas_especiales: '' } as Calendario,
  credito: { producto: 'MYPE-MICRO', monto: 5000, tea: 0.36, plazo_meses: 12, fecha_desembolso: new Date().toISOString().slice(0, 10), factor_asesor: null } as CreditoForm,
}

export default function NuevaEvaluacion() {
  const { setTrabajo } = useEstado()
  const nav = useNavigate()
  const [productos, setProductos] = useState<Producto[]>([])
  const [sectores, setSectores] = useState<Sector[]>([])
  const [zonas, setZonas] = useState<Zona[]>([])
  const [f, setF] = useState(VACIO)
  const [error, setError] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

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

  const cli = (k: keyof ClienteForm, v: string | boolean) => setF({ ...f, cliente: { ...f.cliente, [k]: v } })
  const eva = (k: keyof EvaluacionDatos, v: number) => setF({ ...f, evaluacion: { ...f.evaluacion, [k]: v } })
  const cal = <K extends keyof Calendario>(k: K, v: Calendario[K]) => setF({ ...f, calendario: { ...f.calendario, [k]: v } })
  const cre = <K extends keyof CreditoForm>(k: K, v: CreditoForm[K]) => setF({ ...f, credito: { ...f.credito, [k]: v } })
  const prod = productos.find(p => p.codigo === f.credito.producto)
  const utilidad = f.evaluacion.ventas_mensuales_promedio * (1 - f.evaluacion.costo_ventas_pct)
    - f.evaluacion.gastos_operativos - f.evaluacion.gastos_familiares - f.evaluacion.otras_cuotas

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault(); setError(null); setOcupado(true)
    try {
      const sector = sectores.find(s => s.codigo === f.cliente.sector)
      const zona = zonas.find(z => z.codigo === f.cliente.zona)
      const producto = productos.find(p => p.codigo === f.credito.producto)
      if (!sector || !zona || !producto) throw new Error('Elige el rubro, la zona y el producto')
      // 1) Cliente (si ya existe con ese documento, se actualiza)
      const { data: user } = await supabase.auth.getUser()
      const c = await supabase.from('clientes').upsert({
        documento: f.cliente.documento, nombre: f.cliente.nombre, negocio: f.cliente.negocio,
        sector_id: sector.id, zona_id: zona.id, formal: f.cliente.formal, asesor_id: user.user?.id,
      }, { onConflict: 'asesor_id,documento' }).select('id').single()
      if (c.error) throw c.error
      // 2) Evaluación y 3) calendario del negocio
      const ev = await supabase.from('evaluaciones').insert({ cliente_id: c.data.id, ...f.evaluacion }).select('id').single()
      if (ev.error) throw ev.error
      const { ventas_registradas: _vr, ...calendario } = f.calendario
      const ca = await supabase.from('calendarios_negocio').insert({ evaluacion_id: ev.data.id, ...calendario })
      if (ca.error) throw ca.error
      // 4) Motor: ciclo, plan recomendado, variantes, cuota fija y simulación
      const respuesta = await api.plan({
        sector: f.cliente.sector, zona: f.cliente.zona, producto: f.credito.producto, monto: f.credito.monto, tea: f.credito.tea,
        plazo_meses: f.credito.plazo_meses, fecha_desembolso: f.credito.fecha_desembolso, evaluacion: f.evaluacion,
        calendario: f.calendario, factor_asesor: f.credito.factor_asesor,
      })
      setTrabajo({ ...f, evaluacion_id: ev.data.id, respuesta, elegida: respuesta.recomendada ?? undefined, ajustada: null })
      nav('/planes')
    } catch (err) {
      setError(err instanceof Error ? err.message : String((err as { message?: string }).message ?? err))
    } finally { setOcupado(false) }
  }

  type EstadoMes = 'normal' | 'mas' | 'flojo' | 'compra'
  const estadoMes = (m: number): EstadoMes =>
    f.calendario.meses_altos.includes(m) ? 'mas' : f.calendario.meses_compra.includes(m) ? 'compra' : f.calendario.meses_bajos.includes(m) ? 'flojo' : 'normal'
  const SIGUIENTE: Record<EstadoMes, EstadoMes> = { normal: 'mas', mas: 'flojo', flojo: 'compra', compra: 'normal' }
  const ESTILO: Record<EstadoMes, [string, string]> = { normal: ['normal', 'Normal'], mas: ['c-petroleo', 'Vende más'], flojo: ['flojo', 'Flojo'], compra: ['c-lavanda', 'Compra'] }
  const tocarMes = (m: number) => {
    const nuevo = SIGUIENTE[estadoMes(m)]
    const sin = (xs: number[]) => xs.filter(x => x !== m)
    const con = (xs: number[]) => [...sin(xs), m].sort((a, b) => a - b)
    setF({ ...f, calendario: {
      ...f.calendario,
      meses_altos: nuevo === 'mas' ? con(f.calendario.meses_altos) : sin(f.calendario.meses_altos),
      meses_bajos: nuevo === 'flojo' ? con(f.calendario.meses_bajos) : sin(f.calendario.meses_bajos),
      meses_compra: nuevo === 'compra' ? con(f.calendario.meses_compra) : sin(f.calendario.meses_compra),
    } })
  }
  const respondidas = [
    f.calendario.meses_altos.length + f.calendario.meses_bajos.length > 0,
    f.calendario.pct_mes_bueno > 0,
    f.calendario.meses_compra.length > 0,
    true,
    !!f.calendario.fechas_especiales,
  ].filter(Boolean).length

  return (
    <form className="pantalla" onSubmit={enviar}>
      <div className="encabezado">
        <div><p className="sobre">Pantalla 0 · en la visita al negocio</p><h1>Calendario del negocio</h1></div>
        <div className="botones">
          <button type="button" onClick={() => setF(EJEMPLO)}>Cargar cliente de ejemplo</button>
          <span className="contador c-gris">5 preguntas <b>{respondidas}</b></span>
        </div>
      </div>
      {error && <Aviso titulo="Revisa esto">{error}</Aviso>}

      <div className="zona" style={{ gridTemplateColumns: '1.15fr 1fr' }}>
        <div className="col">
          <div className="panel">
            <div className="panel-cab"><h3>1 y 3 · Toca cada mes</h3><span className="tenue" style={{ fontSize: 11.5 }}>normal → vende más → flojo → compra</span></div>
            <div className="calendario">
              {MESES.map((n, i) => {
                const [clase, texto] = ESTILO[estadoMes(i + 1)]
                return <button type="button" key={n} className={`mes ${clase}`} onClick={() => tocarMes(i + 1)}><span>{n}</span><small>{texto}</small></button>
              })}
            </div>
            <div className="leyenda">
              <span><i style={{ background: 'var(--petroleo)' }} />vende más</span>
              <span><i style={{ background: 'var(--gris-3)' }} />flojo</span>
              <span><i style={{ background: 'var(--lavanda)' }} />compra mercadería</span>
              <span><i style={{ background: 'white', border: '1.5px dashed var(--gris-3)' }} />normal</span>
            </div>
            <div className="fila-pil"><span>2 · En un mes bueno vende</span>
              <span className="botones"><input type="number" min={1} max={6} step={0.1} value={Number((1 + f.calendario.pct_mes_bueno).toFixed(2))} onChange={e => cal('pct_mes_bueno', Math.max(0, +e.target.value - 1))} style={{ width: 84 }} /><b style={{ paddingRight: 10 }}>×</b></span></div>
            <div className="fila-pil"><span>4 · Le pagan</span>
              <select value={f.calendario.dias_cobranza} onChange={e => cal('dias_cobranza', +e.target.value)}>
                <option value={0}>Al contado</option><option value={15}>A 15 días</option><option value={30}>A 30 días</option>
                <option value={60}>A 60 días</option><option value={90}>A 90 días</option>
                {![0, 15, 30, 60, 90].includes(f.calendario.dias_cobranza) && <option value={f.calendario.dias_cobranza}>A {f.calendario.dias_cobranza} días</option>}
              </select></div>
            <div className="fila-pil ancha" style={{ marginBottom: 0 }}><span>5 · Fechas especiales</span>
              <input placeholder="Ej.: inicio de clases, Navidad" value={f.calendario.fechas_especiales ?? ''} onChange={e => cal('fechas_especiales', e.target.value)} /></div>
          </div>
          <div className="panel">
            <h3>Crédito solicitado</h3>
            <div className="grilla3">
              <label>Producto<select value={f.credito.producto} onChange={e => { const p = productos.find(x => x.codigo === e.target.value); setF({ ...f, credito: { ...f.credito, producto: e.target.value, tea: p ? Number(p.tea_referencial) : f.credito.tea } }) }}>
                {productos.map(p => <option key={p.id} value={p.codigo}>{p.nombre} ({Number(p.factor_cuota_utilidad).toFixed(2)})</option>)}</select></label>
              <label>Monto (S/)<input type="number" min={1} value={f.credito.monto} onChange={e => cre('monto', +e.target.value)} required /></label>
              <label>TEA (0.32 = 32%)<input type="number" min={0.01} max={1.5} step={0.0001} value={f.credito.tea} onChange={e => cre('tea', +e.target.value)} required /></label>
              <label>Plazo en meses {prod ? `(${prod.plazo_min_meses} a ${prod.plazo_max_meses})` : ''}<input type="number" min={prod?.plazo_min_meses ?? 3} max={prod?.plazo_max_meses ?? 60} value={f.credito.plazo_meses} onChange={e => cre('plazo_meses', +e.target.value)} required /></label>
              <label>Desembolso<input type="date" value={f.credito.fecha_desembolso} onChange={e => cre('fecha_desembolso', e.target.value)} required /></label>
              <label>Factor del asesor (opcional)<input type="number" min={0.1} max={0.99} step={0.01} placeholder="ej. 0.75" value={f.credito.factor_asesor ?? ''} onChange={e => cre('factor_asesor', e.target.value ? +e.target.value : null)} /></label>
            </div>
          </div>
        </div>

        <div className="col">
          <div className="panel">
            <h3>Cliente</h3>
            <div className="grilla3">
              <label>DNI o RUC<input value={f.cliente.documento} onChange={e => cli('documento', e.target.value)} required /></label>
              <label>Nombre<input value={f.cliente.nombre} onChange={e => cli('nombre', e.target.value)} required /></label>
              <label>Negocio<input value={f.cliente.negocio} onChange={e => cli('negocio', e.target.value)} required /></label>
              <label>Rubro<select value={f.cliente.sector} onChange={e => cli('sector', e.target.value)} required>
                <option value="">Elige…</option>{sectores.map(s => <option key={s.id} value={s.codigo}>{s.nombre}</option>)}</select></label>
              <label>Zona<select value={f.cliente.zona} onChange={e => cli('zona', e.target.value)} required>
                <option value="">Elige…</option>{zonas.map(z => <option key={z.id} value={z.codigo}>{z.nombre}</option>)}</select></label>
              <label className="check" style={{ alignSelf: 'end', paddingBottom: 8 }}><input type="checkbox" checked={f.cliente.formal} onChange={e => cli('formal', e.target.checked)} /> Formal (con RUC)</label>
            </div>
          </div>
          <div className="panel estira">
            <h3>Evaluación de un mes promedio</h3>
            <div className="grilla3">
              <label>Ventas (S/ al mes)<input type="number" min={1} value={f.evaluacion.ventas_mensuales_promedio} onChange={e => eva('ventas_mensuales_promedio', +e.target.value)} required /></label>
              <label>Costo de ventas (0.35 = 35%)<input type="number" min={0} max={0.99} step={0.01} value={f.evaluacion.costo_ventas_pct} onChange={e => eva('costo_ventas_pct', +e.target.value)} /></label>
              <label>Gastos del negocio (S/)<input type="number" min={0} value={f.evaluacion.gastos_operativos} onChange={e => eva('gastos_operativos', +e.target.value)} /></label>
              <label>Gastos de la familia (S/)<input type="number" min={0} value={f.evaluacion.gastos_familiares} onChange={e => eva('gastos_familiares', +e.target.value)} /></label>
              <label>Otras cuotas (S/)<input type="number" min={0} value={f.evaluacion.otras_cuotas} onChange={e => eva('otras_cuotas', +e.target.value)} /></label>
              <div />
              <div className="utilidad-viva c-petroleo"><span>Utilidad neta de un mes promedio</span><b>{soles(utilidad)}</b></div>
            </div>
          </div>
          <Accion type="submit" color="carbon" disabled={ocupado}>{ocupado ? 'Estimando el ciclo y calculando los planes…' : 'Estimar ciclo y generar plan'}</Accion>
        </div>
      </div>
    </form>
  )
}
