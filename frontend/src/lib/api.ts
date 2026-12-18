import type { Calendario, Ciclo, EvaluacionDatos, Plan, RespuestaPlan, Sustento } from '../types'

const API = (import.meta.env.VITE_API_URL as string) || 'http://localhost:8000'

async function post<T>(ruta: string, cuerpo: unknown): Promise<T> {
  const r = await fetch(`${API}${ruta}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) })
  if (!r.ok) {
    let detalle = `${r.status}`
    try { const j = await r.json(); detalle = typeof j.detail === 'string' ? j.detail : JSON.stringify(j.detail) } catch { /* vacío */ }
    throw new Error(`La API respondió con un error: ${detalle}`)
  }
  return r.json() as Promise<T>
}

export interface PedidoPlan {
  sector: string; zona: string; producto: string; monto: number; tea: number; plazo_meses: number
  fecha_desembolso: string; evaluacion: EvaluacionDatos; calendario: Calendario; factor_asesor?: number | null
}

export const api = {
  salud: () => fetch(`${API}/salud`).then(r => r.json()),
  ciclo: (p: Omit<PedidoPlan, 'producto' | 'monto' | 'tea' | 'plazo_meses' | 'fecha_desembolso'>) => post<Ciclo>('/ciclo', p),
  plan: (p: PedidoPlan) => post<RespuestaPlan>('/plan', p),
  validar: (p: PedidoPlan & { grupos: number[][]; cuotas: (number | null)[] }) => post<Plan & { sugerencias: string[] }>('/validar', p),
  sustento: (p: { cliente: Record<string, string>; plan: Plan; fija: Plan; ciclo: Ciclo; factor: number; producto: string }) => post<Sustento>('/sustento', p),
}
