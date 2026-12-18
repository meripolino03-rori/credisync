import { createContext, useContext, useEffect, useState, type ReactNode } from 'react'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './lib/supabase'
import type { Plan, Trabajo } from './types'

export interface Perfil { id: string; nombre: string; rol: 'asesor' | 'riesgos' | 'comite' | 'admin'; tienda: string | null }

interface Ctx {
  sesion: Session | null
  perfil: Perfil | null
  cargando: boolean
  trabajo: Trabajo | null
  setTrabajo: (t: Trabajo | null) => void
  planActual: () => Plan | null
}

const Contexto = createContext<Ctx>(null as unknown as Ctx)
const CLAVE = 'credisync.trabajo'

export function ProveedorEstado({ children }: { children: ReactNode }) {
  const [sesion, setSesion] = useState<Session | null>(null)
  const [perfil, setPerfil] = useState<Perfil | null>(null)
  const [cargando, setCargando] = useState(true)
  const [trabajo, setTrabajoState] = useState<Trabajo | null>(() => {
    try { const t = sessionStorage.getItem(CLAVE); return t ? JSON.parse(t) : null } catch { return null }
  })

  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => { setSesion(data.session); setCargando(false) })
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSesion(s))
    return () => data.subscription.unsubscribe()
  }, [])

  useEffect(() => {
    if (!sesion) { setPerfil(null); return }
    supabase.from('perfiles').select('*').eq('id', sesion.user.id).single().then(({ data }) => setPerfil(data as Perfil))
  }, [sesion])

  const setTrabajo = (t: Trabajo | null) => {
    setTrabajoState(t)
    try { t ? sessionStorage.setItem(CLAVE, JSON.stringify(t)) : sessionStorage.removeItem(CLAVE) } catch { /* sin almacenamiento */ }
  }
  const planActual = () => {
    if (!trabajo?.respuesta) return null
    if (trabajo.elegida === 'fija') return trabajo.respuesta.fija
    if (trabajo.ajustada) return trabajo.ajustada
    const k = (trabajo.elegida || trabajo.respuesta.recomendada) as 'prudente' | 'equilibrada' | 'campana'
    return k ? trabajo.respuesta.alternativas[k] : null
  }

  return <Contexto.Provider value={{ sesion, perfil, cargando, trabajo, setTrabajo, planActual }}>{children}</Contexto.Provider>
}

export const useEstado = () => useContext(Contexto)
