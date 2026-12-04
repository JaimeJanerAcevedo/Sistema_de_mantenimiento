from datetime import UTC, datetime
from enum import Enum

from sqlmodel import Field, Relationship, SQLModel


class OrderStatus(str, Enum):
    PENDING = "pendiente"
    IN_PROGRESS = "en_proceso"
    COMPLETED = "completada"
    DELIVERED = "entregada"
    CANCELLED = "cancelada"


class ItemType(str, Enum):
    LABOR = "mano_de_obra"
    PART = "repuesto"
    OTHER = "otro"


class WorkOrder(SQLModel, table=True):
    """Orden de mantenimiento asociada a un cliente y equipo, aislada por owner_id."""

    __tablename__ = "work_orders"

    id: int | None = Field(default=None, primary_key=True)
    owner_id: int = Field(foreign_key="users.id", index=True)
    client_id: int = Field(foreign_key="clients.id", index=True)
    asset_id: int = Field(foreign_key="assets.id", index=True)
    order_number: str | None = Field(default=None, index=True, max_length=50)
    status: OrderStatus = Field(default=OrderStatus.PENDING, index=True)
    description: str = Field(default="")
    diagnosis: str | None = Field(default=None)
    mileage_or_hours: int | None = Field(default=None)
    total_amount: float = Field(default=0.0)
    entry_date: datetime = Field(default_factory=lambda: datetime.now(UTC))
    estimated_delivery_date: datetime | None = Field(default=None)
    completed_at: datetime | None = Field(default=None)
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))
    updated_at: datetime = Field(default_factory=lambda: datetime.now(UTC))

    items: list[OrderItem] = Relationship(
        back_populates="work_order",
        sa_relationship_kwargs={"cascade": "all, delete-orphan"},
    )


class OrderItem(SQLModel, table=True):
    """Ítem desglosado (mano de obra, repuesto u otro) de una orden de mantenimiento."""

    __tablename__ = "order_items"

    id: int | None = Field(default=None, primary_key=True)
    owner_id: int = Field(foreign_key="users.id", index=True)
    work_order_id: int = Field(foreign_key="work_orders.id", index=True)
    item_type: ItemType = Field(default=ItemType.LABOR)
    description: str = Field(max_length=255)
    quantity: float = Field(default=1.0)
    unit_price: float = Field(default=0.0)
    subtotal: float = Field(default=0.0)

    work_order: WorkOrder | None = Relationship(back_populates="items")
