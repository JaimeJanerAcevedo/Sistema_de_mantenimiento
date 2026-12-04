from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.modules.ordenes.models import ItemType, OrderStatus


class OrderItemBase(BaseModel):
    item_type: ItemType = ItemType.LABOR
    description: str = Field(..., max_length=255)
    quantity: float = Field(default=1.0, gt=0)
    unit_price: float = Field(default=0.0, ge=0)


class OrderItemCreate(OrderItemBase):
    pass


class OrderItemResponse(OrderItemBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    work_order_id: int
    subtotal: float


class WorkOrderBase(BaseModel):
    client_id: int
    asset_id: int
    order_number: str | None = Field(default=None, max_length=50)
    status: OrderStatus = OrderStatus.PENDING
    description: str = ""
    diagnosis: str | None = None
    mileage_or_hours: int | None = None
    estimated_delivery_date: datetime | None = None


class WorkOrderCreate(WorkOrderBase):
    items: list[OrderItemCreate] = Field(default_factory=list)


class WorkOrderResponse(WorkOrderBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    total_amount: float
    entry_date: datetime
    completed_at: datetime | None = None
    created_at: datetime
    updated_at: datetime
    items: list[OrderItemResponse] = Field(default_factory=list)
