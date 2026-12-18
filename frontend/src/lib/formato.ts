export const MESES = ['Ene', 'Feb', 'Mar', 'Abr', 'May', 'Jun', 'Jul', 'Ago', 'Set', 'Oct', 'Nov', 'Dic']
export const MESES_LARGOS = ['enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio', 'julio', 'agosto', 'setiembre', 'octubre', 'noviembre', 'diciembre']

export const soles = (x: number | null | undefined) =>
  x === null || x === undefined ? '—' : 'S/ ' + Number(x).toLocaleString('es-PE', { minimumFractionDigits: 2, maximumFractionDigits: 2 })
export const pct = (x: number | null | undefined, d = 0) => (x === null || x === undefined ? '—' : `${(Number(x) * 100).toFixed(d)}%`)
export const num = (x: number | null | undefined, d = 2) => (x === null || x === undefined ? '—' : Number(x).toFixed(d))
export const fecha = (iso: string) => {
  const [a, m, d] = iso.slice(0, 10).split('-')
  return `${d}/${m}/${a}`
}
export const periodo = (meses: number[]) =>
  meses.length === 1 ? MESES[meses[0] - 1] : `${MESES[meses[0] - 1]}–${MESES[meses[meses.length - 1] - 1]}`

export const ESTADOS: Record<string, string> = {
  borrador: 'Borrador', propuesto: 'Propuesto', validado: 'Validado por Riesgos', observado: 'Observado',
  en_comite: 'En comité', aprobado: 'Aprobado', rechazado: 'Rechazado',
}
