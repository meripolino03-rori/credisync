"""Capa 3 · Cronograma óptimo que sigue el ciclo del cliente.

1. Agrupa los meses del plazo en periodos de pago según las fases del ciclo
   (cada mes de campaña es un periodo; los meses de valle se juntan).
2. Resuelve un problema de programación lineal con OR-Tools (GLOP) que decide cuánto
   capital se paga en cada periodo. Como el interés depende linealmente del saldo, todas
   las reglas de la Caja se pueden escribir como restricciones lineales.
3. Redondea las cuotas, recalcula el cronograma exacto con el motor de pagos y revisa las reglas.
Si no existe un plan que cumpla todo, no se propone ninguno y se sugiere un monto menor.
"""
from __future__ import annotations

import math
from dataclasses import dataclass
from datetime import date

from ortools.linear_solver import pywraplp

from .pagos import FilaCronograma, Periodo, calcular_cronograma, construir_periodos, mes_siguiente, tasa_periodo, r2


@dataclass
class Producto:
    codigo: str
    nombre: str
    factor_cuota_utilidad: float
    plazo_min_meses: int = 6
    plazo_max_meses: int = 36
    monto_min: float = 500
    monto_max: float = 150000
    tea_referencial: float = 0.32
    seguro_mensual: float = 0.0008
    base_dias: int = 360
    max_meses_gracia: int = 0
    tope_capital_cuota: float = 0.20
    tope_capital_top3: float = 0.55
    max_meses_valle: int = 3


ALTERNATIVAS = {
    "prudente":    {"nombre": "Prudente", "holgura": 0.85, "capital_minimo": 0.05, "max_valle": 2, "objetivo": "equilibrar", "p10": "factor", "robusto": True},
    "equilibrada": {"nombre": "Equilibrada", "holgura": 1.00, "capital_minimo": 0.0, "max_valle": None, "objetivo": "equilibrar", "robusto": True},
    "campana":     {"nombre": "Por campaña", "holgura": 1.00, "capital_minimo": 0.0, "max_valle": 6, "objetivo": "pagar_antes"},
}


def meses_del_plazo(fecha_desembolso: date, plazo: int, ciclo: dict) -> list[dict]:
    """Para cada mes del plazo devuelve su mes calendario, utilidad y fase."""
    por_mes = {m["mes"]: m for m in ciclo["meses"]}
    salida = []
    for o in range(plazo):
        mes = mes_siguiente(fecha_desembolso, o + 1)[1]
        salida.append({"offset": o, **por_mes[mes]})
    return salida


def _partir(bloque: list[int], maximo: int) -> list[list[int]]:
    if not bloque:
        return []
    n = math.ceil(len(bloque) / maximo)
    tam = [len(bloque) // n + (1 if i < len(bloque) % n else 0) for i in range(n)]
    out, i = [], 0
    for t in tam:
        out.append(bloque[i:i + t]); i += t
    return out


def agrupar_periodos(meses: list[dict], max_valle: int) -> tuple[list[list[int]], list[str]]:
    grupos, etapas, bloque = [], [], []
    for m in meses:
        if m["fase"] == "Valle":
            bloque.append(m["offset"])
            continue
        for g in _partir(bloque, max_valle):
            grupos.append(g); etapas.append("Valle")
        bloque = []
        grupos.append([m["offset"]]); etapas.append(m["fase"])
    for g in _partir(bloque, max_valle):
        grupos.append(g); etapas.append("Valle")
    return grupos, etapas


def _resolver_lp(monto: float, tea: float, prod: Producto, periodos: list[Periodo], u50: list[float], u10: list[float],
                 factor: float, cfg: dict, u_ret: list[float] | None = None, tope_estres: list[float | None] | None = None) -> list[float] | None:
    """Devuelve el capital óptimo de cada periodo o None si no hay solución que cumpla las reglas."""
    P = len(periodos)
    if any(u <= 0 for u in u50) or any(u <= 0 for u in u10):
        return None
    tasas = [tasa_periodo(tea, p.dias, prod.base_dias) + prod.seguro_mensual * p.dias / 30 for p in periodos]

    def modelo(fijar_u: float | None):
        s = pywraplp.Solver.CreateSolver("GLOP")
        kmin = max(cfg["capital_minimo"], cfg.get("capital_base", 0.005)) * monto
        k = [s.NumVar(kmin if i < P - 1 else 0.0, prod.tope_capital_cuota * monto, f"k{i}") for i in range(P)]
        u = s.NumVar(0.0, 1.0, "u")
        t = s.NumVar(0.0, monto, "t")
        z = [s.NumVar(0.0, monto, f"z{i}") for i in range(P)]
        s.Add(sum(k) == monto)
        saldo = []
        acumulado = 0
        for i in range(P):
            saldo.append(monto - acumulado)
            acumulado = acumulado + k[i]
        costos = []
        for i in range(P):
            cuota = saldo[i] * tasas[i] + k[i]
            costos.append(saldo[i] * tasas[i])
            s.Add(cuota <= factor * cfg["holgura"] * u50[i])      # capacidad de pago por etapa (P50)
            s.Add(cuota <= (factor if cfg.get("p10") == "factor" else MARGEN_P10) * u10[i])   # escenario pesimista
            if cfg.get("robusto") and u_ret is not None:
                s.Add(cuota <= u_ret[i])        # si la campaña se atrasa un mes, la cuota sigue siendo pagable (con el colchón)
            if tope_estres is not None and tope_estres[i] is not None:
                s.Add(cuota <= tope_estres[i])  # tope adicional que protege el peor escenario (campaña tarde + El Niño)
            if cfg["objetivo"] == "equilibrar":
                s.Add(cuota <= u * u50[i])
            s.Add(z[i] >= k[i] - t)
        s.Add(3 * t + sum(z) <= prod.tope_capital_top3 * monto)   # concentración en las 3 mayores
        return s, k, u, costos, saldo

    if cfg["objetivo"] == "equilibrar":
        s, k, u, costos, _ = modelo(None)
        s.Minimize(u)
        if s.Solve() != pywraplp.Solver.OPTIMAL:
            return None
        u_opt = u.solution_value()
        s2, k2, u2, costos2, _ = modelo(None)
        s2.Add(u2 <= u_opt * (1 + 1e-6) + 1e-9)
        s2.Minimize(sum(costos2))
        if s2.Solve() != pywraplp.Solver.OPTIMAL:
            return None
        kk = [v.solution_value() for v in k2]
    else:
        s, k, u, costos, _ = modelo(None)
        s.Minimize(sum(costos))
        if s.Solve() != pywraplp.Solver.OPTIMAL:
            return None
        kk = [v.solution_value() for v in k]
    return kk


def cuotas_redondeadas(capitales: list[float], monto: float, tea: float, prod: Producto, periodos: list[Periodo], paso: float) -> list[float | None]:
    """Convierte el capital óptimo en cuotas "redondas" sin dejar pendientes: cada cuota cubre al menos
    el seguro y el interés de su periodo. La última cuota (None) cierra el saldo."""
    saldo = r2(monto)
    cuotas: list[float | None] = []
    for i, p in enumerate(periodos[:-1]):
        seguro = r2(saldo * prod.seguro_mensual * p.dias / 30)
        interes = r2(saldo * tasa_periodo(tea, p.dias, prod.base_dias))
        objetivo = seguro + interes + capitales[i]
        c = math.floor(objetivo / paso) * paso if objetivo >= 200 else objetivo
        c = r2(max(c, seguro + interes))
        cuotas.append(c)
        saldo = r2(saldo - min(c - seguro - interes, saldo))
    cuotas.append(None)
    return cuotas


def anotar(filas: list[FilaCronograma], u50: list[float], u10: list[float]) -> None:
    for f, a, b in zip(filas, u50, u10):
        f.utilidad_esperada = r2(a)
        f.utilidad_p10 = r2(b)
        f.ratio_p50 = round(f.cuota / a, 3) if a > 0 else None
        f.ratio_p10 = round(f.cuota / b, 3) if b > 0 else None


def validar_reglas(filas: list[FilaCronograma], monto: float, prod: Producto, factor: float, plazo: int) -> list[dict]:
    caps = [f.capital for f in filas]
    top3 = sum(sorted(caps, reverse=True)[:3])
    sobre_factor = [f.numero for f in filas if f.ratio_p50 is None or f.ratio_p50 > factor + 1e-6]
    sobre_p10 = [f.numero for f in filas if f.ratio_p10 is None or f.ratio_p10 > 1 + 1e-6]
    con_pendiente = [f.numero for f in filas if f.pendiente_seguro > 0 or f.pendiente_interes > 0]
    return [
        {"regla": "Misma TEA y mismo seguro de inicio a fin", "cumple": True, "detalle": "El motor usa una sola TEA y una sola tasa de seguro."},
        {"regla": f"Cuota ≤ {factor:.2f} × utilidad esperada en cada etapa", "cumple": not sobre_factor,
         "detalle": "Cumple en todas las etapas." if not sobre_factor else f"Se excede en la(s) cuota(s) {', '.join(map(str, sobre_factor))}."},
        {"regla": "En el escenario pesimista (P10) la cuota no supera la utilidad", "cumple": not sobre_p10,
         "detalle": "Cumple en todas las etapas." if not sobre_p10 else f"Se excede en la(s) cuota(s) {', '.join(map(str, sobre_p10))}."},
        {"regla": "Sin pendientes de seguro o interés (anti bola de nieve)", "cumple": not con_pendiente,
         "detalle": "Ninguna cuota deja pendientes." if not con_pendiente else f"Quedan pendientes después de la(s) cuota(s) {', '.join(map(str, con_pendiente))}."},
        {"regla": f"Ninguna cuota amortiza más de {prod.tope_capital_cuota:.0%} del capital", "cumple": max(caps) <= prod.tope_capital_cuota * monto + 0.01,
         "detalle": f"Mayor amortización: {max(caps) / monto:.1%} del capital."},
        {"regla": f"Las 3 mayores amortizaciones no superan {prod.tope_capital_top3:.0%}", "cumple": top3 <= prod.tope_capital_top3 * monto + 0.01,
         "detalle": f"Las 3 mayores suman {top3 / monto:.1%} del capital."},
        {"regla": "El saldo termina en cero", "cumple": abs(filas[-1].saldo_final) < 0.005, "detalle": f"Saldo final: S/ {filas[-1].saldo_final:,.2f}."},
        {"regla": f"Plazo entre {prod.plazo_min_meses} y {prod.plazo_max_meses} meses", "cumple": prod.plazo_min_meses <= plazo <= prod.plazo_max_meses,
         "detalle": f"Plazo solicitado: {plazo} meses."},
    ]


MARGEN_P10 = 0.95     # en el escenario pesimista la cuota deja al menos 5% de la utilidad
COLCHON_MESES = 0.5   # ahorro inicial supuesto del cliente, en meses de utilidad promedio (igual que en la simulación)


def utilidad_con_retraso(meses: list[dict], grupos: list[list[int]], ciclo: dict, fecha: date) -> list[float]:
    """Capacidad de pago de cada periodo si la campaña llegara un mes tarde, en el escenario pesimista (P10):
    cada mes recibe la utilidad del mes anterior, más el pequeño colchón de ahorro del cliente."""
    previo = {m["mes"]: m for m in ciclo["meses"]}[fecha.month]["utilidad_p10"]
    serie = [previo] + [m["utilidad_p10"] for m in meses]
    colchon = COLCHON_MESES * max(ciclo["utilidad_anual_p50"] / 12, 0.0)
    return [sum(serie[o] for o in g) + colchon for g in grupos]


def utilidad_en_estres(meses: list[dict], grupos: list[list[int]], ciclo: dict, fecha: date) -> tuple[list[float], float]:
    """Utilidad esperada de cada periodo en el peor escenario probado (la campaña llega un mes tarde y hay
    El Niño), con los mismos supuestos de la simulación. Devuelve también el colchón de ahorro del cliente."""
    from .simulacion import COLCHON
    por_mes = {m["mes"]: m for m in ciclo["meses"]}
    ventas = [por_mes[fecha.month]["ventas_p50"]] + [m["ventas_p50"] for m in meses]   # cada mes recibe las ventas del anterior
    salida = [sum(ventas[o] * (0.85 if meses[o]["fase"] == "Campaña" else 0.95) * ciclo["margen"] - ciclo["gastos_fijos"] for o in g)
              for g in grupos]
    colchon = COLCHON * max(sum(m["ventas_p50"] * ciclo["margen"] - ciclo["gastos_fijos"] for m in ciclo["meses"]) / 12, 0.0)
    return salida, colchon


# Niveles de protección que se prueban: en el primer periodo que depende de que la campaña llegue a tiempo,
# la cuota no puede superar alfa × (utilidad del periodo si la campaña llega tarde con El Niño) + la mitad del colchón.
ALFAS_ESTRES = (1.2, 1.0, 0.9, 0.8, 0.7, 0.6, 0.5, 0.4, 0.3)


def utilidades_por_periodo(meses: list[dict], grupos: list[list[int]]) -> tuple[list[float], list[float]]:
    u50 = [sum(meses[o]["utilidad_p50"] for o in g) for g in grupos]
    u10 = [sum(meses[o]["utilidad_p10"] for o in g) for g in grupos]
    return u50, u10


def generar_alternativa(clave: str, monto: float, tea: float, plazo: int, fecha: date, ciclo: dict,
                        prod: Producto, factor: float, referencia: dict[str, dict] | None = None) -> dict:
    """referencia: impago y pérdida esperada de la cuota fija en cada escenario. El plan debe igualarlos o mejorarlos."""
    cfg = ALTERNATIVAS[clave]
    meses = meses_del_plazo(fecha, plazo, ciclo)
    grupos, etapas = agrupar_periodos(meses, cfg["max_valle"] or prod.max_meses_valle)
    periodos = construir_periodos(fecha, grupos, etapas)
    u50, u10 = utilidades_por_periodo(meses, grupos)
    u_ret = utilidad_con_retraso(meses, grupos, ciclo, fecha)

    def construir(continuas: list[float]):
        mejor = None
        for paso in (10, 1, 0.01):
            filas = calcular_cronograma(monto, tea, prod.seguro_mensual, periodos,
                                        cuotas_redondeadas(continuas, monto, tea, prod, periodos, paso), prod.base_dias)
            anotar(filas, u50, u10)
            reglas = validar_reglas(filas, monto, prod, factor, plazo)
            if all(r["cumple"] for r in reglas):
                return filas, reglas
            mejor = mejor or (filas, reglas)
        return mejor

    continuas = _resolver_lp(monto, tea, prod, periodos, u50, u10, factor, cfg, u_ret)
    if continuas is None and cfg.get("robusto"):
        cfg = {**cfg, "robusto": False}            # si no se puede blindar contra el retraso, al menos cumple las reglas
        continuas = _resolver_lp(monto, tea, prod, periodos, u50, u10, factor, cfg, u_ret)
    if continuas is None:
        cfg = {**cfg, "capital_minimo": 0.0, "capital_base": 0.0}
        continuas = _resolver_lp(monto, tea, prod, periodos, u50, u10, factor, cfg, u_ret)
    if continuas is None:
        return {"alternativa": clave, "nombre": ALTERNATIVAS[clave]["nombre"], "viable": False,
                "motivo": "No existe un cronograma que cumpla todas las reglas con este monto y plazo."}
    filas, reglas = construir(continuas)
    proteccion = None

    if all(r["cumple"] for r in reglas):
        # Búsqueda guiada por la simulación: entre los planes que cumplen todas las reglas, elige el que
        # menos riesgo tiene en el conjunto de escenarios (base, ventas −30 %, campaña tarde + El Niño, choque).
        from .simulacion import simular
        u_est, colchon = utilidad_en_estres(meses, grupos, ciclo, fecha)
        previo = {m["mes"]: m for m in ciclo["meses"]}[fecha.month]["ventas_p50"]

        def riesgo(fs):
            sim = simular(meses, ciclo["margen"], ciclo["gastos_fijos"], grupos, [f.cuota for f in fs],
                          [f.saldo_inicial for f in fs], factor, ventas_previo=previo)
            ref = referencia or {}
            exceso = sum(max(0.0, e["prob_impago"] - ref.get(k, {}).get("prob_impago", 1.0))
                         + max(0.0, e["perdida_esperada"] - ref.get(k, {}).get("perdida_esperada", monto)) / monto
                         for k, e in sim.items())
            return (round(exceso, 4), round(sum(e["prob_impago"] for e in sim.values()), 4))

        puntaje = riesgo(filas)
        for alfa in ALFAS_ESTRES:
            # solo se limita el primer periodo que depende de que la campaña llegue a tiempo: ahí el cliente
            # todavía no tiene ahorros de la campaña y es donde se concentra el riesgo de impago
            tope = [None] * len(u_est)
            expuestos = [i for i, (u, b) in enumerate(zip(u_est, u50)) if u < 0.9 * b]
            if not expuestos:
                break
            tope[expuestos[0]] = max(alfa * u_est[expuestos[0]], 0.0) + 0.5 * colchon
            c2 = _resolver_lp(monto, tea, prod, periodos, u50, u10, factor, cfg, u_ret, tope)
            if c2 is None and cfg.get("p10") == "factor":
                # la variante prudente puede ceder un poco de margen en el escenario pesimista normal
                # para protegerse del peor escenario (campaña tarde + El Niño)
                c2 = _resolver_lp(monto, tea, prod, periodos, u50, u10, factor, {**cfg, "p10": None}, u_ret, tope)
            if c2 is None:
                break                                   # con un tope más bajo tampoco habrá solución
            f2, r2_ = construir(c2)
            if not all(r["cumple"] for r in r2_):
                continue
            p2 = riesgo(f2)
            if p2 < puntaje:
                filas, reglas, puntaje, proteccion = f2, r2_, p2, alfa

    return {"alternativa": clave, "nombre": ALTERNATIVAS[clave]["nombre"], "viable": all(r["cumple"] for r in reglas),
            "blindado_retraso": bool(cfg.get("robusto")), "proteccion_estres": proteccion,
            "filas": filas, "reglas": reglas, "u50": u50, "u10": u10, "grupos": grupos, "periodos": periodos}


def monto_maximo_viable(monto: float, tea: float, plazo: int, fecha: date, ciclo: dict, prod: Producto, factor: float) -> float:
    meses = meses_del_plazo(fecha, plazo, ciclo)
    grupos, etapas = agrupar_periodos(meses, prod.max_meses_valle)
    periodos = construir_periodos(fecha, grupos, etapas)
    u50, u10 = utilidades_por_periodo(meses, grupos)
    lo, hi = 0.0, monto
    for _ in range(25):
        mid = (lo + hi) / 2
        if _resolver_lp(mid, tea, prod, periodos, u50, u10, factor, ALTERNATIVAS["equilibrada"]) is not None:
            lo = mid
        else:
            hi = mid
    return math.floor(lo / 100) * 100
