"""Motor de pagos de CrediSync.

Replica las reglas confirmadas por Caja Trujillo:
  · misma TEA y mismo seguro de inicio a fin;
  · interés del periodo = saldo de capital al inicio × [(1 + TEA)^(días / base) − 1];
  · seguro del periodo = saldo × tasa mensual × días / 30;
  · orden de aplicación del pago: pendientes → seguro → interés → capital;
  · lo que no se paga queda pendiente en su concepto (no se suma al capital).
"""
from __future__ import annotations

import calendar
from dataclasses import dataclass, field
from datetime import date


def fin_de_mes(anio: int, mes: int) -> date:
    return date(anio, mes, calendar.monthrange(anio, mes)[1])


def mes_siguiente(fecha: date, n: int) -> tuple[int, int]:
    """Año y mes que corresponden a n meses después de la fecha (n = 1 es el mes siguiente)."""
    total = fecha.year * 12 + (fecha.month - 1) + n
    return total // 12, total % 12 + 1


def r2(x: float) -> float:
    return float(round(x + 0.0, 2))


def tasa_periodo(tea: float, dias: int, base: int = 360) -> float:
    return (1 + tea) ** (dias / base) - 1


@dataclass
class Periodo:
    numero: int
    offsets: list[int]                 # meses del plazo que cubre (0 = primer mes después del desembolso)
    meses: list[int]                   # mes calendario de cada offset (1 = enero)
    fecha_vencimiento: date
    dias: int
    etapa: str = ""


@dataclass
class FilaCronograma:
    numero: int
    fecha_vencimiento: date
    dias: int
    etapa: str
    meses: list[int]
    saldo_inicial: float
    seguro: float
    interes: float
    capital: float
    cuota: float
    saldo_final: float
    pendiente_seguro: float = 0.0
    pendiente_interes: float = 0.0
    utilidad_esperada: float | None = None
    utilidad_p10: float | None = None
    ratio_p50: float | None = None
    ratio_p10: float | None = None
    explicacion: str = ""

    def a_dict(self) -> dict:
        d = self.__dict__.copy()
        d["fecha_vencimiento"] = self.fecha_vencimiento.isoformat()
        return d


def construir_periodos(fecha_desembolso: date, grupos: list[list[int]], etapas: list[str] | None = None) -> list[Periodo]:
    """Convierte grupos de offsets (p. ej. [[0],[1],[2],[3,4,5]]) en periodos con fecha y días."""
    periodos: list[Periodo] = []
    anterior = fecha_desembolso
    for i, grupo in enumerate(grupos):
        anio, mes = mes_siguiente(fecha_desembolso, grupo[-1] + 1)
        venc = fin_de_mes(anio, mes)
        meses = [mes_siguiente(fecha_desembolso, o + 1)[1] for o in grupo]
        periodos.append(Periodo(i + 1, list(grupo), meses, venc, (venc - anterior).days,
                                etapas[i] if etapas else ""))
        anterior = venc
    return periodos


def calcular_cronograma(monto: float, tea: float, seguro_mensual: float, periodos: list[Periodo],
                        cuotas: list[float | None], base: int = 360) -> list[FilaCronograma]:
    """Aplica cada cuota con el orden de la Caja. Una cuota None (o la última) cierra el saldo."""
    filas: list[FilaCronograma] = []
    saldo = r2(monto)
    pend_seg = pend_int = 0.0
    for idx, p in enumerate(periodos):
        seguro = r2(saldo * seguro_mensual * p.dias / 30)
        interes = r2(saldo * tasa_periodo(tea, p.dias, base))
        ultima = idx == len(periodos) - 1
        deuda_corriente = pend_seg + pend_int + seguro + interes
        cuota = cuotas[idx] if idx < len(cuotas) else None
        if ultima or cuota is None:
            cuota = r2(deuda_corriente + saldo)
        cuota = r2(max(cuota, 0.0))
        restante = cuota
        # 1) pendientes anteriores
        pago_ps = min(restante, pend_seg); restante = r2(restante - pago_ps); pend_seg = r2(pend_seg - pago_ps)
        pago_pi = min(restante, pend_int); restante = r2(restante - pago_pi); pend_int = r2(pend_int - pago_pi)
        # 2) seguro y 3) interés del periodo
        pago_s = min(restante, seguro); restante = r2(restante - pago_s); pend_seg = r2(pend_seg + seguro - pago_s)
        pago_i = min(restante, interes); restante = r2(restante - pago_i); pend_int = r2(pend_int + interes - pago_i)
        # 4) capital
        capital = r2(min(restante, saldo))
        if capital < restante:              # pagó de más: se ajusta la cuota
            cuota = r2(cuota - (restante - capital))
        saldo_final = r2(saldo - capital)
        filas.append(FilaCronograma(p.numero, p.fecha_vencimiento, p.dias, p.etapa, p.meses, saldo,
                                    seguro, interes, capital, cuota, saldo_final, pend_seg, pend_int))
        saldo = saldo_final
    return filas


def cuota_fija(monto: float, tea: float, seguro_mensual: float, periodos: list[Periodo], base: int = 360) -> list[FilaCronograma]:
    """Cronograma actual de la Caja: misma cuota en todos los periodos (se busca por bisección)."""
    lo, hi = 0.0, monto * 2
    for _ in range(80):
        mid = (lo + hi) / 2
        filas = calcular_cronograma(monto, tea, seguro_mensual, periodos, [r2(mid)] * (len(periodos) - 1) + [None], base)
        if filas[-1].cuota > mid:
            lo = mid
        else:
            hi = mid
    c = r2(hi)
    return calcular_cronograma(monto, tea, seguro_mensual, periodos, [c] * (len(periodos) - 1) + [None], base)


def tcea(monto: float, fecha_desembolso: date, filas: list[FilaCronograma], base: int = 360) -> float:
    """Tasa de costo efectivo anual: TIR de los flujos por día, anualizada con la base de días."""
    flujos = [((f.fecha_vencimiento - fecha_desembolso).days, f.cuota) for f in filas]

    def vpn(t: float) -> float:
        return -monto + sum(c / (1 + t) ** (d / base) for d, c in flujos)

    lo, hi = 0.0, 5.0
    for _ in range(200):
        mid = (lo + hi) / 2
        if vpn(mid) > 0:
            lo = mid
        else:
            hi = mid
    return round((lo + hi) / 2, 6)
