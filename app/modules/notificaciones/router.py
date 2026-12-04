from typing import Annotated

from fastapi import APIRouter, Depends, Request
from sqlmodel import Session

from app.core.database import get_session
from app.core.security import get_current_user
from app.modules.auth.models import User
from app.modules.notificaciones import service
from app.modules.notificaciones.schemas import (
    OrderNotificationRequest,
    OrderNotificationResult,
    WhatsAppLinkRequest,
    WhatsAppLinkResponse,
)
from app.modules.ordenes import service as ordenes_service

router = APIRouter(prefix="/api/notificaciones", tags=["Notificaciones"])

SessionDep = Annotated[Session, Depends(get_session)]
CurrentUserDep = Annotated[User, Depends(get_current_user)]


@router.post("/whatsapp-link", response_model=WhatsAppLinkResponse)
def generate_whatsapp_link(
    payload: WhatsAppLinkRequest,
    current_user: CurrentUserDep,
) -> WhatsAppLinkResponse:
    """Genera un enlace directo de WhatsApp para notificar a un cliente."""
    _ = current_user
    url = service.build_whatsapp_link(phone=payload.phone, message=payload.message)
    return WhatsAppLinkResponse(whatsapp_url=url)


@router.post("/ordenes/{order_id}", response_model=OrderNotificationResult)
def notify_work_order(
    order_id: int,
    payload: OrderNotificationRequest,
    request: Request,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> OrderNotificationResult:
    """Genera el enlace de WhatsApp y envía el correo de notificación para una orden."""
    order = ordenes_service.get_work_order(
        session,
        owner_id=current_user.id,
        order_id=order_id,
    )
    return service.notify_order_event(
        session,
        owner_id=current_user.id,
        order=order,
        notification_type=payload.tipo,
        business_name=current_user.business_name,
        base_url=str(request.base_url).rstrip("/"),
    )
