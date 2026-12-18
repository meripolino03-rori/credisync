from datetime import date

from app import servicio
from app.motor.capa2 import Calendario, Evaluacion
from app.motor.pagos import calcular_cronograma, construir_periodos, tcea

DESEMBOLSO = date(2026, 12, 31)
EV = Evaluacion(3800, 0.35, 300, 170)
CAL = Calendario([1, 2, 3], [4, 5, 6, 8, 9], 0.8, [12], 0)


def test_motor_reproduce_el_ejemplo_del_informe():
    """Tabla del plan recomendado del informe (S/ 12,000, TEA 32%, base 360)."""
    per = construir_periodos(DESEMBOLSO, [[0], [1], [2], [3, 4, 5], [6], [7, 8], [9, 10], [11]])
    f = calcular_cronograma(12000, 0.32, 0.0008, per, [2300, 2350, 2250, 1500, 1420, 1420, 1800, None])
    assert [x.dias for x in f] == [31, 28, 31, 91, 31, 61, 61, 31]
    assert [x.interes for x in f][:2] == [290.34, 218.29]
    assert round(sum(x.interes for x in f), 2) == 1523.52
    assert round(sum(x.seguro for x in f), 2) == 51.63
    assert f[-1].cuota == 535.15 and f[-1].saldo_final == 0
    assert round(tcea(12000, DESEMBOLSO, f), 4) == 0.3322


def test_pendientes_no_se_suman_al_capital():
    per = construir_periodos(DESEMBOLSO, [[0], [1, 2, 3], [4]])
    f = calcular_cronograma(5000, 0.32, 0.0008, per, [1000, 50, None])
    assert f[1].capital == 0 and f[1].pendiente_interes > 0
    assert f[2].saldo_final == 0


def test_planes_cumplen_todas_las_reglas():
    r = servicio.generar_planes("UTILES", "TRU", "MYPE-MICRO", 12000, 0.32, 12, DESEMBOLSO, EV, CAL)
    assert r["apto"] and r["recomendada"] == "equilibrada"
    for clave in ("prudente", "equilibrada", "campana"):
        a = r["alternativas"][clave]
        assert a["viable"], clave
        assert all(x["cumple"] for x in a["reglas"])
        assert a["cuotas"][-1]["saldo_final"] == 0
        assert a["indicadores"]["ratio_max_p50"] <= 0.85
    fija = r["fija"]
    assert fija["indicadores"]["periodos_sobre_factor"] > 0
    assert r["alternativas"]["equilibrada"]["indicadores"]["total_interes"] < fija["indicadores"]["total_interes"]


def test_sin_plan_seguro_sugiere_monto_menor():
    r = servicio.generar_planes("UTILES", "TRU", "MYPE-MICRO", 19000, 0.32, 12, DESEMBOLSO, EV, CAL)
    assert not r["apto"]
    assert 0 < r["monto_maximo_sugerido"] < 19000
    r2 = servicio.generar_planes("UTILES", "TRU", "MYPE-MICRO", r["monto_maximo_sugerido"], 0.32, 12, DESEMBOLSO, EV, CAL)
    assert r2["apto"]


def test_plazo_de_24_meses_y_otro_rubro():
    r = servicio.generar_planes("AGROEXP", "VIR", "MYPE-MICRO", 9000, 0.34, 24, date(2027, 3, 15),
                                Evaluacion(9000, 0.55, 800, 900), Calendario([9, 10, 11], [1, 2, 3], 0.6, [6, 7], 30))
    a = r["alternativas"]["equilibrada"]
    assert a["viable"] and sum(len(g) for g in a["grupos"]) == 24


def test_plan_recomendado_no_tiene_mas_riesgo_que_la_cuota_fija():
    """El plan recomendado debe igualar o mejorar a la cuota fija en todos los escenarios de estrés,
    incluido el más difícil: la campaña llega un mes tarde y hay El Niño (julio con repunte, como en el informe)."""
    ev = Evaluacion(3800, 0.35, 300, 170, 0)
    cal = Calendario([1, 2, 3, 7], [4, 5, 6, 8, 9], 0.8, [12], 0)
    r = servicio.generar_planes("UTILES", "TRU", "MYPE-MICRO", 12000, 0.32, 12, date(2026, 12, 31), ev, cal)
    plan = r["alternativas"][r["recomendada"]]
    assert plan["peor_que_fija"] == []
    for k, e in plan["simulacion"].items():
        assert e["prob_impago"] <= r["fija"]["simulacion"][k]["prob_impago"] + 0.005, k
    assert plan["simulacion"]["campana_retrasada_nino"]["prob_impago"] < r["fija"]["simulacion"]["campana_retrasada_nino"]["prob_impago"]
