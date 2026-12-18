// Íconos de línea (mismo trazo que las pantallas del informe)
const base = { fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, viewBox: '0 0 24 24' }

export const ICasa = () => <svg {...base}><path d="M4 11.5 12 5l8 6.5V19a1.5 1.5 0 0 1-1.5 1.5H15v-5h-6v5H5.5A1.5 1.5 0 0 1 4 19z" /></svg>
export const IRevisar = () => <svg {...base}><rect x="4" y="4" width="16" height="16" rx="4" /><path d="m8.5 12 2.5 2.5 4.5-5" /></svg>
export const IPlan = () => <svg {...base}><rect x="4" y="4" width="16" height="16" rx="4" /><circle cx="9.5" cy="9.5" r="1.3" /><circle cx="14.5" cy="9.5" r="1.3" /><circle cx="9.5" cy="14.5" r="1.3" /><circle cx="14.5" cy="14.5" r="1.3" /></svg>
export const IHexagono = () => <svg {...base}><path d="M12 3.5 19.5 8v8L12 20.5 4.5 16V8z" /><circle cx="12" cy="12" r="2.6" /></svg>
export const IMas = () => <svg {...base} strokeWidth={2.2}><path d="M12 5v14M5 12h14" /></svg>
export const ICampana = () => <svg {...base}><path d="M6.5 16.5V11a5.5 5.5 0 0 1 11 0v5.5l1.5 1.5H5z" /><path d="M10.2 20.5a2 2 0 0 0 3.6 0" /></svg>
export const IFlecha = () => <svg {...base} strokeWidth={2.4}><path d="M7.5 16.5 16.5 7.5M9 7.5h7.5V15" /></svg>
export const IArchivo = () => <svg {...base}><path d="M7 3.5h6.5L18 8v12.5H7z" /><path d="M13.5 3.5V8H18" /></svg>
export const ICheck = () => <svg {...base} strokeWidth={3}><path d="m5.5 12.5 4 4 9-9" /></svg>
export const IVolver = () => <svg {...base}><path d="M19 12H5M11 6l-6 6 6 6" /></svg>
