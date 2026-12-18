import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { api } from '../lib/api'
import { useEstado } from '../estado'
import { SelectorMeses } from '../components/Comunes'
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

  return (
    <form onSubmit={enviar}>
      <div className="encabezado">
        <div><h1>Nueva evaluación</h1><p className="tenue">Pantalla 0 · datos del cliente, evaluación y calendario del negocio (5 preguntas).</p></div>
        <button type="button" className="sec" onClick={() => setF(EJEMPLO)}>Cargar cliente de ejemplo</button>
      </div>
      {error && <p className="aviso">{error}</p>}
      <div className="grilla2">
        <div className="tarjeta">
          <h3>Cliente</h3>
          <label>DNI o RUC<input value={f.cliente.documento} onChange={e => cli('documento', e.target.value)} required /></label>
          <label>Nombre<input value={f.cliente.nombre} onChange={e => cli('nombre', e.target.value)} required /></label>
          <label>Negocio<input value={f.cliente.negocio} onChange={e => cli('negocio', e.target.value)} required /></label>
          <label>Rubro<select value={f.cliente.sector} onChange={e => cli('sector', e.target.value)} required>
            <option value="">Elige…</option>{sectores.map(s => <option key={s.id} value={s.codigo}>{s.nombre}</option>)}</select></label>
          <label>Zona<select value={f.cliente.zona} onChange={e => cli('zona', e.target.value)} required>
            <option value="">Elige…</option>{zonas.map(z => <option key={z.id} value={z.codigo}>{z.nombre} ({z.region})</option>)}</select></label>
          <label className="check"><input type="checkbox" checked={f.cliente.formal} onChange={e => cli('formal', e.target.checked)} /> Negocio formal (con RUC)</label>
        </div>
        <div className="tarjeta">
          <h3>Evaluación (mes promedio)</h3>
          <label>Ventas mensuales promedio (S/)<input type="number" min={1} value={f.evaluacion.ventas_mensuales_promedio} onChange={e => eva('ventas_mensuales_promedio', +e.target.value)} required /></label>
          <label>Costo de ventas (% de las ventas)<input type="number" min={0} max={0.99} step={0.01} value={f.evaluacion.costo_ventas_pct} onChange={e => eva('costo_ventas_pct', +e.target.value)} /></label>
          <label>Gastos operativos (S/ por mes)<input type="number" min={0} value={f.evaluacion.gastos_operativos} onChange={e => eva('gastos_operativos', +e.target.value)} /></label>
          <label>Gastos familiares (S/ por mes)<input type="number" min={0} value={f.evaluacion.gastos_familiares} onChange={e => eva('gastos_familiares', +e.target.value)} /></label>
          <label>Otras cuotas (S/ por mes)<input type="number" min={0} value={f.evaluacion.otras_cuotas} onChange={e => eva('otras_cuotas', +e.target.value)} /></label>
          <p className="destacado">Utilidad neta promedio: <b>{soles(utilidad)}</b> al mes</p>
        </div>
      </div>
      <div className="tarjeta">
        <h3>Calendario del negocio</h3>
        <SelectorMeses etiqueta="1. ¿En qué meses vende más?" valor={f.calendario.meses_altos} onChange={v => cal('meses_altos', v)} />
        <SelectorMeses etiqueta="¿Y en cuáles vende menos?" valor={f.calendario.meses_bajos} onChange={v => cal('meses_bajos', v)} />
        <label>2. ¿Cuánto más vende en un mes bueno? (0.40 = 40% más)<input type="number" min={0} max={5} step={0.05} value={f.calendario.pct_mes_bueno} onChange={e => cal('pct_mes_bueno', +e.target.value)} /></label>
        <SelectorMeses etiqueta="3. ¿En qué meses compra mercadería o insumos?" valor={f.calendario.meses_compra} onChange={v => cal('meses_compra', v)} />
        <label>4. ¿Cuántos días tarda en cobrar sus ventas?<input type="number" min={0} max={180} value={f.calendario.dias_cobranza} onChange={e => cal('dias_cobranza', +e.target.value)} /></label>
        <label>5. Fechas especiales del negocio<input value={f.calendario.fechas_especiales ?? ''} onChange={e => cal('fechas_especiales', e.target.value)} /></label>
      </div>
      <div className="tarjeta">
        <h3>Crédito solicitado</h3>
        <div className="grilla3">
          <label>Producto<select value={f.credito.producto} onChange={e => { const p = productos.find(x => x.codigo === e.target.value); setF({ ...f, credito: { ...f.credito, producto: e.target.value, tea: p ? Number(p.tea_referencial) : f.credito.tea } }) }}>
            {productos.map(p => <option key={p.id} value={p.codigo}>{p.nombre} (factor {Number(p.factor_cuota_utilidad).toFixed(2)})</option>)}</select></label>
          <label>Monto (S/)<input type="number" min={1} value={f.credito.monto} onChange={e => cre('monto', +e.target.value)} required /></label>
          <label>TEA (0.32 = 32%)<input type="number" min={0.01} max={1.5} step={0.0001} value={f.credito.tea} onChange={e => cre('tea', +e.target.value)} required /></label>
          <label>Plazo (meses){prod && <small> de {prod.plazo_min_meses} a {prod.plazo_max_meses}</small>}<input type="number" min={prod?.plazo_min_meses ?? 3} max={prod?.plazo_max_meses ?? 60} value={f.credito.plazo_meses} onChange={e => cre('plazo_meses', +e.target.value)} required /></label>
          <label>Fecha de desembolso<input type="date" value={f.credito.fecha_desembolso} onChange={e => cre('fecha_desembolso', e.target.value)} required /></label>
          <label>Factor del asesor (opcional, menor al del producto)<input type="number" min={0.1} max={0.99} step={0.01} value={f.credito.factor_asesor ?? ''} onChange={e => cre('factor_asesor', e.target.value ? +e.target.value : null)} /></label>
        </div>
      </div>
      <div className="acciones"><button disabled={ocupado}>{ocupado ? 'Calculando el plan…' : 'Estimar ciclo y generar plan'}</button></div>
    </form>
  )
}
