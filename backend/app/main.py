"""API de CrediSync (FastAPI).

Servicios:
  GET  /salud               estado del servicio y origen de los catálogos
  GET  /catalogos           productos, sectores y zonas
  POST /ciclo               capas 1 y 2: ciclo del cliente (P10, P50, P90)
  POST /plan                capas 1 a 3 + Monte Carlo: plan recomendado, dos variantes y la cuota fija
  POST /validar             pantalla 3: revisa un cronograma ajustado a mano
  POST /sustento            pantalla 4: informe de una página para el comité
  POST /admin/recalcular-indices   recalcula los índices STL en Supabase (requiere clave de administración)
"""
from __future__ import annotations

import os
from datetime import date

from dotenv import load_dotenv
from fastapi import FastAPI, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

load_dotenv()  # lee backend/.env si existe

from . import datos, servicio  # noqa: E402
from .motor.capa2 import Calendario, Evaluacion  # noqa: E402

app = FastAPI(title="CrediSync API", version="1.0.0",
              description="Motor de cronogramas por ciclo para créditos MYPE (proyecto académico, datos sintéticos).")
origenes = [o.strip() for o in os.getenv("CORS_ORIGINS", "http://localhost:5173").split(",") if o.strip()]
# En desarrollo se acepta cualquier puerto de localhost o 127.0.0.1 (Vite a veces usa 5174, 5175…)
app.add_middleware(CORSMiddleware, allow_origins=origenes, allow_origin_regex=r"https?://(localhost|127\.0\.0\.1)(:\d+)?",
                   allow_methods=["*"], allow_headers=["*"])


class EvaluacionIn(BaseModel):
    ventas_mensuales_promedio: float = Field(gt=0)
    costo_ventas_pct: float = Field(ge=0, lt=1)
    gastos_operativos: float = Field(0, ge=0)
    gastos_familiares: float = Field(0, ge=0)
    otras_cuotas: float = Field(0, ge=0)


class CalendarioIn(BaseModel):
    meses_altos: list[int] = []
    meses_bajos: list[int] = []
    pct_mes_bueno: float = Field(0, ge=0, le=5)
    meses_compra: list[int] = []
    dias_cobranza: int = Field(0, ge=0, le=180)
    fechas_especiales: str | None = None
    ventas_registradas: dict[str, float] | None = None


class CicloIn(BaseModel):
    sector: str
    zona: str
    evaluacion: EvaluacionIn
    calendario: CalendarioIn = CalendarioIn()


class PlanIn(CicloIn):
    producto: str
    monto: float = Field(gt=0)
    tea: float = Field(gt=0, lt=2)
    plazo_meses: int = Field(ge=3, le=60)
    fecha_desembolso: date
    factor_asesor: float | None = Field(None, gt=0, lt=1)


class ValidarIn(PlanIn):
    grupos: list[list[int]]
    cuotas: list[float | None]


class SustentoIn(BaseModel):
    cliente: dict
    plan: dict
    fija: dict
    ciclo: dict
    factor: float
    producto: str


def _ev(e: EvaluacionIn) -> Evaluacion:
    return Evaluacion(**e.model_dump())


def _cal(c: CalendarioIn) -> Calendario:
    for lista in (c.meses_altos, c.meses_bajos, c.meses_compra):
        if any(m < 1 or m > 12 for m in lista):
            raise HTTPException(422, "Los meses deben estar entre 1 y 12")
    return Calendario(**c.model_dump())


@app.get("/salud")
def salud():
    return {"estado": "ok", "catalogos": datos.origen()}


@app.get("/catalogos")
def catalogos():
    c = datos.catalogos()
    return {"productos": c["productos"], "sectores": c["sectores"], "zonas": c["zonas"]}


@app.post("/ciclo")
def ciclo(body: CicloIn):
    try:
        return servicio.calcular_ciclo(body.sector, body.zona, _ev(body.evaluacion), _cal(body.calendario))
    except KeyError as e:
        raise HTTPException(404, str(e))


@app.post("/plan")
def plan(body: PlanIn):
    try:
        prod = datos.producto(body.producto)
    except KeyError as e:
        raise HTTPException(404, str(e))
    if not prod.plazo_min_meses <= body.plazo_meses <= prod.plazo_max_meses:
        raise HTTPException(422, f"El plazo del producto va de {prod.plazo_min_meses} a {prod.plazo_max_meses} meses")
    try:
        return servicio.generar_planes(body.sector, body.zona, body.producto, body.monto, body.tea, body.plazo_meses,
                                       body.fecha_desembolso, _ev(body.evaluacion), _cal(body.calendario), body.factor_asesor)
    except KeyError as e:
        raise HTTPException(404, str(e))


@app.post("/validar")
def validar(body: ValidarIn):
    plano = sorted(o for g in body.grupos for o in g)
    if plano != list(range(body.plazo_meses)):
        raise HTTPException(422, "Los grupos deben cubrir cada mes del plazo una sola vez y en orden")
    if len(body.cuotas) != len(body.grupos):
        raise HTTPException(422, "Debe haber una cuota por cada periodo")
    return servicio.validar_ajuste(body.sector, body.zona, body.producto, body.monto, body.tea, body.plazo_meses,
                                   body.fecha_desembolso, _ev(body.evaluacion), _cal(body.calendario), body.grupos,
                                   body.cuotas, body.factor_asesor)


@app.post("/sustento")
def generar_sustento(body: SustentoIn):
    return servicio.armar_sustento(body.cliente, body.plan, body.fija, body.ciclo, body.factor, body.producto)


@app.post("/admin/recalcular-indices")
def recalcular(x_admin_key: str = Header(default="")):
    clave = os.getenv("ADMIN_API_KEY")
    if not clave or x_admin_key != clave:
        raise HTTPException(401, "Clave de administración inválida")
    try:
        n = datos.recalcular_indices()
    except RuntimeError as e:
        raise HTTPException(400, str(e))
    return {"combinaciones_actualizadas": n}
