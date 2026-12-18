"""Capa 2 · Ajuste del patrón del sector a cada cliente.

Combina el índice del sector y la zona (capa 1) con lo que el asesor levanta en la visita:
la evaluación (ventas, costos y gastos) y el calendario del negocio (cinco preguntas), más las
ventas registradas si el cliente las autoriza. Mientras más evidencia propia tenga el cliente,
más pesa su dato frente al del sector (contracción o "shrinkage" de un modelo jerárquico).

La utilidad de cada mes se calcula sobre las ventas estacionales; los gastos fijos no cambian.
"""
from __future__ import annotations

from dataclasses import dataclass, field

import numpy as np

Z10 = 1.2816       # cuantil 10% de la normal estándar
K_CONTRACCION = 6  # evidencia equivalente del sector (en "meses de información")


@dataclass
class Evaluacion:
    ventas_mensuales_promedio: float
    costo_ventas_pct: float
    gastos_operativos: float = 0.0
    gastos_familiares: float = 0.0
    otras_cuotas: float = 0.0

    @property
    def gastos_fijos(self) -> float:
        return self.gastos_operativos + self.gastos_familiares + self.otras_cuotas


@dataclass
class Calendario:
    meses_altos: list[int] = field(default_factory=list)
    meses_bajos: list[int] = field(default_factory=list)
    pct_mes_bueno: float = 0.0          # 0.40 = vende 40% más en un mes bueno
    meses_compra: list[int] = field(default_factory=list)
    dias_cobranza: int = 0
    fechas_especiales: str | None = None
    ventas_registradas: dict[str, float] | None = None   # {"2026-01": 12000.0, ...}


def indice_del_calendario(cal: Calendario) -> tuple[np.ndarray | None, float]:
    """Índice mensual del cliente según sus respuestas y su evidencia (en meses equivalentes)."""
    evidencia = 0.0
    idx = None
    if cal.meses_altos or cal.meses_bajos:
        idx = np.ones(12)
        alto = 1 + max(cal.pct_mes_bueno, 0.15)
        bajo = max(1 - 0.6 * max(cal.pct_mes_bueno, 0.15), 0.2)
        for m in cal.meses_altos:
            idx[m - 1] = alto
        for m in cal.meses_bajos:
            idx[m - 1] = bajo
        idx = idx / idx.mean()
        evidencia += 3.0
    if cal.ventas_registradas and len(cal.ventas_registradas) >= 6:
        por_mes: dict[int, list[float]] = {}
        for clave, v in cal.ventas_registradas.items():
            m = int(str(clave)[5:7])
            por_mes.setdefault(m, []).append(float(v))
        media = np.mean([v for vs in por_mes.values() for v in vs])
        reg = np.array([np.mean(por_mes[m]) / media if m in por_mes else np.nan for m in range(1, 13)])
        if idx is not None:
            reg = np.where(np.isnan(reg), idx, reg)
        else:
            reg = np.where(np.isnan(reg), 1.0, reg)
        reg = reg / reg.mean()
        n = len(cal.ventas_registradas)
        idx = reg if idx is None else (reg * n + idx * 3.0) / (n + 3.0)
        evidencia += n
    return idx, evidencia


def nombre_fase(i: float, es_compra: bool, vecino_bajo: bool) -> str:
    if i >= 1.10:
        return "Campaña"
    if i < 0.90:
        return "Abastecimiento" if es_compra else "Valle"
    if es_compra:
        return "Abastecimiento"
    return "Repunte" if vecino_bajo else "Intermedio"


def estimar_ciclo(indice_sector: dict[int, dict], sigma_sector: float, ev: Evaluacion, cal: Calendario) -> dict:
    """Devuelve el ciclo del cliente: índice, ventas y utilidad por mes calendario en P10, P50 y P90."""
    sec = np.array([float(indice_sector[m]["indice"]) for m in range(1, 13)])
    banda = np.array([np.log(float(indice_sector[m]["banda_superior"]) / float(indice_sector[m]["indice"])) / Z10
                      for m in range(1, 13)])
    cli, evidencia = indice_del_calendario(cal)
    w = evidencia / (evidencia + K_CONTRACCION)
    idx = sec if cli is None else w * cli + (1 - w) * sec
    idx = idx / idx.mean()

    margen = 1 - ev.costo_ventas_pct
    ventas50 = ev.ventas_mensuales_promedio * idx
    # incertidumbre: la del rubro, más la de la estimación, que baja con la evidencia propia
    cv = np.sqrt(banda ** 2 + (sigma_sector * (1 - 0.5 * w)) ** 2)
    util50 = ventas50 * margen - ev.gastos_fijos
    util10 = ventas50 * np.exp(-Z10 * cv) * margen - ev.gastos_fijos
    util90 = ventas50 * np.exp(Z10 * cv) * margen - ev.gastos_fijos

    bajos = idx < 0.90
    meses = []
    for m in range(12):
        vecino_bajo = bajos[(m - 1) % 12] or bajos[(m + 1) % 12]
        meses.append({
            "mes": m + 1,
            "indice_sector": round(float(sec[m]), 4),
            "indice_cliente": None if cli is None else round(float(cli[m]), 4),
            "indice": round(float(idx[m]), 4),
            "ventas_p50": round(float(ventas50[m]), 2),
            "utilidad_p10": round(float(util10[m]), 2),
            "utilidad_p50": round(float(util50[m]), 2),
            "utilidad_p90": round(float(util90[m]), 2),
            "cv": round(float(cv[m]), 4),
            "fase": nombre_fase(float(idx[m]), (m + 1) in cal.meses_compra, bool(vecino_bajo)),
        })
    confianza = "alta" if w >= 0.6 else ("media" if w >= 0.3 else "baja")
    return {
        "meses": meses,
        "peso_cliente": round(float(w), 3),
        "evidencia_meses": round(float(evidencia), 1),
        "confianza": confianza,
        "utilidad_anual_p50": round(float(util50.sum()), 2),
        "margen": round(margen, 4),
        "gastos_fijos": round(ev.gastos_fijos, 2),
        "dias_cobranza": cal.dias_cobranza,
    }
