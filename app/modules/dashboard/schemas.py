from pydantic import BaseModel


class DashboardMetrics(BaseModel):
    """Métricas agregadas del taller aisladas por owner_id."""

    sin_cotizar: int = 0
    cotizadas_esperando: int = 0
    en_proceso: int = 0
    completadas: int = 0
    total_clientes: int = 0
