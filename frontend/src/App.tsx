import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useEstado } from './estado'
import { configurado, supabase } from './lib/supabase'
import { ICampana, ICasa, IHexagono, IMas, IPlan, IRevisar } from './components/Iconos'
import Login from './pages/Login'
import Inicio from './pages/Inicio'
import NuevaEvaluacion from './pages/NuevaEvaluacion'
import Planes from './pages/Planes'
import Detalle from './pages/Detalle'
import Ajustar from './pages/Ajustar'
import SustentoPagina from './pages/Sustento'
import Bandeja from './pages/Bandeja'
import VerPropuesta from './pages/VerPropuesta'

const FLUJO = [['/planes', 'Elige el plan'], ['/detalle', 'Ver detalle'], ['/ajustar', 'Ajustar'], ['/sustento', 'Sustento y envío']]

function Pasos() {
  const { trabajo } = useEstado()
  const { pathname } = useLocation()
  if (!trabajo?.respuesta || !FLUJO.some(([r]) => r === pathname)) return null
  return (
    <nav className="pasos no-imprimir">
      {FLUJO.map(([to, t], i) => <NavLink key={to} to={to} className={({ isActive }) => (isActive ? 'activo' : '')}><b>{i + 1}</b>{t}</NavLink>)}
    </nav>
  )
}

function rutaVisible(p: string, rol?: string) {
  if (p === '/') return '/inicio'
  if (p === '/nueva') return '/calendario'
  if (p === '/planes') return '/plan/alternativas'
  if (p === '/detalle') return '/plan/revision'
  if (p === '/ajustar') return '/plan/ajuste'
  if (p === '/sustento') return '/core/propuesta'
  if (p === '/bandeja') return rol === 'comite' ? '/comite' : '/riesgos'
  if (p.startsWith('/propuesta/')) return `/${rol === 'comite' ? 'comite' : rol === 'riesgos' ? 'riesgos' : 'expediente'}/${p.slice(11, 15)}`
  return p
}

export default function App() {
  const { sesion, perfil, cargando, trabajo } = useEstado()
  const { pathname } = useLocation()
  if (!configurado) {
    return (
      <div className="centro"><div className="login">
        <div className="marca"><span className="logo grande" />CrediSync</div>
        <h2>Falta configurar Supabase</h2>
        <p>Crea el archivo <code>frontend/.env</code> a partir de <code>.env.example</code> con la URL y la clave <b>publishable</b> de tu proyecto, y vuelve a ejecutar <code>npm run dev</code>.</p>
      </div></div>
    )
  }
  if (cargando) return <div className="centro"><span className="logo grande" /></div>
  if (!sesion) return <Login />
  const esRevisor = !!perfil && ['riesgos', 'comite', 'admin'].includes(perfil.rol)

  return (
    <div className="marco">
      <header className="barra no-imprimir">
        <div className="puntos"><i /><i /><i /></div>
        <div className="ruta"><span className="logo" />credisync.app{rutaVisible(pathname, perfil?.rol)}</div>
        <div className="barra-der">
          <Link to="/nueva" className="circulo oscuro" title="Nueva evaluación"><IMas /></Link>
          <Link to={esRevisor ? '/bandeja' : '/'} className="circulo lav" title={esRevisor ? 'Bandeja' : 'Mis propuestas'}><ICampana /></Link>
          <div className="quien">
            <span>{perfil?.nombre || sesion.user.email} · <b>{perfil?.rol ?? '…'}</b></span>
            <button onClick={() => supabase.auth.signOut()}>Salir</button>
          </div>
        </div>
      </header>
      <div className="cuerpo">
        <nav className="lateral no-imprimir">
          <NavLink to="/" end data-tip="Inicio"><ICasa /></NavLink>
          {esRevisor && <NavLink to="/bandeja" data-tip={perfil?.rol === 'comite' ? 'Bandeja del comité' : 'Bandeja de Riesgos'}><IRevisar /></NavLink>}
          <NavLink to={trabajo?.respuesta ? '/planes' : '/nueva'} data-tip="Plan en curso"
            className={() => (FLUJO.some(([r]) => r === pathname) ? 'active' : '')}><IPlan /></NavLink>
          <NavLink to="/nueva" data-tip="Calendario del negocio (nueva evaluación)"><IHexagono /></NavLink>
        </nav>
        <main>
          <Pasos />
          <Routes>
            <Route path="/" element={<Inicio />} />
            <Route path="/nueva" element={<NuevaEvaluacion />} />
            <Route path="/planes" element={<Planes />} />
            <Route path="/detalle" element={<Detalle />} />
            <Route path="/ajustar" element={<Ajustar />} />
            <Route path="/sustento" element={<SustentoPagina />} />
            <Route path="/bandeja" element={<Bandeja />} />
            <Route path="/propuesta/:id" element={<VerPropuesta />} />
            <Route path="*" element={<Navigate to="/" />} />
          </Routes>
        </main>
      </div>
      <footer className="pie no-imprimir">CrediSync · prototipo académico con datos sintéticos · Ingeniería Empresarial UNHEVAL 2026-II</footer>
    </div>
  )
}
