from collections.abc import Generator
from datetime import UTC, datetime, timedelta

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.core.database import get_session
from app.core.security import create_access_token
from app.main import app
from app.modules.auth.models import User
from app.modules.clientes.models import Asset, Client  # noqa: F401
from app.modules.ordenes.models import OrderItem, OrderStatus, WorkOrder  # noqa: F401


@pytest.fixture(name="session")
def session_fixture() -> Generator[Session]:
    """Crea una base de datos SQLite en memoria aislada por cada prueba."""
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )

    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()

    SQLModel.metadata.create_all(engine)
    with Session(engine) as session:
        yield session
    SQLModel.metadata.drop_all(engine)


@pytest.fixture(name="client")
def client_fixture(session: Session) -> Generator[TestClient]:
    """Provee un TestClient de FastAPI usando la sesión en memoria."""

    def get_session_override() -> Generator[Session]:
        yield session

    app.dependency_overrides[get_session] = get_session_override
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def _create_user_and_headers(
    session: Session,
    email: str,
    business_name: str,
) -> tuple[User, dict[str, str]]:
    """Crea un usuario de prueba en BD y devuelve sus headers Bearer JWT."""
    user = User(
        email=email,
        hashed_password="not-used-directly-in-jwt-tests",
        business_name=business_name,
        is_active=True,
    )
    session.add(user)
    session.commit()
    session.refresh(user)

    token = create_access_token(subject=user.id, extra_claims={"email": user.email})
    return user, {"Authorization": f"Bearer {token}"}


def _create_client_and_asset(
    test_client: TestClient,
    headers: dict[str, str],
    full_name: str,
    plate_or_serial: str,
) -> tuple[int, int]:
    """Crea un cliente y un equipo/vehículo asociado usando la API."""
    client_resp = test_client.post(
        "/api/clientes",
        json={"full_name": full_name, "phone": "3001112233"},
        headers=headers,
    )
    assert client_resp.status_code == 201
    client_id = client_resp.json()["id"]

    asset_resp = test_client.post(
        f"/api/clientes/{client_id}/assets",
        json={
            "asset_type": "moto",
            "brand": "Yamaha",
            "model": "FZ25",
            "plate_or_serial": plate_or_serial,
        },
        headers=headers,
    )
    assert asset_resp.status_code == 201
    asset_id = asset_resp.json()["id"]
    return client_id, asset_id


def test_create_order_with_multiple_items_and_total_calculation(
    client: TestClient,
    session: Session,
) -> None:
    """Crea una orden con múltiples ítems y verifica el cálculo exacto de precio_total."""
    user_a, headers_a = _create_user_and_headers(
        session,
        email="taller_ordenes@example.com",
        business_name="Taller Órdenes",
    )
    client_id, asset_id = _create_client_and_asset(
        client,
        headers_a,
        full_name="Carlos Méndez",
        plate_or_serial="XYZ12A",
    )

    resp = client.post(
        "/api/ordenes",
        json={
            "client_id": client_id,
            "asset_id": asset_id,
            "titulo": "Mantenimiento preventivo 10.000 km",
            "diagnostico_general": "Ruido leve en cadena y aceite oscuro",
            "items": [
                {
                    "nombre": "Cambio de aceite",
                    "descripcion": "Aceite sintético 10W40",
                    "precio": 65000.50,
                },
                {
                    "nombre": "Kit de arrastre",
                    "descripcion": "Piñón, corona y cadena reforzada",
                    "precio": 180000.25,
                },
                {
                    "nombre": "Mano de obra",
                    "precio": 55000.00,
                },
            ],
        },
        headers=headers_a,
    )
    assert resp.status_code == 201
    data = resp.json()
    assert data["owner_id"] == user_a.id
    assert data["client_id"] == client_id
    assert data["asset_id"] == asset_id
    assert data["estado"] == OrderStatus.BORRADOR.value
    assert data["estado_pago"] == "NO_PAGADO"
    assert len(data["items"]) == 3
    assert data["precio_total"] == pytest.approx(300000.75)


def test_add_update_and_delete_items_recalculates_total(
    client: TestClient,
    session: Session,
) -> None:
    """Agregar, editar y eliminar ítems recalcula precio_total automáticamente."""
    _, headers_a = _create_user_and_headers(
        session,
        email="taller_items@example.com",
        business_name="Taller Ítems",
    )
    client_id, _ = _create_client_and_asset(
        client,
        headers_a,
        full_name="Laura Gómez",
        plate_or_serial="ABC98Z",
    )

    order_resp = client.post(
        "/api/ordenes",
        json={
            "client_id": client_id,
            "titulo": "Revisión general sin equipo específico",
            "items": [{"nombre": "Diagnóstico inicial", "precio": 40000.0}],
        },
        headers=headers_a,
    )
    assert order_resp.status_code == 201
    order = order_resp.json()
    order_id = order["id"]
    first_item_id = order["items"][0]["id"]
    assert order["precio_total"] == pytest.approx(40000.0)

    # Agregar segundo ítem
    add_resp = client.post(
        f"/api/ordenes/{order_id}/items",
        json={
            "nombre": "Cambio de pastillas",
            "descripcion": "Pastillas delanteras",
            "precio": 85500.5,
        },
        headers=headers_a,
    )
    assert add_resp.status_code == 201
    second_item_id = add_resp.json()["id"]

    detail_after_add = client.get(f"/api/ordenes/{order_id}", headers=headers_a).json()
    assert len(detail_after_add["items"]) == 2
    assert detail_after_add["precio_total"] == pytest.approx(125500.5)

    # Editar precio del primer ítem
    patch_item_resp = client.patch(
        f"/api/ordenes/{order_id}/items/{first_item_id}",
        json={"precio": 50000.0},
        headers=headers_a,
    )
    assert patch_item_resp.status_code == 200
    assert patch_item_resp.json()["precio"] == pytest.approx(50000.0)

    detail_after_edit = client.get(f"/api/ordenes/{order_id}", headers=headers_a).json()
    assert detail_after_edit["precio_total"] == pytest.approx(135500.5)

    # Eliminar segundo ítem
    del_resp = client.delete(
        f"/api/ordenes/{order_id}/items/{second_item_id}",
        headers=headers_a,
    )
    assert del_resp.status_code == 204

    detail_after_delete = client.get(f"/api/ordenes/{order_id}", headers=headers_a).json()
    assert len(detail_after_delete["items"]) == 1
    assert detail_after_delete["precio_total"] == pytest.approx(50000.0)


def test_filter_orders_by_status_client_name_and_dates(
    client: TestClient,
    session: Session,
) -> None:
    """Valida el filtrado combinado por estado, client_id, nombre_cliente y rango de fechas."""
    _, headers_a = _create_user_and_headers(
        session,
        email="taller_filtros@example.com",
        business_name="Taller Filtros",
    )
    client_ana_id, _ = _create_client_and_asset(
        client,
        headers_a,
        full_name="Ana María Torres",
        plate_or_serial="ANA001",
    )
    client_pedro_id, _ = _create_client_and_asset(
        client,
        headers_a,
        full_name="Pedro Ramírez",
        plate_or_serial="PED002",
    )

    order_1_id = client.post(
        "/api/ordenes",
        json={"client_id": client_ana_id, "titulo": "Orden enero Ana"},
        headers=headers_a,
    ).json()["id"]
    order_2_id = client.post(
        "/api/ordenes",
        json={"client_id": client_ana_id, "titulo": "Orden febrero Ana"},
        headers=headers_a,
    ).json()["id"]
    order_3_id = client.post(
        "/api/ordenes",
        json={"client_id": client_pedro_id, "titulo": "Orden febrero Pedro"},
        headers=headers_a,
    ).json()["id"]

    # Transicionar order_2 a COTIZACION y order_3 a EN_PROCESO
    assert client.post(f"/api/ordenes/{order_2_id}/cotizar", headers=headers_a).status_code == 200
    assert client.post(f"/api/ordenes/{order_3_id}/cotizar", headers=headers_a).status_code == 200
    assert client.post(f"/api/ordenes/{order_3_id}/iniciar", headers=headers_a).status_code == 200

    # Ajustar fechas de creación directamente en BD para probar el rango de fechas
    db_order_1 = session.get(WorkOrder, order_1_id)
    db_order_2 = session.get(WorkOrder, order_2_id)
    db_order_3 = session.get(WorkOrder, order_3_id)
    assert db_order_1 and db_order_2 and db_order_3

    db_order_1.created_at = datetime(2026, 1, 10, 10, 0, tzinfo=UTC)
    db_order_2.created_at = datetime(2026, 2, 15, 14, 30, tzinfo=UTC)
    db_order_3.created_at = datetime(2026, 2, 20, 18, 0, tzinfo=UTC)
    session.add_all([db_order_1, db_order_2, db_order_3])
    session.commit()

    # Filtro por estado
    by_status = client.get(
        "/api/ordenes",
        params={"estado": "COTIZACION"},
        headers=headers_a,
    )
    assert by_status.status_code == 200
    assert [o["id"] for o in by_status.json()] == [order_2_id]

    # Filtro por nombre_cliente (parcial, insensible a mayúsculas)
    by_name = client.get(
        "/api/ordenes",
        params={"nombre_cliente": "maría"},
        headers=headers_a,
    )
    assert by_name.status_code == 200
    assert {o["id"] for o in by_name.json()} == {order_1_id, order_2_id}

    # Filtro por client_id
    by_client_id = client.get(
        "/api/ordenes",
        params={"client_id": client_pedro_id},
        headers=headers_a,
    )
    assert by_client_id.status_code == 200
    assert [o["id"] for o in by_client_id.json()] == [order_3_id]

    # Filtro por rango de fechas
    by_dates = client.get(
        "/api/ordenes",
        params={"fecha_inicio": "2026-02-01", "fecha_fin": "2026-02-18"},
        headers=headers_a,
    )
    assert by_dates.status_code == 200
    assert [o["id"] for o in by_dates.json()] == [order_2_id]

    # Filtros combinados: nombre_cliente + estado + fechas
    combined = client.get(
        "/api/ordenes",
        params={
            "nombre_cliente": "ANA",
            "estado": "COTIZACION",
            "fecha_inicio": "2026-02-01",
            "fecha_fin": "2026-02-28",
        },
        headers=headers_a,
    )
    assert combined.status_code == 200
    assert [o["id"] for o in combined.json()] == [order_2_id]


def test_order_status_transitions_and_updated_at(
    client: TestClient,
    session: Session,
) -> None:
    """Valida el flujo BORRADOR -> COTIZACION -> EN_PROCESO -> ENTREGADO y rechaza saltos."""
    _, headers_a = _create_user_and_headers(
        session,
        email="taller_estados@example.com",
        business_name="Taller Estados",
    )
    client_id, _ = _create_client_and_asset(
        client,
        headers_a,
        full_name="Sofía Vargas",
        plate_or_serial="SOF123",
    )

    order_id = client.post(
        "/api/ordenes",
        json={"client_id": client_id, "titulo": "Sincronización motor"},
        headers=headers_a,
    ).json()["id"]

    # Forzar updated_at en el pasado para verificar que se actualiza al transicionar
    db_order = session.get(WorkOrder, order_id)
    assert db_order is not None
    old_updated_at = datetime.now(UTC) - timedelta(hours=2)
    db_order.updated_at = old_updated_at
    session.add(db_order)
    session.commit()

    # Salto inválido: BORRADOR -> ENTREGADO
    invalid_jump = client.patch(
        f"/api/ordenes/{order_id}/estado",
        json={"estado": "ENTREGADO"},
        headers=headers_a,
    )
    assert invalid_jump.status_code == 400

    # BORRADOR -> COTIZACION
    step_1 = client.post(f"/api/ordenes/{order_id}/cotizar", headers=headers_a)
    assert step_1.status_code == 200
    assert step_1.json()["estado"] == "COTIZACION"
    step_1_updated = datetime.fromisoformat(step_1.json()["updated_at"])
    assert step_1_updated.replace(tzinfo=None) > old_updated_at.replace(tzinfo=None)

    # COTIZACION -> EN_PROCESO (usando PATCH /estado)
    step_2 = client.patch(
        f"/api/ordenes/{order_id}/estado",
        json={"estado": "EN_PROCESO"},
        headers=headers_a,
    )
    assert step_2.status_code == 200
    assert step_2.json()["estado"] == "EN_PROCESO"

    # EN_PROCESO -> ENTREGADO
    step_3 = client.post(f"/api/ordenes/{order_id}/entregar", headers=headers_a)
    assert step_3.status_code == 200
    assert step_3.json()["estado"] == "ENTREGADO"

    # Retroceso inválido desde ENTREGADO
    invalid_back = client.patch(
        f"/api/ordenes/{order_id}/estado",
        json={"estado": "EN_PROCESO"},
        headers=headers_a,
    )
    assert invalid_back.status_code == 400


def test_multi_tenant_isolation_between_users(
    client: TestClient,
    session: Session,
) -> None:
    """Confirma aislamiento total de órdenes, ítems, clientes y equipos entre usuario A y B."""
    _, headers_a = _create_user_and_headers(
        session,
        email="owner_ordenes_a@example.com",
        business_name="Taller A",
    )
    _, headers_b = _create_user_and_headers(
        session,
        email="owner_ordenes_b@example.com",
        business_name="Taller B",
    )

    client_a_id, asset_a_id = _create_client_and_asset(
        client,
        headers_a,
        full_name="Cliente Privado A",
        plate_or_serial="AAA111",
    )
    client_b_id, _ = _create_client_and_asset(
        client,
        headers_b,
        full_name="Cliente Privado B",
        plate_or_serial="BBB222",
    )

    order_a = client.post(
        "/api/ordenes",
        json={
            "client_id": client_a_id,
            "asset_id": asset_a_id,
            "titulo": "Orden confidencial A",
            "items": [{"nombre": "Servicio A", "precio": 100000.0}],
        },
        headers=headers_a,
    ).json()
    order_a_id = order_a["id"]
    item_a_id = order_a["items"][0]["id"]

    # Usuario B no ve las órdenes de A
    assert client.get("/api/ordenes", headers=headers_b).json() == []
    assert client.get(f"/api/ordenes/{order_a_id}", headers=headers_b).status_code == 404

    # Usuario B no puede editar, eliminar ni transicionar la orden de A
    assert (
        client.patch(
            f"/api/ordenes/{order_a_id}",
            json={"titulo": "Hackeada"},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.post(f"/api/ordenes/{order_a_id}/cotizar", headers=headers_b).status_code == 404
    )
    assert client.delete(f"/api/ordenes/{order_a_id}", headers=headers_b).status_code == 404

    # Usuario B no puede agregar, editar ni eliminar ítems de la orden de A
    assert (
        client.post(
            f"/api/ordenes/{order_a_id}/items",
            json={"nombre": "Ítem intruso", "precio": 5000.0},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/ordenes/{order_a_id}/items/{item_a_id}",
            json={"precio": 1.0},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/ordenes/{order_a_id}/items/{item_a_id}",
            headers=headers_b,
        ).status_code
        == 404
    )

    # Usuario B no puede crear una orden usando client_id o asset_id de A
    assert (
        client.post(
            "/api/ordenes",
            json={"client_id": client_a_id, "titulo": "Intento con cliente ajeno"},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.post(
            "/api/ordenes",
            json={
                "client_id": client_b_id,
                "asset_id": asset_a_id,
                "titulo": "Intento con equipo ajeno",
            },
            headers=headers_b,
        ).status_code
        == 404
    )

    # Usuario B no puede reasignar su propia orden a un cliente o equipo de A
    order_b_id = client.post(
        "/api/ordenes",
        json={"client_id": client_b_id, "titulo": "Orden legítima B"},
        headers=headers_b,
    ).json()["id"]

    assert (
        client.patch(
            f"/api/ordenes/{order_b_id}",
            json={"client_id": client_a_id},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/ordenes/{order_b_id}",
            json={"asset_id": asset_a_id},
            headers=headers_b,
        ).status_code
        == 404
    )


def test_order_pdf_private_public_and_invalid_token(
    client: TestClient,
    session: Session,
) -> None:
    """Verifica generación de PDF en endpoint privado, público por token y 404 para token inválido."""
    _, headers_a = _create_user_and_headers(
        session,
        email="taller_pdf@example.com",
        business_name="Taller Mecánico PDF",
    )
    _, headers_b = _create_user_and_headers(
        session,
        email="otro_taller_pdf@example.com",
        business_name="Otro Taller",
    )

    client_id, asset_id = _create_client_and_asset(
        client,
        headers_a,
        full_name="Andrés Felipe Castro",
        plate_or_serial="PDF99X",
    )

    create_resp = client.post(
        "/api/ordenes",
        json={
            "client_id": client_id,
            "asset_id": asset_id,
            "titulo": "Mantenimiento integral y frenos",
            "diagnostico_general": "Desgaste en pastillas delanteras y cambio de aceite requerido.",
            "items": [
                {
                    "nombre": "Cambio de aceite sintético",
                    "descripcion": "Aceite 10W40 + filtro original",
                    "precio": 95000.0,
                },
                {
                    "nombre": "Pastillas de freno",
                    "descripcion": "Juego delantero cerámico",
                    "precio": 120000.0,
                },
            ],
        },
        headers=headers_a,
    )
    assert create_resp.status_code == 201
    order = create_resp.json()
    order_id = order["id"]
    public_token = order["public_token"]
    assert isinstance(public_token, str) and len(public_token) >= 16

    # 1. Endpoint privado (con JWT del propietario)
    private_pdf = client.get(f"/api/ordenes/{order_id}/pdf", headers=headers_a)
    assert private_pdf.status_code == 200
    assert private_pdf.headers["content-type"].startswith("application/pdf")
    assert private_pdf.content.startswith(b"%PDF")

    # Otro tenant no puede descargar el PDF por el endpoint privado
    forbidden_pdf = client.get(f"/api/ordenes/{order_id}/pdf", headers=headers_b)
    assert forbidden_pdf.status_code == 404

    # 2. Endpoint público por public_token (sin JWT)
    public_pdf = client.get(f"/api/ordenes/public/{public_token}/pdf")
    assert public_pdf.status_code == 200
    assert public_pdf.headers["content-type"].startswith("application/pdf")
    assert public_pdf.content.startswith(b"%PDF")

    # 3. Enlace PDF incluido en WhatsApp al cotizar y al entregar
    quote_resp = client.post(f"/api/ordenes/{order_id}/cotizar", headers=headers_a)
    assert quote_resp.status_code == 200
    assert f"/api/ordenes/public/{public_token}/pdf" in (quote_resp.json()["whatsapp_url"] or "")

    assert client.post(f"/api/ordenes/{order_id}/iniciar", headers=headers_a).status_code == 200
    deliver_resp = client.post(f"/api/ordenes/{order_id}/entregar", headers=headers_a)
    assert deliver_resp.status_code == 200
    assert f"/api/ordenes/public/{public_token}/pdf" in (deliver_resp.json()["whatsapp_url"] or "")

    # Recibo de entrega también genera PDF válido por token público
    delivered_pdf = client.get(f"/api/ordenes/public/{public_token}/pdf")
    assert delivered_pdf.status_code == 200
    assert delivered_pdf.headers["content-type"].startswith("application/pdf")
    assert delivered_pdf.content.startswith(b"%PDF")

    # 4. Token inventado devuelve 404
    invalid_pdf = client.get("/api/ordenes/public/token-inventado-inexistente-123/pdf")
    assert invalid_pdf.status_code == 404
