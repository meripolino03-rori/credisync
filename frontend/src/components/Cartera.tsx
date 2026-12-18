import { useEffect, useState } from 'react'
import { supabase } from '../lib/supabase'
import { MESES, soles } from '../lib/formato'
import { ESTADOS } from '../lib/formato'
import type { ClienteCartera } from '../types'

/** Lee la cartera de clientes de la Caja (toda la base, no solo los del asesor). */
export function useCartera(texto: string, activo = true) {
  const [filas, setFilas] = useState<ClienteCartera[]>([])
  const [error, setError] = useState<string | null>(null)
  const [cargando, setCargando] = useState(true)
  useEffect(() => {
    if (!activo) return
    let vivo = true
    const t = setTimeout(async () => {
      setCargando(true)
      const { data, error: e } = await supabase.rpc('listar_clientes', { p_texto: texto })
      if (!vivo) return
      setCargando(false)
      if (e) setError(e.message.includes('listar_clientes') ? 'Falta ejecutar el archivo 005_cartera_clientes.sql en Supabase para ver la cartera.' : e.message)
      else { setError(null); setFilas((data ?? []) as ClienteCartera[]) }
    }, 250)
    return () => { vivo = false; clearTimeout(t) }
  }, [texto, activo])
  return { filas, error, cargando }
}

/** Doce puntos de color con el calendario del negocio (vende más, flojo, compra). */
export function MiniCalendario({ c }: { c: ClienteCartera['calendario'] }) {
  if (!c) return <span className="tenue">sin calendario</span>
  return (
    <span className="mini-cal" aria-label="Calendario del negocio">
      {MESES.map((m, i) => {
        const k = i + 1
        const t = c.meses_altos?.includes(k) ? 'mas' : c.meses_compra?.includes(k) ? 'compra' : c.meses_bajos?.includes(k) ? 'flojo' : 'normal'
        return <i key={m} className={t} title={`${m}: ${t === 'mas' ? 'vende más' : t === 'compra' ? 'compra mercadería' : t === 'flojo' ? 'mes flojo' : 'normal'}`}>{m[0]}</i>
      })}
    </span>
  )
}

/** Tabla de la cartera; al elegir una fila llama a onElegir. */
export function TablaCartera({ filas, elegido, onElegir }: { filas: ClienteCartera[]; elegido?: string | null; onElegir: (c: ClienteCartera) => void }) {
  return (
    <div className="tabla-cartera">
      {filas.map(c => (
        <button type="button" key={c.documento} className={`fila-cliente ${elegido === c.documento ? 'on' : ''}`} onClick={() => onElegir(c)}>
          <span className="iniciales">{c.nombre.split(' ').slice(0, 2).map(x => x[0]).join('')}</span>
          <span className="quien-cli"><b>{c.nombre}</b><small>{c.negocio}</small></span>
          <span className="docs"><small>DNI {c.documento}</small><small>{c.ruc ? `RUC ${c.ruc}` : 'sin RUC'}</small></span>
          <span className="docs"><small>{c.sector_nombre}</small><small>{c.zona_nombre}</small></span>
          <span className="docs d"><b>{c.utilidad_neta !== null ? soles(Number(c.utilidad_neta)).replace(/\.\d\d$/, '') : '—'}</b><small>utilidad al mes</small></span>
          <span>{c.ultimo_estado ? <span className={`estado ${c.ultimo_estado}`}>{ESTADOS[c.ultimo_estado]}</span> : <span className="estado borrador">Sin créditos</span>}</span>
        </button>
      ))}
    </div>
  )
}
