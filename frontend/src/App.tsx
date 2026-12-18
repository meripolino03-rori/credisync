import { NavLink, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import { useEstado } from './estado'
import { configurado, supabase } from './lib/supabase'
import Login from './pages/Login'
import Inicio from './pages/Inicio'
import NuevaEvaluacion from './pages/NuevaEvaluacion'
import Planes from './pages/Planes'
import Detalle from './pages/Detalle'
import Ajustar from './pages/Ajustar'
import SustentoPagina from './pages/Sustento'
import Bandeja from './pages/Bandeja'
import VerPropuesta from './pages/VerPropuesta'

function Pasos() {
  const { trabajo } = useEstado()
  if (!trabajo?.respuesta) return null
  const pasos = [['/planes', '1 · Elige el plan'], ['/detalle', '2 · Ver detalle'], ['/ajustar', '3 · Ajustar'], ['/sustento', '4 · Sustento']]
  return (
    <nav className="pasos">
      {pasos.map(([to, t]) => <NavLink key={to} to={to} className={({ isActive }) => (isActive ? 'activo' : '')}>{t}</NavLink>)}
    </nav>
  )
}

export default function App() {
  const { sesion, perfil, cargando } = useEstado()
  const nav = useNavigate()
  if (!configurado) {
    return (
      <div className="centro"><div className="tarjeta" style={{ maxWidth: 560 }}>
        <h2>Falta configurar Supabase</h2>
        <p>Crea el archivo <code>frontend/.env</code> a partir de <code>.env.example</code> con la URL y la clave <b>anon</b> de tu proyecto de Supabase, y vuelve a ejecutar <code>npm run dev</code>.</p>
      </div></div>
    )
  }
  if (cargando) return <div className="centro">Cargando…</div>
  if (!sesion) return <Login />
  const esRevisor = perfil && ['riesgos', 'comite', 'admin'].includes(perfil.rol)

  return (
    <div className="app">
      <header className="barra">
        <div className="marca" onClick={() => nav('/')}><span className="logo" />CrediSync</div>
        <nav className="menu">
          <NavLink to="/" end>Mis clientes</NavLink>
          <NavLink to="/nueva">Nueva evaluación</NavLink>
          {esRevisor && <NavLink to="/bandeja">Bandeja {perfil?.rol === 'comite' ? 'del comité' : 'de Riesgos'}</NavLink>}
        </nav>
        <div className="usuario">
          <span>{perfil?.nombre} · <b>{perfil?.rol}</b></span>
          <button className="sec" onClick={() => supabase.auth.signOut()}>Salir</button>
        </div>
      </header>
      <Pasos />
      <main>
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
      <footer className="pie">CrediSync · prototipo académico con datos sintéticos · Ingeniería Empresarial UNHEVAL 2026-II</footer>
    </div>
  )
}
