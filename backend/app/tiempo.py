from datetime import date, datetime, timedelta, timezone
from zoneinfo import ZoneInfo

ZONA = ZoneInfo("America/La_Paz")


def ahora() -> datetime:
    return datetime.now(timezone.utc)


def hoy() -> date:
    """Fecha de hoy en Bolivia."""
    return datetime.now(ZONA).date()


def rango_mes(fecha: date) -> tuple[date, date]:
    """Primer y último día del mes de `fecha`."""
    inicio = fecha.replace(day=1)
    siguiente = (inicio + timedelta(days=32)).replace(day=1)
    return inicio, siguiente - timedelta(days=1)
