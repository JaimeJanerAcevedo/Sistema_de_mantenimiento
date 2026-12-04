from typing import Annotated

from fastapi import APIRouter, Depends
from sqlmodel import Session

from app.core.database import get_session
from app.core.security import get_current_user
from app.modules.auth.models import User
from app.modules.dashboard import service
from app.modules.dashboard.schemas import DashboardMetrics

router = APIRouter(prefix="/api/dashboard", tags=["Dashboard"])

SessionDep = Annotated[Session, Depends(get_session)]
CurrentUserDep = Annotated[User, Depends(get_current_user)]


@router.get("/metrics", response_model=DashboardMetrics)
def read_dashboard_metrics(
    session: SessionDep,
    current_user: CurrentUserDep,
) -> DashboardMetrics:
    """Retorna las métricas de órdenes por estado y total de clientes del taller."""
    return service.get_dashboard_metrics(session, owner_id=current_user.id)
