from typing import Annotated

from fastapi import APIRouter, Depends

from app.core.security import get_current_user
from app.modules.auth.models import User
from app.modules.notificaciones import service
from app.modules.notificaciones.schemas import WhatsAppLinkRequest, WhatsAppLinkResponse

router = APIRouter(prefix="/api/notificaciones", tags=["Notificaciones"])


@router.post("/whatsapp-link", response_model=WhatsAppLinkResponse)
def generate_whatsapp_link(
    payload: WhatsAppLinkRequest,
    current_user: Annotated[User, Depends(get_current_user)],
) -> WhatsAppLinkResponse:
    """Genera un enlace directo de WhatsApp para notificar a un cliente."""
    _ = current_user
    url = service.build_whatsapp_link(phone=payload.phone, message=payload.message)
    return WhatsAppLinkResponse(whatsapp_url=url)
