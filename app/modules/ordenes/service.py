from datetime import UTC, date, datetime, time

from fastapi import HTTPException, status
from sqlmodel import Session, col, select

from app.modules.clientes import service as clientes_service
from app.modules.clientes.models import Client
from app.modules.ordenes.models import OrderItem, OrderStatus, WorkOrder
from app.modules.ordenes.schemas import (
    OrderItemCreate,
    OrderItemUpdate,
    WorkOrderCreate,
    WorkOrderUpdate,
)

ALLOWED_STATUS_TRANSITIONS: dict[OrderStatus, set[OrderStatus]] = {
    OrderStatus.BORRADOR: {OrderStatus.COTIZACION},
    OrderStatus.COTIZACION: {OrderStatus.EN_PROCESO},
    OrderStatus.EN_PROCESO: {OrderStatus.ENTREGADO},
    OrderStatus.ENTREGADO: set(),
}


def _clean_optional_str(value: str | None) -> str | None:
    """Limpia espacios en blanco en cadenas opcionales y convierte vacíos en None."""
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def _normalize_filter_datetime(value: date | datetime, *, is_end: bool) -> datetime:
    """Convierte una fecha o fecha-hora a datetime con zona horaria UTC."""
    if isinstance(value, datetime):
        if value.tzinfo is None:
            return value.replace(tzinfo=UTC)
        return value.astimezone(UTC)
    return datetime.combine(value, time.max if is_end else time.min, tzinfo=UTC)


def _validate_client_and_asset(
    session: Session,
    owner_id: int,
    client_id: int,
    asset_id: int | None,
) -> None:
    """Verifica que el cliente y el equipo opcional pertenezcan al mismo tenant."""
    clientes_service.get_client(session, owner_id=owner_id, client_id=client_id)
    if asset_id is not None:
        clientes_service.get_asset(
            session,
            owner_id=owner_id,
            client_id=client_id,
            asset_id=asset_id,
        )


def _recalculate_order_total(session: Session, order: WorkOrder) -> WorkOrder:
    """Recalcula y persiste precio_total como la suma exacta de los ítems de la orden."""
    items = list(
        session.exec(
            select(OrderItem).where(
                OrderItem.order_id == order.id,
                OrderItem.owner_id == order.owner_id,
            )
        ).all()
    )
    order.precio_total = round(sum(item.precio for item in items), 2)
    order.updated_at = datetime.now(UTC)
    session.add(order)
    session.commit()
    session.refresh(order)
    return order


def list_work_orders(
    session: Session,
    owner_id: int,
    estado: OrderStatus | None = None,
    client_id: int | None = None,
    nombre_cliente: str | None = None,
    fecha_inicio: date | datetime | None = None,
    fecha_fin: date | datetime | None = None,
) -> list[WorkOrder]:
    """Lista las órdenes del tenant con filtros opcionales combinados."""
    statement = select(WorkOrder).where(WorkOrder.owner_id == owner_id)

    if estado is not None:
        statement = statement.where(WorkOrder.estado == estado)

    if client_id is not None:
        statement = statement.where(WorkOrder.client_id == client_id)

    if nombre_cliente and nombre_cliente.strip():
        term = f"%{nombre_cliente.strip()}%"
        statement = statement.join(Client, WorkOrder.client_id == Client.id).where(
            Client.owner_id == owner_id,
            col(Client.full_name).ilike(term),
        )

    if fecha_inicio is not None:
        start_dt = _normalize_filter_datetime(fecha_inicio, is_end=False)
        statement = statement.where(WorkOrder.created_at >= start_dt)

    if fecha_fin is not None:
        end_dt = _normalize_filter_datetime(fecha_fin, is_end=True)
        statement = statement.where(WorkOrder.created_at <= end_dt)

    statement = statement.order_by(col(WorkOrder.id).desc())
    return list(session.exec(statement).all())


def get_work_order(session: Session, owner_id: int, order_id: int) -> WorkOrder:
    """Obtiene una orden por ID verificando que pertenezca al tenant."""
    order = session.exec(
        select(WorkOrder).where(WorkOrder.id == order_id, WorkOrder.owner_id == owner_id)
    ).first()
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Orden de mantenimiento no encontrada",
        )
    return order


def get_work_order_by_public_token(session: Session, public_token: str) -> WorkOrder:
    """Obtiene una orden públicamente mediante su public_token único."""
    order = session.exec(
        select(WorkOrder).where(WorkOrder.public_token == public_token)
    ).first()
    if order is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Orden de mantenimiento no encontrada",
        )
    return order


def create_work_order(
    session: Session,
    owner_id: int,
    data: WorkOrderCreate,
) -> WorkOrder:
    """Crea una orden en estado BORRADOR con ítems iniciales y total calculado."""
    _validate_client_and_asset(
        session,
        owner_id=owner_id,
        client_id=data.client_id,
        asset_id=data.asset_id,
    )

    now = datetime.now(UTC)
    order = WorkOrder(
        owner_id=owner_id,
        client_id=data.client_id,
        asset_id=data.asset_id,
        titulo=data.titulo.strip(),
        diagnostico_general=_clean_optional_str(data.diagnostico_general),
        precio_total=0.0,
        estado=OrderStatus.BORRADOR,
        estado_pago=data.estado_pago,
        link_pago=_clean_optional_str(data.link_pago),
        created_at=now,
        updated_at=now,
    )
    session.add(order)
    session.flush()

    for item_data in data.items:
        item = OrderItem(
            owner_id=owner_id,
            order_id=order.id,
            nombre=item_data.nombre.strip(),
            descripcion=_clean_optional_str(item_data.descripcion),
            precio=round(item_data.precio, 2),
        )
        session.add(item)

    session.flush()
    return _recalculate_order_total(session, order)


def update_work_order(
    session: Session,
    owner_id: int,
    order_id: int,
    data: WorkOrderUpdate,
) -> WorkOrder:
    """Actualiza parcialmente una orden tras validar pertenencia de cliente y equipo."""
    order = get_work_order(session, owner_id=owner_id, order_id=order_id)
    updates = data.model_dump(exclude_unset=True)

    if "client_id" in updates and updates["client_id"] is None:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="El campo client_id no puede ser nulo",
        )

    target_client_id = updates.get("client_id", order.client_id)
    target_asset_id = updates.get("asset_id", order.asset_id)

    if "client_id" in updates or "asset_id" in updates:
        _validate_client_and_asset(
            session,
            owner_id=owner_id,
            client_id=target_client_id,
            asset_id=target_asset_id,
        )

    for field, value in updates.items():
        if field == "titulo" and value is not None:
            setattr(order, field, value.strip())
        elif field in {"diagnostico_general", "link_pago"} and isinstance(value, str):
            setattr(order, field, _clean_optional_str(value))
        else:
            setattr(order, field, value)

    order.updated_at = datetime.now(UTC)
    session.add(order)
    session.commit()
    session.refresh(order)
    return order


def delete_work_order(session: Session, owner_id: int, order_id: int) -> None:
    """Elimina una orden del tenant junto con sus ítems asociados."""
    order = get_work_order(session, owner_id=owner_id, order_id=order_id)
    session.delete(order)
    session.commit()


def transition_work_order_status(
    session: Session,
    owner_id: int,
    order_id: int,
    new_status: OrderStatus,
) -> WorkOrder:
    """Transiciona el estado de una orden respetando la máquina de estados."""
    order = get_work_order(session, owner_id=owner_id, order_id=order_id)
    allowed = ALLOWED_STATUS_TRANSITIONS.get(order.estado, set())
    if new_status not in allowed:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=(
                f"Transición de estado inválida: {order.estado.value} -> {new_status.value}"
            ),
        )

    order.estado = new_status
    order.updated_at = datetime.now(UTC)
    session.add(order)
    session.commit()
    session.refresh(order)
    return order


def get_order_item(
    session: Session,
    owner_id: int,
    order_id: int,
    item_id: int,
) -> OrderItem:
    """Obtiene un ítem de una orden validando aislamiento multi-tenant."""
    get_work_order(session, owner_id=owner_id, order_id=order_id)
    item = session.exec(
        select(OrderItem).where(
            OrderItem.id == item_id,
            OrderItem.order_id == order_id,
            OrderItem.owner_id == owner_id,
        )
    ).first()
    if item is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Ítem de orden no encontrado",
        )
    return item


def add_order_item(
    session: Session,
    owner_id: int,
    order_id: int,
    data: OrderItemCreate,
) -> OrderItem:
    """Agrega un ítem a una orden y recalcula automáticamente precio_total."""
    order = get_work_order(session, owner_id=owner_id, order_id=order_id)
    item = OrderItem(
        owner_id=owner_id,
        order_id=order.id,
        nombre=data.nombre.strip(),
        descripcion=_clean_optional_str(data.descripcion),
        precio=round(data.precio, 2),
    )
    session.add(item)
    session.flush()
    _recalculate_order_total(session, order)
    session.refresh(item)
    return item


def update_order_item(
    session: Session,
    owner_id: int,
    order_id: int,
    item_id: int,
    data: OrderItemUpdate,
) -> OrderItem:
    """Edita un ítem existente y recalcula automáticamente precio_total."""
    order = get_work_order(session, owner_id=owner_id, order_id=order_id)
    item = get_order_item(
        session,
        owner_id=owner_id,
        order_id=order_id,
        item_id=item_id,
    )
    updates = data.model_dump(exclude_unset=True)

    for field, value in updates.items():
        if field == "nombre" and value is not None:
            setattr(item, field, value.strip())
        elif field == "descripcion" and isinstance(value, str):
            setattr(item, field, _clean_optional_str(value))
        elif field == "precio" and value is not None:
            setattr(item, field, round(value, 2))
        else:
            setattr(item, field, value)

    session.add(item)
    session.flush()
    _recalculate_order_total(session, order)
    session.refresh(item)
    return item


def delete_order_item(
    session: Session,
    owner_id: int,
    order_id: int,
    item_id: int,
) -> None:
    """Elimina un ítem de una orden y recalcula automáticamente precio_total."""
    order = get_work_order(session, owner_id=owner_id, order_id=order_id)
    item = get_order_item(
        session,
        owner_id=owner_id,
        order_id=order_id,
        item_id=item_id,
    )
    session.delete(item)
    session.flush()
    _recalculate_order_total(session, order)
