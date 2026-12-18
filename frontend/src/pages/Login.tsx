import { useState } from 'react'
import { supabase } from '../lib/supabase'
import { Accion, Aviso } from '../components/Comunes'

export default function Login() {
  const [modo, setModo] = useState<'entrar' | 'registro'>('entrar')
  const [email, setEmail] = useState('')
  const [clave, setClave] = useState('')
  const [nombre, setNombre] = useState('')
  const [msg, setMsg] = useState<string | null>(null)
  const [ocupado, setOcupado] = useState(false)

  const enviar = async (e: React.FormEvent) => {
    e.preventDefault(); setMsg(null); setOcupado(true)
    const r = modo === 'entrar'
      ? await supabase.auth.signInWithPassword({ email, password: clave })
      : await supabase.auth.signUp({ email, password: clave, options: { data: { nombre } } })
    setOcupado(false)
    if (r.error) setMsg(r.error.message === 'Invalid login credentials' ? 'Correo o contraseña incorrectos.' : r.error.message)
    else if (modo === 'registro' && !r.data.session) setMsg('Cuenta creada. Revisa tu correo para confirmarla y luego inicia sesión.')
  }

  return (
    <div className="centro">
      <form className="login" onSubmit={enviar}>
        <div className="marca"><span className="logo grande" />CrediSync</div>
        <p className="tenue">Planes de pago que siguen el ciclo del negocio</p>
        <div className="pestanas">
          <button type="button" className={modo === 'entrar' ? 'on' : ''} onClick={() => setModo('entrar')}>Entrar</button>
          <button type="button" className={modo === 'registro' ? 'on' : ''} onClick={() => setModo('registro')}>Crear cuenta</button>
        </div>
        {modo === 'registro' && <label>Nombre<input value={nombre} onChange={e => setNombre(e.target.value)} required /></label>}
        <label>Correo<input type="email" value={email} onChange={e => setEmail(e.target.value)} required /></label>
        <label>Contraseña<input type="password" value={clave} minLength={6} onChange={e => setClave(e.target.value)} required /></label>
        {msg && <Aviso>{msg}</Aviso>}
        <Accion type="submit" color={modo === 'entrar' ? 'petroleo' : 'carbon'} disabled={ocupado}>
          {ocupado ? 'Un momento…' : modo === 'entrar' ? 'Entrar' : 'Crear cuenta'}
        </Accion>
      </form>
    </div>
  )
}
