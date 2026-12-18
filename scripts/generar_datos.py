"""Genera los datos semilla de CrediSync.

· Series mensuales sintéticas (2019-2025) de ventas por rubro y zona, con tendencia,
  estacionalidad, ruido y el choque de El Niño costero de 2023.
· Índices estacionales calculados con STL (capa 1) a partir de esas series.
· supabase/seed.sql  → para cargar en Supabase.
· backend/app/data/catalogos.json → para que el motor funcione sin conexión.

Uso:  python scripts/generar_datos.py
"""
import json
import sys
from pathlib import Path

import numpy as np

RAIZ = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(RAIZ / "backend"))
from app.motor.capa1 import indices_desde_serie  # noqa: E402

PRODUCTOS = [
    # codigo, nombre, factor, plazo_min, plazo_max, monto_min, monto_max, tea, seguro, base, gracia, tope1, tope3, max_valle
    ("MYPE-MICRO", "Micro Empresa", 0.85, 6, 36, 500, 20000, 0.36, 0.0008, 360, 0, 0.20, 0.55, 3),
    ("MYPE-PEQ", "Pequeña Empresa", 0.85, 6, 36, 20000, 150000, 0.28, 0.0008, 360, 0, 0.20, 0.55, 3),
    ("INCLUSION", "Crédito de inclusión", 0.65, 6, 24, 300, 5000, 0.45, 0.0008, 360, 0, 0.20, 0.55, 3),
]
# codigo, nombre, sigma, patrón mensual (ene..dic)
SECTORES = [
    ("UTILES", "Comercio de útiles escolares", 0.18, [1.9, 2.0, 1.6, 0.6, 0.55, 0.5, 0.7, 0.5, 0.5, 0.6, 0.7, 0.85]),
    ("AGROEXP", "Agroexportación (cosecha y acopio)", 0.25, [0.7, 0.6, 0.6, 0.7, 0.8, 0.9, 1.0, 1.2, 1.4, 1.5, 1.4, 1.2]),
    ("TRANSPORTE", "Transporte de pasajeros y carga", 0.15, [1.2, 1.1, 0.9, 1.0, 0.9, 0.9, 1.2, 1.0, 0.9, 0.9, 1.0, 1.3]),
    ("ABARROTES", "Bodega y abarrotes", 0.10, [1.0, 0.95, 1.0, 0.95, 1.0, 0.95, 1.05, 0.95, 0.95, 1.0, 1.0, 1.25]),
    ("GANADERIA", "Ganadería y lácteos", 0.20, [0.8, 0.8, 0.9, 1.0, 1.1, 1.2, 1.3, 1.1, 1.0, 0.9, 0.9, 1.0]),
    ("RESTAURANTE", "Restaurante y comida", 0.14, [1.1, 1.0, 0.9, 0.95, 1.0, 0.95, 1.15, 1.0, 0.95, 0.95, 1.0, 1.1]),
    ("CAPACITACION", "Centro de capacitación", 0.20, [1.5, 1.6, 1.4, 1.0, 0.8, 0.8, 0.7, 1.2, 1.0, 0.8, 0.7, 0.5]),
]
# codigo, nombre, region, amplitud, desfase (meses)
ZONAS = [
    ("TRU", "Trujillo", "La Libertad", 1.00, 0),
    ("LES", "La Esperanza", "La Libertad", 0.90, 0),
    ("VIR", "Virú", "La Libertad", 1.10, 0),
    ("HCO", "Huánuco", "Huánuco", 0.95, 1),
]


def serie(patron, amplitud, desfase, sigma, rng):
    p = np.roll(np.asarray(patron, float), desfase)
    p = 1 + (p - 1) * amplitud
    valores = []
    for i in range(84):                                   # ene-2019 a dic-2025
        anio, m = 2019 + i // 12, i % 12
        tendencia = 100 * (1.03 ** (i / 12))
        choque = 0.80 if (anio == 2023 and 2 <= m <= 6) else 1.0   # El Niño costero 2023
        if anio == 2020 and 3 <= m <= 6:
            choque *= 0.55                                 # confinamiento 2020
        valores.append(tendencia * p[m] * choque * np.exp(rng.normal(0, sigma * 0.5)))
    return valores


def main():
    rng = np.random.default_rng(2026)
    cat = {"productos": [], "sectores": [], "zonas": [], "indices": {}}
    sql = ["-- Datos semilla de CrediSync (generados con scripts/generar_datos.py)",
           "-- Series sintéticas: imitan la forma de los datos reales sin pertenecer a ninguna empresa.", ""]
    sql.append("insert into public.productos (codigo, nombre, factor_cuota_utilidad, plazo_min_meses, plazo_max_meses, monto_min, monto_max, tea_referencial, seguro_mensual, base_dias, max_meses_gracia, tope_capital_cuota, tope_capital_top3, max_meses_valle) values")
    filas = []
    for p in PRODUCTOS:
        filas.append(f"  ('{p[0]}', '{p[1]}', {p[2]}, {p[3]}, {p[4]}, {p[5]}, {p[6]}, {p[7]}, {p[8]}, {p[9]}, {p[10]}, {p[11]}, {p[12]}, {p[13]})")
        cat["productos"].append(dict(zip(["codigo", "nombre", "factor_cuota_utilidad", "plazo_min_meses", "plazo_max_meses", "monto_min", "monto_max", "tea_referencial", "seguro_mensual", "base_dias", "max_meses_gracia", "tope_capital_cuota", "tope_capital_top3", "max_meses_valle"], p)))
    sql.append(",\n".join(filas) + "\non conflict (codigo) do nothing;\n")
    sql.append("insert into public.sectores (codigo, nombre, sigma) values")
    sql.append(",\n".join(f"  ('{s[0]}', '{s[1]}', {s[2]})" for s in SECTORES) + "\non conflict (codigo) do nothing;\n")
    sql.append("insert into public.zonas (codigo, nombre, region) values")
    sql.append(",\n".join(f"  ('{z[0]}', '{z[1]}', '{z[2]}')" for z in ZONAS) + "\non conflict (codigo) do nothing;\n")
    cat["sectores"] = [{"codigo": s[0], "nombre": s[1], "sigma": s[2]} for s in SECTORES]
    cat["zonas"] = [{"codigo": z[0], "nombre": z[1], "region": z[2]} for z in ZONAS]

    serie_sql, idx_sql = [], []
    for s in SECTORES:
        for z in ZONAS:
            v = serie(s[3], z[3], z[4], s[2], rng)
            for i, x in enumerate(v):
                serie_sql.append(f"('{s[0]}','{z[0]}','{2019 + i // 12}-{i % 12 + 1:02d}-01',{x:.4f})")
            ind = indices_desde_serie(v, 1)
            cat["indices"][f"{s[0]}|{z[0]}"] = ind
            for x in ind:
                idx_sql.append(f"('{s[0]}','{z[0]}',{x['mes']},{x['indice']},{x['banda_inferior']},{x['banda_superior']})")
    sql.append("insert into public.series_sector_zona (sector_id, zona_id, periodo, indice)\nselect s.id, z.id, v.periodo::date, v.indice from (values")
    sql.append(",\n".join(serie_sql))
    sql.append(") as v(sector, zona, periodo, indice)\njoin public.sectores s on s.codigo = v.sector join public.zonas z on z.codigo = v.zona\non conflict do nothing;\n")
    sql.append("insert into public.indices_estacionales (sector_id, zona_id, mes, indice, banda_inferior, banda_superior)\nselect s.id, z.id, v.mes, v.indice, v.bi, v.bs from (values")
    sql.append(",\n".join(idx_sql))
    sql.append(") as v(sector, zona, mes, indice, bi, bs)\njoin public.sectores s on s.codigo = v.sector join public.zonas z on z.codigo = v.zona\n"
               "on conflict (sector_id, zona_id, mes) do update set indice = excluded.indice, banda_inferior = excluded.banda_inferior, banda_superior = excluded.banda_superior, actualizado_en = now();\n")
    (RAIZ / "supabase" / "seed.sql").write_text("\n".join(sql), encoding="utf-8")
    (RAIZ / "backend" / "app" / "data" / "catalogos.json").write_text(json.dumps(cat, ensure_ascii=False, indent=1), encoding="utf-8")
    print("Listo: supabase/seed.sql y backend/app/data/catalogos.json")
    u = cat["indices"]["UTILES|TRU"]
    print("Índice útiles escolares · Trujillo:", [x["indice"] for x in u])


if __name__ == "__main__":
    main()
