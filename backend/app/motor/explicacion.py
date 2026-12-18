"""Explicaciones en lenguaje simple (sin modelo de lenguaje: plantillas con cifras del motor).

El asistente nunca calcula ni inventa cifras: solo lee lo que calculó el motor.
"""
from __future__ import annotations

MESES = ["enero", "febrero", "marzo", "abril", "mayo", "junio", "julio", "agosto", "setiembre", "octubre", "noviembre", "diciembre"]


def nombre_meses(meses: list[int]) -> str:
    if len(meses) == 1:
        return MESES[meses[0] - 1]
    return f"{MESES[meses[0] - 1]} a {MESES[meses[-1] - 1]}"


def soles(x: float) -> str:
    return f"S/ {x:,.2f}"


def explicar_cuota(f, factor: float) -> str:
    periodo = nombre_meses(f.meses)
    uso = f"{f.ratio_p50:.0%}" if f.ratio_p50 is not None else "—"
    base = (f"En {periodo} la utilidad esperada es {soles(f.utilidad_esperada)} y la cuota usa {uso} de ella "
            f"(el límite del producto es {factor:.0%}).")
    if f.etapa == "Campaña":
        return f"Cuota alta porque es temporada de campaña. {base} Se aprovecha para pagar {soles(f.capital)} de capital."
    if f.etapa == "Valle":
        return (f"Cuota baja porque son meses flojos. {base} Cubre el seguro y el interés ({soles(f.seguro + f.interes)}) "
                f"y paga {soles(f.capital)} de capital.")
    if f.etapa == "Abastecimiento":
        return f"Cuota moderada porque el negocio compra mercadería en {periodo}. {base}"
    if f.etapa == "Repunte":
        return f"El negocio repunta en {periodo}, así que la cuota sube un poco. {base}"
    return f"{base} Paga {soles(f.capital)} de capital."


def resumen_alternativa(alt: dict, fija: dict, factor: float) -> str:
    ind, ind_f = alt["indicadores"], fija["indicadores"]
    sim, sim_f = alt["simulacion"]["base"], fija["simulacion"]["base"]
    return (f"La alternativa {alt['nombre'].lower()} tiene {len(alt['cuotas'])} cuotas que siguen el ciclo del negocio. "
            f"La cuota nunca usa más de {ind['ratio_max_p50']:.0%} de la utilidad esperada de su etapa (límite {factor:.0%}), "
            f"mientras que la cuota fija lo supera en {ind_f['periodos_sobre_factor']} de {len(fija['cuotas'])} meses. "
            f"En la simulación base, la probabilidad de impago es {sim['prob_impago']:.0%} frente a {sim_f['prob_impago']:.0%} con la cuota fija. "
            f"El cliente paga {soles(ind['total_interes'])} de interés en lugar de {soles(ind_f['total_interes'])}.")


def sustento(cliente: dict, alt: dict, fija: dict, ciclo: dict, factor: float, producto: str) -> dict:
    ind = alt["indicadores"]
    puntos = [
        f"Cliente: {cliente.get('nombre', '—')} · {cliente.get('negocio', '—')} ({cliente.get('sector', '')}, {cliente.get('zona', '')}).",
        f"Producto {producto}: {soles(alt['monto'])} a {alt['plazo_meses']} meses, TEA {alt['tea']:.2%}, TCEA {ind['tcea']:.2%}.",
        f"Ciclo estimado con confianza {ciclo['confianza']} (peso del dato propio del cliente: {ciclo['peso_cliente']:.0%}).",
        f"Relación Cuota/Utilidad máxima: {ind['ratio_max_p50']:.2f} en el escenario esperado y {ind['ratio_max_p10']:.2f} en el pesimista; límite {factor:.2f}.",
        f"Concentración: la mayor cuota amortiza {ind['concentracion_max']:.1%} del capital y las tres mayores {ind['concentracion_top3']:.1%}.",
        f"Capital recuperado en los primeros tres meses: {ind['capital_3_meses']:.0%} (cuota fija: {fija['indicadores']['capital_3_meses']:.0%}).",
    ]
    riesgos = [f"{v['nombre']}: impago {v['prob_impago']:.0%} con el plan frente a {fija['simulacion'][k]['prob_impago']:.0%} con la cuota fija."
               for k, v in alt["simulacion"].items()]
    return {
        "titulo": f"Sustento del cronograma por ciclo · alternativa {alt['nombre'].lower()}",
        "resumen": resumen_alternativa(alt, fija, factor),
        "puntos": puntos,
        "riesgo": riesgos,
        "reglas": [f"{'✔' if r['cumple'] else '✘'} {r['regla']}: {r['detalle']}" for r in alt["reglas"]],
        "recomendacion": ("Se recomienda aprobar el cronograma por ciclo: respeta todas las reglas de la Caja y reduce el riesgo frente a la cuota fija."
                          if alt["viable"] else "No se recomienda: el plan no cumple todas las reglas."),
    }
