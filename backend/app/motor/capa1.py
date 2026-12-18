"""Capa 1 · Patrón estacional del sector y la zona.

A partir de una serie mensual de ventas del rubro en la zona (fuentes públicas o sintéticas),
separa tendencia, estacionalidad y residuo con STL (Cleveland et al., 1990) en escala
logarítmica y devuelve un índice por mes con promedio 1.0 y una banda de variación.
"""
from __future__ import annotations

import numpy as np
from statsmodels.tsa.seasonal import STL


def indices_desde_serie(valores: list[float], mes_inicial: int = 1) -> list[dict]:
    """valores: serie mensual (al menos 3 años). mes_inicial: mes calendario del primer dato."""
    y = np.log(np.asarray(valores, dtype=float))
    if len(y) < 36:
        raise ValueError("Se necesitan al menos 36 meses de historia para estimar la estacionalidad")
    res = STL(y, period=12, robust=True).fit()
    meses = [((mes_inicial - 1 + i) % 12) + 1 for i in range(len(y))]
    estacional = {m: [] for m in range(1, 13)}
    residuo = {m: [] for m in range(1, 13)}
    for m, s, r in zip(meses, res.seasonal, res.resid):
        estacional[m].append(s)
        residuo[m].append(r)
    crudo = np.array([np.exp(np.mean(estacional[m])) for m in range(1, 13)])
    crudo = crudo / crudo.mean()                      # promedio anual = 1.0
    salida = []
    for m in range(1, 13):
        sd = float(np.std(residuo[m])) if len(residuo[m]) > 1 else 0.1
        salida.append({
            "mes": m,
            "indice": round(float(crudo[m - 1]), 4),
            "banda_inferior": round(float(crudo[m - 1] * np.exp(-1.2816 * sd)), 4),
            "banda_superior": round(float(crudo[m - 1] * np.exp(1.2816 * sd)), 4),
        })
    return salida


def indice_por_mes(indices: list[dict]) -> dict[int, dict]:
    return {int(x["mes"]): x for x in indices}
