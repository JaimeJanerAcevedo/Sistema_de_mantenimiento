from typing import Annotated

from fastapi import APIRouter, Depends
from sqlmodel import Session

from app.core.database import get_session
from app.core.security import get_current_user
from app.modules.auth.models import User
from app.modules.ordenes import service
from app.modules.ordenes.schemas import WorkOrderResponse

router = APIRouter(prefix="/api/ordenes", tags=["Órdenes"])


@router.get("/", response_model=list[WorkOrderResponse])
def get_work_orders(
    session: Annotated[Session, Depends(get_session)],
    current_user: Annotated[User, Depends(get_current_user)],
) -> list[WorkOrderResponse]:
    """Lista las órdenes de mantenimiento del taller autenticado."""
    return service.list_work_orders(session, owner_id=current_user.id)
