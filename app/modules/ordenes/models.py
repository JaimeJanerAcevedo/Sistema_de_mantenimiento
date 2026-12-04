import secrets
from datetime import UTC, datetime
from enum import Enum

from sqlmodel import Field, Relationship, SQLModel


class OrderStatus(str, Enum):
    """Estados válidos en el ciclo de vida de una orden de mantenimiento."""

    BORRADOR = "BORRADOR"
    COTIZACION = "COTIZACION"
    EN_PROCESO = "EN_PROCESO"
    ENTREGADO = "ENTREGADO"


class PaymentStatus(str, Enum):
    """Estados de pago de una orden de mantenimiento."""

    NO_PAGADO = "NO_PAGADO"
    PAGADO = "PAGADO"


class WorkOrder(SQLModel, table=True):
    """Orden de mantenimiento asociada a un cliente y equipo opcional, aislada por owner_id."""

    __tablename__ = "work_orders"

    id: int | None = Field(default=None, primary_key=True)
    public_token: str = Field(
        default_factory=lambda: secrets.token_urlsafe(16),
        unique=True,
        index=True,
        max_length=64,
    )
    owner_id: int = Field(foreign_key="users.id", index=True)
    client_id: int = Field(foreign_key="clients.id", index=True)
    asset_id: int | None = Field(default=None, foreign_key="assets.id", index=True)
    titulo: str = Field(max_length=200)
    diagnostico_general: str | None = Field(default=None)
    precio_total: float = Field(default=0.0)
    estado: OrderStatus = Field(default=OrderStatus.BORRADOR, index=True)
    estado_pago: PaymentStatus = Field(default=PaymentStatus.NO_PAGADO)
    link_pago: str | None = Field(default=None, max_length=500)
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC), index=True)
    updated_at: datetime = Field(default_factory=lambda: datetime.now(UTC))

    items: list[OrderItem] = Relationship(
        back_populates="work_order",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class OrderItem(SQLModel, table=True):
    """Ítem desglosado perteneciente a una orden de mantenimiento."""

    __tablename__ = "order_items"

    id: int | None = Field(default=None, primary_key=True)
    public_token: str = Field(
        default_factory=lambda: secrets.token_urlsafe(16),
        unique=True,
        index=True,
        max_length=64,
    )
    owner_id: int = Field(foreign_key="users.id", index=True)
    order_id: int = Field(foreign_key="work_orders.id", index=True)
    nombre: str = Field(max_length=150)
    descripcion: str | None = Field(default=None)
    precio: float = Field(default=0.0)

    work_order: WorkOrder | None = Relationship(back_populates="items")
