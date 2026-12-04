from sqlalchemy import func
from sqlmodel import Session, select

from app.modules.clientes.models import Client
from app.modules.dashboard.schemas import DashboardMetrics
from app.modules.ordenes.models import OrderStatus, WorkOrder


def get_dashboard_metrics(session: Session, owner_id: int) -> DashboardMetrics:
    """Calcula los conteos de órdenes por estado y total de clientes del tenant."""
    status_rows = session.exec(
        select(WorkOrder.estado, func.count(WorkOrder.id))
        .where(WorkOrder.owner_id == owner_id)
        .group_by(WorkOrder.estado)
    ).all()

    counts_by_status: dict[OrderStatus, int] = {
        OrderStatus(estado): int(total) for estado, total in status_rows
    }

    total_clientes = session.exec(
        select(func.count(Client.id)).where(Client.owner_id == owner_id)
    ).one()

    return DashboardMetrics(
        sin_cotizar=counts_by_status.get(OrderStatus.BORRADOR, 0),
        cotizadas_esperando=counts_by_status.get(OrderStatus.COTIZACION, 0),
        en_proceso=counts_by_status.get(OrderStatus.EN_PROCESO, 0),
        completadas=counts_by_status.get(OrderStatus.ENTREGADO, 0),
        total_clientes=int(total_clientes),
    )
