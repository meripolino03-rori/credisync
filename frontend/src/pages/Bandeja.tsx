import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useEstado } from '../estado'
import { ESTADOS, fecha, num, pct, soles } from '../lib/formato'

interface Fila {
  id: string; estado: string; alternativa: string; version: number; monto: number; plazo_meses: number; tcea: number
  ratio_max_p50: number; ratio_max_p10: number; impago_simulado: number; impago_simulado_fija: number
  cliente: string; negocio: string; sector: string; zona: string; producto: string; asesor: string; actualizado_en: string
}

export default function Bandeja() {
  const { perfil } = useEstado()
  const porDefecto = perfil?.rol === 'comite' ? ['en_comite'] : perfil?.rol === 'riesgos' ? ['propuesto', 'validado'] : []
  const [filtro, setFiltro] = useState<string>('pendientes')
  const [filas, setFilas] = useState<Fila[]>([])
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    let q = supabase.from('v_bandeja').select('*').order('actualizado_en', { ascending: false })
    if (filtro === 'pendientes' && porDefecto.length) q = q.in('estado', porDefecto)
    else if (filtro !== 'todas' && filtro !== 'pendientes') q = q.eq('estado', filtro)
    q.then(({ data, error }) => { if (error) setError(error.message); else setFilas((data ?? []) as Fila[]) })
  }, [filtro, perfil?.rol])

  return (
    <section>
      <div className="encabezado">
        <div><h1>Bandeja {perfil?.rol === 'comite' ? 'del comité' : 'de Riesgos'}</h1>
          <p className="tenue">Pantallas 6 y 7 · propuestas que esperan tu revisión.</p></div>
        <select value={filtro} onChange={e => setFiltro(e.target.value)}>
          <option value="pendientes">Pendientes para mi rol</option><option value="todas">Todas</option>
          {Object.entries(ESTADOS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      </div>
      {error && <p className="aviso">{error}</p>}
      <div className="tarjeta">
        {filas.length === 0 ? <p className="vacio">No hay propuestas en esta bandeja.</p> : (
          <table>
            <thead><tr><th>Cliente</th><th>Rubro · zona</th><th>Asesor</th><th className="d">Monto</th><th className="d">TCEA</th>
              <th className="d">Cuota/Util. máx.</th><th className="d">Impago plan / fija</th><th>Estado</th><th>Actualizado</th><th></th></tr></thead>
            <tbody>{filas.map(f => (
              <tr key={f.id}>
                <td><b>{f.cliente}</b><br /><small>{f.negocio}</small></td><td>{f.sector}<br /><small>{f.zona}</small></td><td>{f.asesor}</td>
                <td className="d">{soles(f.monto)}<br /><small>{f.plazo_meses} meses · {f.alternativa}</small></td><td className="d">{pct(f.tcea, 2)}</td>
                <td className="d">{num(f.ratio_max_p50)} / {num(f.ratio_max_p10)}</td>
                <td className="d">{pct(f.impago_simulado, 1)} / {pct(f.impago_simulado_fija, 1)}</td>
                <td><span className={`estado ${f.estado}`}>{ESTADOS[f.estado]}</span></td><td>{fecha(f.actualizado_en)}</td>
                <td><Link to={`/propuesta/${f.id}`}>Revisar</Link></td>
              </tr>))}
            </tbody>
          </table>
        )}
      </div>
    </section>
  )
}
