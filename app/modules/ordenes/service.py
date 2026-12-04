from sqlmodel import Session, select

from app.modules.ordenes.models import WorkOrder


def list_work_orders(session: Session, owner_id: int) -> list[WorkOrder]:
    """Lista las órdenes de mantenimiento pertenecientes al tenant autenticado."""
    return list(session.exec(select(WorkOrder).where(WorkOrder.owner_id == owner_id)).all())
