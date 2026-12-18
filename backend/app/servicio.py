"""Orquesta las capas del motor para producir el plan recomendado, sus variantes y la cuota fija."""
from __future__ import annotations

from datetime import date

from . import datos
from .motor import capa3
from .motor.capa2 import Calendario, Evaluacion, estimar_ciclo
from .motor.explicacion import explicar_cuota, resumen_alternativa, sustento
from .motor.pagos import FilaCronograma, calcular_cronograma, construir_periodos, cuota_fija, tcea
from .motor.simulacion import simular


def calcular_ciclo(sector_codigo: str, zona_codigo: str, ev: Evaluacion, cal: Calendario) -> dict:
    sec = datos.sector(sector_codigo)
    ciclo = estimar_ciclo(datos.indice(sector_codigo, zona_codigo), float(sec["sigma"]), ev, cal)
    ciclo["sector"] = sec["nombre"]
    ciclo["zona"] = datos.zona(zona_codigo)["nombre"]
    return ciclo


def indicadores(filas: list[FilaCronograma], monto: float, fecha: date, factor: float, base: int) -> dict:
    caps = sorted((f.capital for f in filas), reverse=True)
    tres_meses = sum(f.capital for f in filas if (f.fecha_vencimiento - fecha).days <= 92)
    return {
        "total_interes": round(sum(f.interes for f in filas), 2),
        "total_seguro": round(sum(f.seguro for f in filas), 2),
        "total_pagar": round(sum(f.cuota for f in filas), 2),
        "tcea": tcea(monto, fecha, filas, base),
        "ratio_max_p50": max((f.ratio_p50 if f.ratio_p50 is not None else 99) for f in filas),
        "ratio_max_p10": max((f.ratio_p10 if f.ratio_p10 is not None else 99) for f in filas),
        "periodos_sobre_factor": sum(1 for f in filas if f.ratio_p50 is None or f.ratio_p50 > factor + 1e-6),
        "periodos_sobre_utilidad": sum(1 for f in filas if f.ratio_p50 is None or f.ratio_p50 > 1 + 1e-6),
        "concentracion_max": round(caps[0] / monto, 4),
        "concentracion_top3": round(sum(caps[:3]) / monto, 4),
        "capital_3_meses": round(tres_meses / monto, 4),
    }


def _explicar_fija(f, factor: float) -> str:
    """La cuota fija no sigue el ciclo: se explica cuánto pesa en cada mes."""
    r = f.ratio_p50
    if r is None or r > 1:
        return "No le alcanza: tendría que usar ahorros o atrasarse"
    if r > factor:
        return f"Pasa el límite: usa {r:.0%} de lo que le queda"
    if r < 0.4:
        return f"En campaña le sobra: usa solo {r:.0%}"
    return f"Le alcanza: usa {r:.0%} de lo que le queda"


def _empaquetar(nombre_clave: str, nombre: str, filas, reglas, u50, u10, grupos, meses, ciclo, monto, tea, plazo, fecha, factor, base) -> dict:
    capa3.anotar(filas, u50, u10)
    for f in filas:
        f.explicacion = explicar_cuota(f, factor) if nombre_clave != "fija" else _explicar_fija(f, factor)
    previo = {m["mes"]: m for m in ciclo["meses"]}[fecha.month]["ventas_p50"]
    sim = simular(meses, ciclo["margen"], ciclo["gastos_fijos"], grupos, [f.cuota for f in filas],
                  [f.saldo_inicial for f in filas], factor, ventas_previo=previo)
    return {
        "alternativa": nombre_clave, "nombre": nombre, "viable": all(r["cumple"] for r in reglas) if reglas else True,
        "monto": monto, "tea": tea, "plazo_meses": plazo, "fecha_desembolso": fecha.isoformat(),
        "grupos": grupos, "cuotas": [f.a_dict() for f in filas], "reglas": reglas,
        "indicadores": indicadores(filas, monto, fecha, factor, base), "simulacion": sim,
    }


def generar_planes(sector_codigo: str, zona_codigo: str, producto_codigo: str, monto: float, tea: float, plazo: int,
                   fecha: date, ev: Evaluacion, cal: Calendario, factor_asesor: float | None = None) -> dict:
    prod = datos.producto(producto_codigo)
    factor = min(factor_asesor or prod.factor_cuota_utilidad, prod.factor_cuota_utilidad)
    ciclo = calcular_ciclo(sector_codigo, zona_codigo, ev, cal)
    meses = capa3.meses_del_plazo(fecha, plazo, ciclo)

    # Referencia: cuota fija mensual (cronograma actual)
    grupos_f = [[o] for o in range(plazo)]
    periodos_f = construir_periodos(fecha, grupos_f, [m["fase"] for m in meses])
    filas_f = cuota_fija(monto, tea, prod.seguro_mensual, periodos_f, prod.base_dias)
    u50_f, u10_f = capa3.utilidades_por_periodo(meses, grupos_f)
    capa3.anotar(filas_f, u50_f, u10_f)
    fija = _empaquetar("fija", "Cuota fija (actual)", filas_f, capa3.validar_reglas(filas_f, monto, prod, factor, plazo),
                       u50_f, u10_f, grupos_f, meses, ciclo, monto, tea, plazo, fecha, factor, prod.base_dias)

    alternativas = {}
    for clave in ("prudente", "equilibrada", "campana"):
        r = capa3.generar_alternativa(clave, monto, tea, plazo, fecha, ciclo, prod, factor,
                                      referencia=fija["simulacion"])
        if not r.get("filas"):
            alternativas[clave] = {"alternativa": clave, "nombre": r["nombre"], "viable": False, "motivo": r["motivo"]}
            continue
        alternativas[clave] = _empaquetar(clave, r["nombre"], r["filas"], r["reglas"], r["u50"], r["u10"], r["grupos"],
                                          meses, ciclo, monto, tea, plazo, fecha, factor, prod.base_dias)
        alternativas[clave]["proteccion_estres"] = r.get("proteccion_estres")
    for a in alternativas.values():
        if a["viable"]:
            a["resumen"] = resumen_alternativa(a, fija, factor)
            # escenarios en los que esta alternativa tiene más riesgo que la cuota fija (se muestran, no se ocultan)
            a["peor_que_fija"] = [e["nombre"] for k, e in a["simulacion"].items()
                                  if e["prob_impago"] > fija["simulacion"][k]["prob_impago"] + 0.005]

    viables = [k for k in ("equilibrada", "prudente", "campana") if alternativas[k]["viable"]]
    # se recomienda la primera alternativa que no tenga más riesgo que la cuota fija en ningún escenario
    seguras = [k for k in viables if not alternativas[k]["peor_que_fija"]]
    viables = seguras + [k for k in viables if k not in seguras]
    respuesta = {
        "producto": {"codigo": prod.codigo, "nombre": prod.nombre, "factor": factor, "seguro_mensual": prod.seguro_mensual,
                     "base_dias": prod.base_dias, "tope_capital_cuota": prod.tope_capital_cuota, "tope_capital_top3": prod.tope_capital_top3},
        "ciclo": ciclo, "alternativas": alternativas, "fija": fija,
        "recomendada": viables[0] if viables else None, "apto": bool(viables),
    }
    if not viables:
        maximo = capa3.monto_maximo_viable(monto, tea, plazo, fecha, ciclo, prod, factor)
        respuesta["monto_maximo_sugerido"] = maximo
        respuesta["mensaje"] = (f"No existe un cronograma seguro para S/ {monto:,.2f}. Con este ciclo y plazo, el monto máximo que cumple "
                                f"todas las reglas es S/ {maximo:,.2f}. También puedes ampliar el plazo o marcar al cliente como no apto "
                                f"para un cronograma flexible.")
    return respuesta


def validar_ajuste(sector_codigo: str, zona_codigo: str, producto_codigo: str, monto: float, tea: float, plazo: int, fecha: date,
                   ev: Evaluacion, cal: Calendario, grupos: list[list[int]], cuotas: list[float | None], factor_asesor: float | None = None) -> dict:
    """Pantalla 3: recalcula un cronograma ajustado a mano, revisa las reglas y sugiere correcciones."""
    prod = datos.producto(producto_codigo)
    factor = min(factor_asesor or prod.factor_cuota_utilidad, prod.factor_cuota_utilidad)
    ciclo = calcular_ciclo(sector_codigo, zona_codigo, ev, cal)
    meses = capa3.meses_del_plazo(fecha, plazo, ciclo)
    periodos = construir_periodos(fecha, grupos, [meses[g[0]]["fase"] if len(g) == 1 else "Valle" for g in grupos])
    filas = calcular_cronograma(monto, tea, prod.seguro_mensual, periodos, cuotas, prod.base_dias)
    u50, u10 = capa3.utilidades_por_periodo(meses, grupos)
    capa3.anotar(filas, u50, u10)
    reglas = capa3.validar_reglas(filas, monto, prod, factor, plazo)
    plan = _empaquetar("ajustada", "Ajustada por el asesor", filas, reglas, u50, u10, grupos, meses, ciclo, monto, tea, plazo, fecha, factor, prod.base_dias)
    sugerencias = []
    for f in filas:
        if f.pendiente_seguro > 0 or f.pendiente_interes > 0:
            minimo = f.seguro + f.interes
            sugerencias.append(f"La cuota {f.numero} deja S/ {f.pendiente_seguro + f.pendiente_interes:,.2f} de pendiente. "
                               f"Súbela a S/ {minimo:,.2f} o más para cubrir el seguro y el interés.")
        if f.ratio_p50 is not None and f.ratio_p50 > factor + 1e-6 and f.utilidad_esperada:
            sugerencias.append(f"La cuota {f.numero} usa {f.ratio_p50:.0%} de la utilidad de su etapa. Bájala a S/ {factor * f.utilidad_esperada:,.2f} "
                               f"o menos y mueve ese capital a una cuota de campaña.")
    plan["sugerencias"] = sugerencias
    return plan


def armar_sustento(cliente: dict, plan: dict, fija: dict, ciclo: dict, factor: float, producto: str) -> dict:
    return sustento(cliente, plan, fija, ciclo, factor, producto)
