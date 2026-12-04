from sqlmodel import Session

from app.modules.dashboard.schemas import DashboardSummary


def get_dashboard_summary(session: Session, owner_id: int) -> DashboardSummary:
    """Retorna los KPIs agregados para el tenant autenticado (pendiente de implementación completa)."""
    _ = (session, owner_id)
    return DashboardSummary()
