export interface EvaluacionDatos {
  ventas_mensuales_promedio: number; costo_ventas_pct: number
  gastos_operativos: number; gastos_familiares: number; otras_cuotas: number
}
export interface Calendario {
  meses_altos: number[]; meses_bajos: number[]; pct_mes_bueno: number; meses_compra: number[]
  dias_cobranza: number; fechas_especiales?: string | null; ventas_registradas?: Record<string, number> | null
}
export interface MesCiclo {
  mes: number; indice_sector: number; indice_cliente: number | null; indice: number; ventas_p50: number
  utilidad_p10: number; utilidad_p50: number; utilidad_p90: number; cv: number; fase: string
}
export interface Ciclo {
  meses: MesCiclo[]; peso_cliente: number; evidencia_meses: number; confianza: 'baja' | 'media' | 'alta'
  utilidad_anual_p50: number; margen: number; gastos_fijos: number; dias_cobranza: number; sector: string; zona: string
}
export interface Cuota {
  numero: number; fecha_vencimiento: string; dias: number; etapa: string; meses: number[]
  saldo_inicial: number; seguro: number; interes: number; capital: number; cuota: number; saldo_final: number
  pendiente_seguro: number; pendiente_interes: number; utilidad_esperada: number | null; utilidad_p10: number | null
  ratio_p50: number | null; ratio_p10: number | null; explicacion: string
}
export interface Regla { regla: string; cumple: boolean; detalle: string }
export interface Escenario { nombre: string; periodos_sobre_factor: number; periodos: number; deficit_promedio: number; prob_impago: number; perdida_esperada: number }
export interface Indicadores {
  total_interes: number; total_seguro: number; total_pagar: number; tcea: number; ratio_max_p50: number; ratio_max_p10: number
  periodos_sobre_factor: number; periodos_sobre_utilidad: number; concentracion_max: number; concentracion_top3: number; capital_3_meses: number
}
export interface Plan {
  alternativa: string; nombre: string; viable: boolean; motivo?: string; resumen?: string
  monto: number; tea: number; plazo_meses: number; fecha_desembolso: string
  grupos: number[][]; cuotas: Cuota[]; reglas: Regla[]; indicadores: Indicadores; simulacion: Record<string, Escenario>
  /** Escenarios en los que este plan tiene más riesgo que la cuota fija (vacío = igual o mejor en todos). */
  peor_que_fija?: string[]
  /** Nivel de protección aplicado al primer mes de campaña por si la campaña llega tarde (null = sin ajuste). */
  proteccion_estres?: number | null
}
export interface RespuestaPlan {
  producto: { codigo: string; nombre: string; factor: number; seguro_mensual: number; base_dias: number; tope_capital_cuota: number; tope_capital_top3: number }
  ciclo: Ciclo; alternativas: Record<'prudente' | 'equilibrada' | 'campana', Plan>; fija: Plan
  recomendada: string | null; apto: boolean; mensaje?: string; monto_maximo_sugerido?: number
}
export interface Sustento { titulo: string; resumen: string; puntos: string[]; riesgo: string[]; reglas: string[]; recomendacion: string }

export interface Producto { id: number; codigo: string; nombre: string; factor_cuota_utilidad: number; plazo_min_meses: number; plazo_max_meses: number; tea_referencial: number; monto_min: number; monto_max: number }
export interface Sector { id: number; codigo: string; nombre: string; basado_en?: string | null }
export interface Zona { id: number; codigo: string; nombre: string; region: string }

export interface ClienteForm { documento: string; nombre: string; negocio: string; sector: string; zona: string; formal: boolean; ruc?: string | null; telefono?: string | null; direccion?: string | null }
export interface CreditoForm { producto: string; monto: number; tea: number; plazo_meses: number; fecha_desembolso: string; factor_asesor: number | null }

export type TipoSolicitud = 'admision' | 'ampliacion' | 'recuperacion'
export interface SolicitudForm { tipo: TipoSolicitud; verificacion: string }
/** Propuesta observada que el asesor corrige: la nueva será la versión siguiente. */
export interface Padre { id: string; version: number; observacion?: string | null }

export interface Trabajo {
  cliente: ClienteForm; evaluacion: EvaluacionDatos; calendario: Calendario; credito: CreditoForm; solicitud?: SolicitudForm
  evaluacion_id?: string; respuesta?: RespuestaPlan; elegida?: string; ajustada?: Plan | null; padre?: Padre | null
}

export interface ClienteEncontrado {
  documento?: string; ruc?: string | null; telefono?: string | null; direccion?: string | null
  nombre: string; negocio: string; formal: boolean; sector: string; zona: string
  evaluacion: (EvaluacionDatos & { verificacion_ventas: string | null; fecha: string }) | null
  calendario: Calendario | null
  propuestas: number; aprobadas: number; ultima_aprobada: string | null
}

/** Fila de la cartera de clientes de la Caja (función listar_clientes). */
export interface ClienteCartera {
  documento: string; ruc: string | null; nombre: string; negocio: string; formal: boolean; telefono: string | null; direccion: string | null
  sector: string; sector_nombre: string; zona: string; zona_nombre: string; asesor: string | null; registrado: string
  utilidad_neta: number | null; ventas: number | null; calendario: { meses_altos: number[]; meses_bajos: number[]; meses_compra: number[] } | null
  propuestas: number; ultimo_estado: string | null
}
export interface PropuestaCliente { id: string; fecha: string; monto: number; plazo_meses: number; estado: string; version: number; alternativa: string; asesor: string | null; asesor_id: string }
