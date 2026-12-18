from fastapi.testclient import TestClient

from app.main import app

c = TestClient(app)
BASE = {"sector": "UTILES", "zona": "TRU",
        "evaluacion": {"ventas_mensuales_promedio": 3800, "costo_ventas_pct": 0.35, "gastos_operativos": 300, "gastos_familiares": 170},
        "calendario": {"meses_altos": [1, 2, 3], "meses_bajos": [4, 5, 6, 8, 9], "pct_mes_bueno": 0.8, "meses_compra": [12]}}
PLAN = {**BASE, "producto": "MYPE-MICRO", "monto": 12000, "tea": 0.32, "plazo_meses": 12, "fecha_desembolso": "2026-12-31"}


def test_salud_y_catalogos():
    assert c.get("/salud").json()["estado"] == "ok"
    cat = c.get("/catalogos").json()
    assert {"productos", "sectores", "zonas"} <= cat.keys()


def test_ciclo():
    r = c.post("/ciclo", json=BASE).json()
    assert len(r["meses"]) == 12 and r["confianza"] in ("baja", "media", "alta")


def test_plan_validar_y_sustento():
    r = c.post("/plan", json=PLAN)
    assert r.status_code == 200
    plan = r.json()
    eq = plan["alternativas"]["equilibrada"]
    cuotas = [q["cuota"] for q in eq["cuotas"]]
    cuotas[3] = 300                                   # el asesor baja una cuota de valle
    v = c.post("/validar", json={**PLAN, "grupos": eq["grupos"], "cuotas": cuotas[:-1] + [None]}).json()
    assert v["sugerencias"], "debe sugerir una corrección"
    s = c.post("/sustento", json={"cliente": {"nombre": "Rosa", "negocio": "Librería"}, "plan": eq, "fija": plan["fija"],
                                  "ciclo": plan["ciclo"], "factor": 0.85, "producto": "Micro Empresa"}).json()
    assert s["titulo"] and s["puntos"]


def test_errores():
    assert c.post("/plan", json={**PLAN, "plazo_meses": 48}).status_code == 422
    assert c.post("/plan", json={**PLAN, "producto": "NO-EXISTE"}).status_code == 404
    assert c.post("/ciclo", json={**BASE, "calendario": {"meses_altos": [13]}}).status_code == 422
