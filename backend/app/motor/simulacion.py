"""Prueba de riesgo con simulación Monte Carlo.

Genera miles de trayectorias posibles de ventas mensuales alrededor del escenario esperado
(choques log-normales con memoria de un mes) y mide, para un cronograma, la probabilidad de que
el cliente no pueda pagar alguna cuota. El cliente empieza con un pequeño colchón y guarda una parte
de lo que le sobra en cada periodo para los siguientes; el resto se va al hogar y al negocio.
"""
from __future__ import annotations

import numpy as np

ESCENARIOS = {
    "base": {"nombre": "Base", "factor_ventas": 1.0, "retraso": 0, "nino": False, "sigma_x": 1.0},
    "ventas_menos_30": {"nombre": "Ventas caen 30%", "factor_ventas": 0.70, "retraso": 0, "nino": False, "sigma_x": 1.0},
    "campana_retrasada_nino": {"nombre": "Campaña retrasada 1 mes + El Niño", "factor_ventas": 1.0, "retraso": 1, "nino": True, "sigma_x": 1.2},
    "choque_socioeconomico": {"nombre": "Choque socioeconómico", "factor_ventas": 0.85, "retraso": 0, "nino": False, "sigma_x": 1.5},
}
AHORRO = 0.35        # parte del excedente de cada periodo que el cliente guarda para pagar después
COLCHON = 0.5        # ahorro inicial del cliente, en meses de utilidad promedio
RHO = 0.5            # memoria de los choques mensuales
PERDIDA_SI_IMPAGO = 0.55


def simular(meses: list[dict], margen: float, gastos_fijos: float, grupos: list[list[int]], cuotas: list[float],
            saldos: list[float], factor: float, ventas_previo: float | None = None, n: int = 2000, semilla: int = 2026) -> dict:
    rng = np.random.default_rng(semilla)
    T = len(meses)
    ventas50 = np.array([m["ventas_p50"] for m in meses])
    cv = np.array([m["cv"] for m in meses])
    fase_campana = np.array([m["fase"] == "Campaña" for m in meses])
    resultados = {}
    for clave, esc in ESCENARIOS.items():
        base = ventas50 * esc["factor_ventas"]
        if esc["retraso"]:
            previo = (ventas_previo if ventas_previo is not None else base[-1]) * esc["factor_ventas"]
            base = np.concatenate([[previo], base[:-1]])           # la campaña llega un mes tarde
        if esc["nino"]:
            base = np.where(fase_campana, base * 0.85, base * 0.95)
        sig = cv * esc["sigma_x"]
        eps = np.zeros((n, T))
        e = rng.standard_normal((n, T))
        eps[:, 0] = e[:, 0]
        for t in range(1, T):
            eps[:, t] = RHO * eps[:, t - 1] + np.sqrt(1 - RHO ** 2) * e[:, t]
        ventas = base * np.exp(sig * eps - sig ** 2 / 2)
        util = ventas * margen - gastos_fijos
        caja = np.full(n, COLCHON * max(float((ventas50 * margen - gastos_fijos).mean()), 0.0))
        deficit = np.zeros(n)
        impago = np.zeros(n, dtype=bool)
        perdida = np.zeros(n)
        for g, c, saldo in zip(grupos, cuotas, saldos):
            ingreso = util[:, g].sum(axis=1)
            sobra = np.maximum(ingreso - c, 0)
            necesita = np.maximum(c - ingreso, 0)
            usa_ahorro = np.minimum(necesita, caja)
            falta = necesita - usa_ahorro
            caja = caja - usa_ahorro + AHORRO * sobra
            nuevo_impago = (falta > 0.01) & ~impago
            perdida[nuevo_impago] = saldo * PERDIDA_SI_IMPAGO
            impago |= falta > 0.01
            deficit += falta
        u_esc = [float((base[g] * margen - gastos_fijos).sum()) for g in grupos]
        sobre = sum(1 for c, u in zip(cuotas, u_esc) if u <= 0 or c / u > factor + 1e-9)
        resultados[clave] = {
            "nombre": esc["nombre"],
            "periodos_sobre_factor": sobre,
            "periodos": len(grupos),
            "deficit_promedio": round(float(deficit.mean()), 2),
            "prob_impago": round(float(impago.mean()), 4),
            "perdida_esperada": round(float(perdida.mean()), 2),
        }
    return resultados
