import { Link, NavLink, Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useEstado } from './estado'
import { configurado, supabase } from './lib/supabase'
import { ICalendario, ICartera, ICasa, IPlan, IRevisar, ISalir, IUsuario } from './components/Iconos'
import Login from './pages/Login'
import Inicio from './pages/Inicio'
import NuevaEvaluacion from './pages/NuevaEvaluacion'
import Planes from './pages/Planes'
import Detalle from './pages/Detalle'
import Ajustar from './pages/Ajustar'
import SustentoPagina from './pages/Sustento'
import Bandeja from './pages/Bandeja'
import VerPropuesta from './pages/VerPropuesta'
import Clientes from './pages/Clientes'

const ROLES: Record<string, string> = { asesor: 'Asesor de negocios', riesgos: 'Analista de Riesgos', comite: 'Comité de créditos', admin: 'Administrador' }
const FLUJO = [['/planes', 'Elige el plan'], ['/detalle', 'Ver detalle'], ['/ajustar', 'Ajustar'], ['/sustento', 'Sustento y envío']]

function Pasos() {
  const { trabajo } = useEstado()
  const { pathname } = useLocation()
  if (!trabajo?.respuesta || !FLUJO.some(([r]) => r === pathname)) return null
  return (
    <nav className="pasos">
      {FLUJO.map(([to, t], i) => <NavLink key={to} to={to} className={({ isActive }) => (isActive ? 'activo' : '')}><b>{i + 1}</b>{t}</NavLink>)}
    </nav>
  )
}

// Despierta el motor apenas se abre la app (en Render gratis se duerme tras 15 minutos sin uso)
const API = (import.meta.env.VITE_API_URL as string) || 'http://localhost:8000'
fetch(`${API}/salud`).catch(() => undefined)

export default function App() {
  const { sesion, perfil, cargando, trabajo } = useEstado()
  const location = useLocation()
  const { pathname } = location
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
    <div className="app">
      <header className="barra no-imprimir">
        <Link to="/" className="marca"><span className="logo" />CrediSync <small>· planes por ciclo</small></Link>
        <div className="barra-centro"><Pasos /></div>
        <div className="barra-der">
          <div className="quien" title={sesion.user.email ?? ''}>
            <i><IUsuario /></i><span>{perfil?.nombre || sesion.user.email}<small>{ROLES[perfil?.rol ?? ''] ?? '…'}</small></span>
          </div>
        </div>
      </header>
      <div className="cuerpo">
        <nav className="menu no-imprimir">
          <span className="menu-sec">Asesor</span>
          <NavLink to="/" end><i><ICasa /></i>Inicio</NavLink>
          <NavLink to="/clientes"><i><ICartera /></i>Cartera de clientes</NavLink>
          <NavLink to="/nueva"><i><ICalendario /></i>Nueva evaluación</NavLink>
          {trabajo?.respuesta
            ? <NavLink to="/planes" className={() => (FLUJO.some(([r]) => r === pathname) ? 'active' : '')}><i><IPlan /></i><span>Plan en curso<small>{trabajo.cliente.nombre}</small></span></NavLink>
            : <span className="menu-off" title="Aparece cuando generas los planes de una evaluación"><i><IPlan /></i><span>Plan en curso<small>aún no hay plan</small></span></span>}
          {esRevisor && <>
            <span className="menu-sec">Revisión</span>
            <NavLink to="/bandeja"><i><IRevisar /></i>{perfil?.rol === 'comite' ? 'Bandeja del comité' : 'Bandeja de Riesgos'}</NavLink>
          </>}
          <span className="estira" />
          <button className="menu-salir" onClick={() => supabase.auth.signOut()}><i><ISalir /></i>Cerrar sesión</button>
        </nav>
        <main>
          <Routes>
            <Route path="/" element={<Inicio />} />
            <Route path="/clientes" element={<Clientes />} />
            <Route path="/nueva" element={<NuevaEvaluacion key={location.search} />} />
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
    </div>
  )
}
