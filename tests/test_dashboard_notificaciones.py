from collections.abc import Generator
from unittest.mock import MagicMock, patch
from urllib.parse import parse_qs, unquote, urlparse

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import event
from sqlalchemy.pool import StaticPool
from sqlmodel import Session, SQLModel, create_engine

from app.core.config import settings
from app.core.database import get_session
from app.core.security import create_access_token
from app.main import app
from app.modules.auth.models import User
from app.modules.clientes.models import Asset, Client
from app.modules.notificaciones import service as notificaciones_service
from app.modules.notificaciones.schemas import NotificationType
from app.modules.ordenes.models import OrderItem, OrderStatus, WorkOrder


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
    phone: str,
    email: str | None = None,
    plate_or_serial: str = "ABC123",
) -> tuple[int, int]:
    """Crea un cliente y un equipo/vehículo asociado usando la API."""
    client_resp = test_client.post(
        "/api/clientes",
        json={
            "full_name": full_name,
            "phone": phone,
            "email": email,
        },
        headers=headers,
    )
    assert client_resp.status_code == 201
    client_id = client_resp.json()["id"]

    asset_resp = test_client.post(
        f"/api/clientes/{client_id}/assets",
        json={
            "asset_type": "moto",
            "brand": "Yamaha",
            "model": "MT-03",
            "year": 2024,
            "plate_or_serial": plate_or_serial,
        },
        headers=headers,
    )
    assert asset_resp.status_code == 201
    asset_id = asset_resp.json()["id"]
    return client_id, asset_id


def test_dashboard_metrics_isolated_by_owner(
    client: TestClient,
    session: Session,
) -> None:
    """Valida que GET /api/dashboard/metrics devuelva conteos exactos y aislados por owner_id."""
    _, headers_a = _create_user_and_headers(
        session,
        email="dash_a@example.com",
        business_name="Taller Alfa",
    )
    _, headers_b = _create_user_and_headers(
        session,
        email="dash_b@example.com",
        business_name="Taller Beta",
    )
    _, headers_empty = _create_user_and_headers(
        session,
        email="dash_empty@example.com",
        business_name="Taller Vacío",
    )

    # Tenant A: 2 clientes y 5 órdenes (2 BORRADOR, 1 COTIZACION, 1 EN_PROCESO, 1 ENTREGADO)
    client_a1, asset_a1 = _create_client_and_asset(
        client,
        headers_a,
        full_name="Cliente A1",
        phone="3001112233",
        plate_or_serial="AAA111",
    )
    client_a2, _ = _create_client_and_asset(
        client,
        headers_a,
        full_name="Cliente A2",
        phone="3002223344",
        plate_or_serial="AAA222",
    )

    # 2 órdenes en BORRADOR
    for idx in range(2):
        resp = client.post(
            "/api/ordenes",
            json={"client_id": client_a1, "asset_id": asset_a1, "titulo": f"Borrador {idx}"},
            headers=headers_a,
        )
        assert resp.status_code == 201

    # 1 orden en COTIZACION
    order_cot_id = client.post(
        "/api/ordenes",
        json={"client_id": client_a1, "titulo": "Orden cotizada"},
        headers=headers_a,
    ).json()["id"]
    assert client.post(f"/api/ordenes/{order_cot_id}/cotizar", headers=headers_a).status_code == 200

    # 1 orden en EN_PROCESO
    order_proc_id = client.post(
        "/api/ordenes",
        json={"client_id": client_a2, "titulo": "Orden en proceso"},
        headers=headers_a,
    ).json()["id"]
    assert client.post(f"/api/ordenes/{order_proc_id}/cotizar", headers=headers_a).status_code == 200
    assert client.post(f"/api/ordenes/{order_proc_id}/iniciar", headers=headers_a).status_code == 200

    # 1 orden en ENTREGADO
    order_done_id = client.post(
        "/api/ordenes",
        json={"client_id": client_a2, "titulo": "Orden entregada"},
        headers=headers_a,
    ).json()["id"]
    assert client.post(f"/api/ordenes/{order_done_id}/cotizar", headers=headers_a).status_code == 200
    assert client.post(f"/api/ordenes/{order_done_id}/iniciar", headers=headers_a).status_code == 200
    assert (
        client.post(f"/api/ordenes/{order_done_id}/entregar", headers=headers_a).status_code == 200
    )

    # Tenant B: 1 cliente y 1 orden en BORRADOR
    client_b1, _ = _create_client_and_asset(
        client,
        headers_b,
        full_name="Cliente B1",
        phone="3109998877",
        plate_or_serial="BBB111",
    )
    assert (
        client.post(
            "/api/ordenes",
            json={"client_id": client_b1, "titulo": "Orden B"},
            headers=headers_b,
        ).status_code
        == 201
    )

    # Verificar métricas de Tenant A
    metrics_a = client.get("/api/dashboard/metrics", headers=headers_a)
    assert metrics_a.status_code == 200
    assert metrics_a.json() == {
        "sin_cotizar": 2,
        "cotizadas_esperando": 1,
        "en_proceso": 1,
        "completadas": 1,
        "total_clientes": 2,
    }

    # Verificar métricas de Tenant B
    metrics_b = client.get("/api/dashboard/metrics", headers=headers_b)
    assert metrics_b.status_code == 200
    assert metrics_b.json() == {
        "sin_cotizar": 1,
        "cotizadas_esperando": 0,
        "en_proceso": 0,
        "completadas": 0,
        "total_clientes": 1,
    }

    # Verificar métricas de Tenant vacío
    metrics_empty = client.get("/api/dashboard/metrics", headers=headers_empty)
    assert metrics_empty.status_code == 200
    assert metrics_empty.json() == {
        "sin_cotizar": 0,
        "cotizadas_esperando": 0,
        "en_proceso": 0,
        "completadas": 0,
        "total_clientes": 0,
    }


def test_whatsapp_link_generation_with_items_and_delivery() -> None:
    """Valida el formato del enlace wa.me con desglose de ítems en cotización y aviso en entrega."""
    client_obj = Client(
        id=1,
        owner_id=1,
        full_name="Andrés Felipe",
        phone="+57 (300) 555-0199",
        email="andres@example.com",
    )
    asset_obj = Asset(
        id=1,
        owner_id=1,
        client_id=1,
        asset_type="moto",
        brand="Honda",
        model="CB190R",
        year=2023,
        plate_or_serial="MTO89F",
    )
    order_obj = WorkOrder(
        id=42,
        owner_id=1,
        client_id=1,
        asset_id=1,
        titulo="Mantenimiento 15.000 km",
        precio_total=245000.0,
        estado=OrderStatus.COTIZACION,
        items=[
            OrderItem(
                id=1,
                owner_id=1,
                order_id=42,
                nombre="Cambio de aceite",
                descripcion="Motul 7100",
                precio=95000.0,
            ),
            OrderItem(
                id=2,
                owner_id=1,
                order_id=42,
                nombre="Kit de frenos",
                precio=150000.0,
            ),
        ],
    )

    quote_url, _ = notificaciones_service.generate_order_whatsapp_link(
        order=order_obj,
        client=client_obj,
        notification_type=NotificationType.COTIZACION,
        asset=asset_obj,
        business_name="MotoTaller Central",
    )
    assert quote_url is not None
    assert quote_url.startswith("https://wa.me/573005550199?text=")

    parsed_quote = urlparse(quote_url)
    quote_text = unquote(parse_qs(parsed_quote.query)["text"][0])
    assert "Andrés Felipe" in quote_text
    assert "MotoTaller Central" in quote_text
    assert "Honda CB190R" in quote_text
    assert "MTO89F" in quote_text
    assert "Cambio de aceite (Motul 7100): $95,000.00" in quote_text
    assert "Kit de frenos: $150,000.00" in quote_text
    assert "Total: $245,000.00" in quote_text

    delivery_url, _ = notificaciones_service.generate_order_whatsapp_link(
        order=order_obj,
        client=client_obj,
        notification_type=NotificationType.ENTREGA,
        asset=asset_obj,
        business_name="MotoTaller Central",
    )
    assert delivery_url is not None
    assert delivery_url.startswith("https://wa.me/573005550199?text=")

    parsed_delivery = urlparse(delivery_url)
    delivery_text = unquote(parse_qs(parsed_delivery.query)["text"][0])
    assert "ya puede recoger su vehículo/equipo" in delivery_text
    assert "Total a pagar: $245,000.00" in delivery_text


def test_order_transitions_cotizar_and_entregar_return_notifications(
    client: TestClient,
    session: Session,
    monkeypatch: pytest.MonkeyPatch,
) -> None:
    """Valida que cotizar y entregar devuelvan la orden, whatsapp_url y estado de correo limpio."""
    monkeypatch.setattr(settings, "SMTP_USER", "")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "")

    _, headers_a = _create_user_and_headers(
        session,
        email="notif_taller@example.com",
        business_name="Taller Express",
    )
    _, headers_b = _create_user_and_headers(
        session,
        email="notif_otro@example.com",
        business_name="Otro Taller",
    )
    client_id, asset_id = _create_client_and_asset(
        client,
        headers_a,
        full_name="Mariana López",
        phone="+57 311-222-3344",
        email="mariana@example.com",
        plate_or_serial="MAR45G",
    )

    order_resp = client.post(
        "/api/ordenes",
        json={
            "client_id": client_id,
            "asset_id": asset_id,
            "titulo": "Ajuste de suspensión",
            "items": [
                {"nombre": "Retenes de barra", "precio": 70000.0},
                {"nombre": "Mano de obra", "precio": 50000.0},
            ],
        },
        headers=headers_a,
    )
    assert order_resp.status_code == 201
    order_id = order_resp.json()["id"]

    # Transición a COTIZACION sin credenciales SMTP configuradas
    quote_resp = client.post(f"/api/ordenes/{order_id}/cotizar", headers=headers_a)
    assert quote_resp.status_code == 200
    quote_data = quote_resp.json()
    assert quote_data["estado"] == "COTIZACION"
    assert quote_data["precio_total"] == pytest.approx(120000.0)
    assert quote_data["whatsapp_url"].startswith("https://wa.me/573112223344?text=")
    assert quote_data["email_status"]["sent"] is False
    assert quote_data["email_status"]["status"] == "SKIPPED"

    quote_decoded = unquote(quote_data["whatsapp_url"])
    assert "Retenes de barra" in quote_decoded
    assert "Mano de obra" in quote_decoded
    assert "$120,000.00" in quote_decoded

    # Avanzar a EN_PROCESO
    assert client.post(f"/api/ordenes/{order_id}/iniciar", headers=headers_a).status_code == 200

    # Transición a ENTREGADO con SMTP simulado correctamente configurado
    monkeypatch.setattr(settings, "SMTP_HOST", "smtp.test.local")
    monkeypatch.setattr(settings, "SMTP_PORT", 587)
    monkeypatch.setattr(settings, "SMTP_USER", "taller@test.local")
    monkeypatch.setattr(settings, "SMTP_PASSWORD", "secret")
    monkeypatch.setattr(settings, "SMTP_FROM_EMAIL", "taller@test.local")

    mock_smtp_instance = MagicMock()
    mock_smtp_cls = MagicMock()
    mock_smtp_cls.return_value.__enter__.return_value = mock_smtp_instance

    with patch("app.modules.notificaciones.service.smtplib.SMTP", mock_smtp_cls):
        deliver_resp = client.post(f"/api/ordenes/{order_id}/entregar", headers=headers_a)

    assert deliver_resp.status_code == 200
    deliver_data = deliver_resp.json()
    assert deliver_data["estado"] == "ENTREGADO"
    assert deliver_data["whatsapp_url"].startswith("https://wa.me/573112223344?text=")
    assert deliver_data["email_status"]["sent"] is True
    assert deliver_data["email_status"]["status"] == "SENT"
    mock_smtp_instance.login.assert_called_once_with("taller@test.local", "secret")
    mock_smtp_instance.send_message.assert_called_once()

    deliver_decoded = unquote(deliver_data["whatsapp_url"])
    assert "ya puede recoger su vehículo/equipo" in deliver_decoded
    assert "$120,000.00" in deliver_decoded

    # Endpoint directo de notificaciones y aislamiento multi-tenant
    direct_resp = client.post(
        f"/api/notificaciones/ordenes/{order_id}",
        json={"tipo": "ENTREGA"},
        headers=headers_b,
    )
    assert direct_resp.status_code == 404
