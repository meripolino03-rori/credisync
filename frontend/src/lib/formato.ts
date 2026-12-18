export const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic']
export const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']

export const soles = (x: number | null | undefined) =>
  x === null || x === undefined ? '—' : 'S/ ' + Number(x).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const pct = (x: number | null | undefined, d = 0) => (x === null || x === undefined ? '—' : `${(Number(x) * 100).toFixed(d)}%`)
export const num = (x: number | null | undefined, d = 2) => (x === null || x === undefined ? '—' : Number(x).toFixed(d))
export const fecha = (iso: string | null | undefined) => {
  if (!iso) return '—'
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}
/** Fecha y hora local, p. ej. 18/12/2026 22:41 */
export const fechaHora = (iso: string | null | undefined) => {
  if (!iso) return '—'
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return fecha(iso)
  return d.toLocaleString('es-PE', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit', hour12: false }).replace(',', '')
}
export const ROLES: Record<string, string> = { asesor: 'Asesor de negocios', riesgos: 'Riesgos', comite: 'Comité', admin: 'Administrador' }
export const periodo = (meses: number[]) =>
  meses.length === 1 ? MESES[meses[0] - 1] : `${MESES[meses[0] - 1]}–${MESES[meses[meses.length - 1] - 1]}`

export const ESTADOS: Record<string, string> = {
  borrador: 'Borrador', propuesto: 'Propuesto', validado: 'Validado por Riesgos', observado: 'Observado',
  en_comite: 'En comité', aprobado: 'Aprobado', rechazado: 'Rechazado',
}
