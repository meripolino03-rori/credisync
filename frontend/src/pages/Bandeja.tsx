import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { supabase } from '../lib/supabase'
import { useEstado } from '../estado'
import { ESTADOS, ROLES, fechaHora, num, pct, soles } from '../lib/formato'
import { Aviso } from '../components/Comunes'
import { IFlecha } from '../components/Iconos'

interface Fila {
  id: string; estado: string; alternativa: string; version: number; monto: number; plazo_meses: number; tcea: number
  ratio_max_p50: number; ratio_max_p10: number; impago_simulado: number; impago_simulado_fija: number
  cliente: string; negocio: string; sector: string; zona: string; producto: string; asesor: string; actualizado_en: string
  creado_en: string; asesor_rol?: string | null; asesor_correo?: string | null; documento?: string
  ultimo_usuario?: string | null; ultimo_rol?: string | null; ultimo_estado?: string | null; ultimo_movimiento?: string | null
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

  const FILTROS: [string, string][] = [['pendientes', 'Pendientes para mi rol'], ['todas', 'Todas'], ...Object.entries(ESTADOS)]
  return (
    <section className="pantalla">
      <div className="encabezado">
        <div><p className="sobre">{perfil?.rol === 'comite' ? 'Comité de créditos' : 'Revisión de riesgos'} · {perfil?.nombre}</p>
          <h1>{perfil?.rol === 'comite' ? 'Expedientes en comité' : 'Propuestas por revisar'}</h1></div>
        <span className="contador c-lavanda-clara">En la bandeja <b>{filas.length}</b></span>
      </div>
      <div className="chips" style={{ marginTop: 0 }}>
        {FILTROS.map(([k, t]) => (
          <button key={k} className={`chico ${filtro === k ? 'c-petroleo' : ''}`} onClick={() => setFiltro(k)}>{t}</button>
        ))}
      </div>
      {error && <Aviso titulo="No se pudo leer la bandeja">{error}</Aviso>}
      <div className="panel flex estira"><div className="scroll estira">
        {filas.length === 0 ? <p className="vacio">No hay propuestas en esta bandeja.</p> : filas.map(f => (
          <Link key={f.id} to={`/propuesta/${f.id}`} className="fila-exp traza">
            <div><b>{f.cliente}</b><small>{f.negocio} · {f.sector}, {f.zona}</small><small className="exp">Exp. {f.id.slice(0, 8).toUpperCase()} · v{f.version}{f.documento ? ` · DNI ${f.documento}` : ''}</small></div>
            <div><b>{soles(f.monto)}</b><small>{f.plazo_meses} meses · {f.alternativa} · TCEA {pct(f.tcea, 2)}</small></div>
            <div><b>Cuota/Util. {num(f.ratio_max_p50)}</b><small>impago {pct(f.impago_simulado, 1)} · fija {pct(f.impago_simulado_fija, 1)}</small></div>
            <div className="autor"><small>Creado por</small><b>{f.asesor}{f.asesor_rol ? <em>{ROLES[f.asesor_rol] ?? f.asesor_rol}</em> : null}</b><small>{f.asesor_correo ? `${f.asesor_correo} · ` : ''}{fechaHora(f.creado_en ?? f.actualizado_en)}</small></div>
            <div><span className={`estado ${f.estado}`}>{ESTADOS[f.estado]}</span>
              <small>{f.ultimo_usuario ? `último: ${f.ultimo_usuario}${f.ultimo_rol ? ` (${ROLES[f.ultimo_rol] ?? f.ultimo_rol})` : ''}` : ''}</small>
              <small>{fechaHora(f.ultimo_movimiento ?? f.actualizado_en)}</small></div>
            <span className="flecha chica"><IFlecha /></span>
          </Link>
        ))}
      </div></div>
    </section>
  )
}
