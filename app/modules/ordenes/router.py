from datetime import date, datetime
from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlmodel import Session

from app.core.database import get_session
from app.core.security import get_current_user
from app.modules.auth.models import User
from app.modules.notificaciones import service as notificaciones_service
from app.modules.notificaciones.schemas import NotificationType
from app.modules.ordenes import service
from app.modules.ordenes.models import OrderItem, OrderStatus, WorkOrder
from app.modules.ordenes.schemas import (
    OrderItemCreate,
    OrderItemResponse,
    OrderItemUpdate,
    WorkOrderCreate,
    WorkOrderResponse,
    WorkOrderStatusUpdate,
    WorkOrderTransitionResponse,
    WorkOrderUpdate,
)

router = APIRouter(prefix="/api/ordenes", tags=["Órdenes"])

SessionDep = Annotated[Session, Depends(get_session)]
CurrentUserDep = Annotated[User, Depends(get_current_user)]


@router.get("", response_model=list[WorkOrderResponse])
def get_work_orders(
    session: SessionDep,
    current_user: CurrentUserDep,
    estado: Annotated[
        OrderStatus | None,
        Query(description="Filtro opcional por estado de la orden"),
    ] = None,
    client_id: Annotated[
        int | None,
        Query(description="Filtro opcional por ID de cliente"),
    ] = None,
    nombre_cliente: Annotated[
        str | None,
        Query(description="Búsqueda parcial insensible a mayúsculas por nombre del cliente"),
    ] = None,
    fecha_inicio: Annotated[
        date | datetime | None,
        Query(description="Fecha o fecha-hora inicial de creación (inclusive)"),
    ] = None,
    fecha_fin: Annotated[
        date | datetime | None,
        Query(description="Fecha o fecha-hora final de creación (inclusive)"),
    ] = None,
) -> list[WorkOrder]:
    """Lista las órdenes de mantenimiento del taller con filtros opcionales combinados."""
    return service.list_work_orders(
        session,
        owner_id=current_user.id,
        estado=estado,
        client_id=client_id,
        nombre_cliente=nombre_cliente,
        fecha_inicio=fecha_inicio,
        fecha_fin=fecha_fin,
    )


@router.post("", response_model=WorkOrderResponse, status_code=status.HTTP_201_CREATED)
def post_work_order(
    payload: WorkOrderCreate,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> WorkOrder:
    """Crea una nueva orden de mantenimiento con sus ítems iniciales."""
    return service.create_work_order(session, owner_id=current_user.id, data=payload)


@router.get("/{order_id}", response_model=WorkOrderResponse)
def get_work_order_detail(
    order_id: int,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> WorkOrder:
    """Obtiene el detalle completo de una orden del taller autenticado."""
    return service.get_work_order(session, owner_id=current_user.id, order_id=order_id)


@router.patch("/{order_id}", response_model=WorkOrderResponse)
def patch_work_order(
    order_id: int,
    payload: WorkOrderUpdate,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> WorkOrder:
    """Actualiza parcialmente los datos generales de una orden."""
    return service.update_work_order(
        session,
        owner_id=current_user.id,
        order_id=order_id,
        data=payload,
    )


@router.delete("/{order_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_work_order(
    order_id: int,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> Response:
    """Elimina una orden de mantenimiento y sus ítems asociados."""
    service.delete_work_order(session, owner_id=current_user.id, order_id=order_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.patch("/{order_id}/estado", response_model=WorkOrderResponse)
def patch_work_order_status(
    order_id: int,
    payload: WorkOrderStatusUpdate,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> WorkOrder:
    """Transiciona el estado de una orden validando la máquina de estados."""
    return service.transition_work_order_status(
        session,
        owner_id=current_user.id,
        order_id=order_id,
        new_status=payload.estado,
    )


@router.post("/{order_id}/cotizar", response_model=WorkOrderTransitionResponse)
def quote_work_order(
    order_id: int,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> WorkOrderTransitionResponse:
    """Transiciona la orden a COTIZACION y genera su enlace de WhatsApp y correo."""
    order = service.transition_work_order_status(
        session,
        owner_id=current_user.id,
        order_id=order_id,
        new_status=OrderStatus.COTIZACION,
    )
    notification = notificaciones_service.notify_order_event(
        session,
        owner_id=current_user.id,
        order=order,
        notification_type=NotificationType.COTIZACION,
        business_name=current_user.business_name,
    )
    order_data = WorkOrderResponse.model_validate(order).model_dump()
    return WorkOrderTransitionResponse(
        **order_data,
        whatsapp_url=notification.whatsapp_url,
        email_status=notification.email_status,
    )


@router.post("/{order_id}/iniciar", response_model=WorkOrderResponse)
def start_work_order(
    order_id: int,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> WorkOrder:
    """Transiciona la orden de COTIZACION a EN_PROCESO."""
    return service.transition_work_order_status(
        session,
        owner_id=current_user.id,
        order_id=order_id,
        new_status=OrderStatus.EN_PROCESO,
    )


@router.post("/{order_id}/entregar", response_model=WorkOrderTransitionResponse)
def deliver_work_order(
    order_id: int,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> WorkOrderTransitionResponse:
    """Transiciona la orden a ENTREGADO y dispara la notificación de entrega."""
    order = service.transition_work_order_status(
        session,
        owner_id=current_user.id,
        order_id=order_id,
        new_status=OrderStatus.ENTREGADO,
    )
    notification = notificaciones_service.notify_order_event(
        session,
        owner_id=current_user.id,
        order=order,
        notification_type=NotificationType.ENTREGA,
        business_name=current_user.business_name,
    )
    order_data = WorkOrderResponse.model_validate(order).model_dump()
    return WorkOrderTransitionResponse(
        **order_data,
        whatsapp_url=notification.whatsapp_url,
        email_status=notification.email_status,
    )


@router.post(
    "/{order_id}/items",
    response_model=OrderItemResponse,
    status_code=status.HTTP_201_CREATED,
)
def post_order_item(
    order_id: int,
    payload: OrderItemCreate,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> OrderItem:
    """Agrega un ítem a una orden y recalcula su precio_total."""
    return service.add_order_item(
        session,
        owner_id=current_user.id,
        order_id=order_id,
        data=payload,
    )


@router.patch("/{order_id}/items/{item_id}", response_model=OrderItemResponse)
def patch_order_item(
    order_id: int,
    item_id: int,
    payload: OrderItemUpdate,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> OrderItem:
    """Actualiza un ítem existente y recalcula precio_total de la orden."""
    return service.update_order_item(
        session,
        owner_id=current_user.id,
        order_id=order_id,
        item_id=item_id,
        data=payload,
    )


@router.delete(
    "/{order_id}/items/{item_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_order_item(
    order_id: int,
    item_id: int,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> Response:
    """Elimina un ítem de la orden y recalcula su precio_total."""
    service.delete_order_item(
        session,
        owner_id=current_user.id,
        order_id=order_id,
        item_id=item_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
