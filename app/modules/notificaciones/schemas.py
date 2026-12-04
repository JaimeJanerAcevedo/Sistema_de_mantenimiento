from enum import Enum

from pydantic import BaseModel, Field


class NotificationType(str, Enum):
    """Tipos de notificación soportados para eventos de órdenes."""

    COTIZACION = "COTIZACION"
    ENTREGA = "ENTREGA"


class WhatsAppLinkRequest(BaseModel):
    """Esquema de entrada para generar un enlace directo de WhatsApp."""

    phone: str = Field(..., min_length=7, max_length=30)
    message: str = Field(..., min_length=1, max_length=2000)


class WhatsAppLinkResponse(BaseModel):
    """Esquema de salida con el enlace formateado de WhatsApp."""

    whatsapp_url: str


class EmailNotificationStatus(BaseModel):
    """Resultado estructurado del intento de envío de correo electrónico."""

    sent: bool
    status: str
    detail: str


class OrderNotificationRequest(BaseModel):
    """Esquema de entrada para disparar o previsualizar una notificación de orden."""

    tipo: NotificationType


class OrderNotificationResult(BaseModel):
    """Resultado completo de la notificación generada para una orden."""

    notification_type: NotificationType
    whatsapp_url: str | None = None
    message: str
    email_status: EmailNotificationStatus
