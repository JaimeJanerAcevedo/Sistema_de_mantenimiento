from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.modules.notificaciones.schemas import EmailNotificationStatus
from app.modules.ordenes.models import OrderStatus, PaymentStatus


class OrderItemBase(BaseModel):
    """Campos base compartidos para los ítems de una orden."""

    nombre: str = Field(..., min_length=1, max_length=150)
    descripcion: str | None = None
    precio: float = Field(..., ge=0)


class OrderItemCreate(OrderItemBase):
    """Esquema de entrada para crear un ítem dentro de una orden."""


class OrderItemUpdate(BaseModel):
    """Esquema de entrada para actualizar parcialmente un ítem de una orden."""

    nombre: str | None = Field(default=None, min_length=1, max_length=150)
    descripcion: str | None = None
    precio: float | None = Field(default=None, ge=0)


class OrderItemResponse(OrderItemBase):
    """Esquema de salida de un ítem de orden."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    order_id: int


class WorkOrderBase(BaseModel):
    """Campos base compartidos para las órdenes de mantenimiento."""

    client_id: int
    asset_id: int | None = None
    titulo: str = Field(..., min_length=2, max_length=200)
    diagnostico_general: str | None = None
    estado_pago: PaymentStatus = PaymentStatus.NO_PAGADO
    link_pago: str | None = Field(default=None, max_length=500)


class WorkOrderCreate(WorkOrderBase):
    """Esquema de entrada para crear una orden con una lista opcional de ítems."""

    items: list[OrderItemCreate] = Field(default_factory=list)


class WorkOrderUpdate(BaseModel):
    """Esquema de entrada para actualizar parcialmente una orden."""

    client_id: int | None = None
    asset_id: int | None = None
    titulo: str | None = Field(default=None, min_length=2, max_length=200)
    diagnostico_general: str | None = None
    estado_pago: PaymentStatus | None = None
    link_pago: str | None = Field(default=None, max_length=500)


class WorkOrderStatusUpdate(BaseModel):
    """Esquema de entrada para transicionar el estado de una orden."""

    estado: OrderStatus


class WorkOrderResponse(WorkOrderBase):
    """Esquema de salida de una orden de mantenimiento con sus ítems."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    public_token: str
    owner_id: int
    precio_total: float
    estado: OrderStatus
    created_at: datetime
    updated_at: datetime
    items: list[OrderItemResponse] = Field(default_factory=list)


class WorkOrderTransitionResponse(WorkOrderResponse):
    """Esquema de salida al cotizar o entregar una orden junto con su notificación."""

    whatsapp_url: str | None = None
    email_status: EmailNotificationStatus
