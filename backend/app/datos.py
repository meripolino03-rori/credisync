"""Acceso a catálogos: Supabase si hay credenciales; si no, el archivo local catalogos.json."""
from __future__ import annotations

import json
import os
import time
from pathlib import Path

from .motor.capa1 import indices_desde_serie
from .motor.capa3 import Producto

RUTA_LOCAL = Path(__file__).parent / "data" / "catalogos.json"
_CACHE: dict = {"t": 0.0, "datos": None}
TTL = 600


def _cliente_supabase():
    url, clave = os.getenv("SUPABASE_URL"), os.getenv("SUPABASE_SERVICE_ROLE_KEY")
    if not url or not clave:
        return None
    from supabase import create_client
    return create_client(url, clave)


def origen() -> str:
    return "supabase" if _cliente_supabase() else "local"


def _desde_supabase(sb) -> dict:
    productos = sb.table("productos").select("*").eq("activo", True).execute().data
    sectores = sb.table("sectores").select("*").execute().data
    zonas = sb.table("zonas").select("*").execute().data
    idx, desde = [], 0
    while True:  # la API devuelve como máximo 1000 filas por consulta
        lote = sb.table("indices_estacionales").select("*").order("sector_id").range(desde, desde + 999).execute().data
        idx += lote
        if len(lote) < 1000:
            break
        desde += 1000
    s_por_id = {s["id"]: s["codigo"] for s in sectores}
    z_por_id = {z["id"]: z["codigo"] for z in zonas}
    indices: dict[str, list] = {}
    for x in idx:
        indices.setdefault(f"{s_por_id[x['sector_id']]}|{z_por_id[x['zona_id']]}", []).append(x)
    return {"productos": productos, "sectores": sectores, "zonas": zonas, "indices": indices}


def catalogos(forzar: bool = False) -> dict:
    if not forzar and _CACHE["datos"] and time.time() - _CACHE["t"] < TTL:
        return _CACHE["datos"]
    sb = _cliente_supabase()
    datos = _desde_supabase(sb) if sb else json.loads(RUTA_LOCAL.read_text(encoding="utf-8"))
    _CACHE.update(t=time.time(), datos=datos)
    return datos


def producto(codigo: str) -> Producto:
    for p in catalogos()["productos"]:
        if p["codigo"] == codigo:
            campos = Producto.__dataclass_fields__.keys()
            return Producto(**{k: (float(v) if isinstance(v, str) and k not in ("codigo", "nombre") else v)
                               for k, v in p.items() if k in campos})
    raise KeyError(f"Producto no encontrado: {codigo}")


def _buscar(lista: str, codigo: str) -> dict | None:
    for forzar in (False, True):  # si no está, puede ser un rubro recién creado: se recarga una vez
        for x in catalogos(forzar)[lista]:
            if x["codigo"] == codigo:
                return x
    return None


def sector(codigo: str) -> dict:
    s = _buscar("sectores", codigo)
    if s is None:
        raise KeyError(f"Sector no encontrado: {codigo}")
    return s


def zona(codigo: str) -> dict:
    for z in catalogos()["zonas"]:
        if z["codigo"] == codigo:
            return z
    raise KeyError(f"Zona no encontrada: {codigo}")


def indice(sector_codigo: str, zona_codigo: str) -> dict[int, dict]:
    clave = f"{sector_codigo}|{zona_codigo}"
    lista = catalogos()["indices"].get(clave) or catalogos(forzar=True)["indices"].get(clave)
    if not lista:
        raise KeyError(f"No hay índice estacional para {sector_codigo} en {zona_codigo}")
    return {int(x["mes"]): x for x in lista}


def recalcular_indices() -> int:
    """Recalcula con STL los índices de todas las combinaciones rubro-zona y los guarda en Supabase."""
    sb = _cliente_supabase()
    if not sb:
        raise RuntimeError("Configura SUPABASE_URL y SUPABASE_SERVICE_ROLE_KEY para recalcular en Supabase")
    filas = []
    desde, paso = 0, 1000
    while True:
        lote = sb.table("series_sector_zona").select("sector_id,zona_id,periodo,indice").order("periodo").range(desde, desde + paso - 1).execute().data
        filas += lote
        if len(lote) < paso:
            break
        desde += paso
    grupos: dict[tuple, list] = {}
    for f in filas:
        grupos.setdefault((f["sector_id"], f["zona_id"]), []).append(f)
    salida = []
    for (sid, zid), serie in grupos.items():
        serie.sort(key=lambda f: f["periodo"])
        mes_inicial = int(serie[0]["periodo"][5:7])
        for x in indices_desde_serie([float(f["indice"]) for f in serie], mes_inicial):
            salida.append({"sector_id": sid, "zona_id": zid, **x, "metodo": "STL"})
    if salida:
        sb.table("indices_estacionales").upsert(salida).execute()
    catalogos(forzar=True)
    return len(grupos)
