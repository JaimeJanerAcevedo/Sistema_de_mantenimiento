from collections.abc import Generator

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
from app.modules.ordenes.models import OrderItem, WorkOrder  # noqa: F401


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


def test_create_list_and_search_clients(client: TestClient, session: Session) -> None:
    """Permite crear clientes, listarlos y buscarlos por nombre o documento."""
    user_a, headers_a = _create_user_and_headers(
        session,
        email="taller_a@example.com",
        business_name="Taller A",
    )

    resp_1 = client.post(
        "/api/clientes",
        json={
            "full_name": "Carlos Pérez",
            "document_id": "10203040",
            "phone": "3001112233",
            "email": "carlos@example.com",
            "address": "Calle 10 #20-30",
            "notes": "Cliente frecuente",
        },
        headers=headers_a,
    )
    assert resp_1.status_code == 201
    data_1 = resp_1.json()
    assert data_1["full_name"] == "Carlos Pérez"
    assert data_1["document_id"] == "10203040"
    assert data_1["owner_id"] == user_a.id

    resp_2 = client.post(
        "/api/clientes",
        json={
            "full_name": "María Gómez",
            "document_id": "99887766",
            "phone": "3112223344",
        },
        headers=headers_a,
    )
    assert resp_2.status_code == 201

    list_resp = client.get("/api/clientes", headers=headers_a)
    assert list_resp.status_code == 200
    assert len(list_resp.json()) == 2

    search_by_name = client.get("/api/clientes", params={"search": "maría"}, headers=headers_a)
    assert search_by_name.status_code == 200
    results_name = search_by_name.json()
    assert len(results_name) == 1
    assert results_name[0]["full_name"] == "María Gómez"

    search_by_doc = client.get("/api/clientes", params={"search": "102030"}, headers=headers_a)
    assert search_by_doc.status_code == 200
    results_doc = search_by_doc.json()
    assert len(results_doc) == 1
    assert results_doc[0]["document_id"] == "10203040"


def test_create_and_list_client_assets(client: TestClient, session: Session) -> None:
    """Permite asociar vehículos/equipos a un cliente y listarlos."""
    user_a, headers_a = _create_user_and_headers(
        session,
        email="taller_assets@example.com",
        business_name="Taller Assets",
    )

    client_resp = client.post(
        "/api/clientes",
        json={"full_name": "Juan Rodríguez", "document_id": "55443322"},
        headers=headers_a,
    )
    assert client_resp.status_code == 201
    client_id = client_resp.json()["id"]

    asset_resp = client.post(
        f"/api/clientes/{client_id}/assets",
        json={
            "asset_type": "moto",
            "brand": "Yamaha",
            "model": "MT-07",
            "year": 2023,
            "plate_or_serial": "ABC12D",
            "color": "Negro",
        },
        headers=headers_a,
    )
    assert asset_resp.status_code == 201
    asset_data = asset_resp.json()
    assert asset_data["owner_id"] == user_a.id
    assert asset_data["client_id"] == client_id
    assert asset_data["plate_or_serial"] == "ABC12D"

    assets_list_resp = client.get(f"/api/clientes/{client_id}/assets", headers=headers_a)
    assert assets_list_resp.status_code == 200
    assets_list = assets_list_resp.json()
    assert len(assets_list) == 1
    assert assets_list[0]["brand"] == "Yamaha"

    detail_resp = client.get(f"/api/clientes/{client_id}", headers=headers_a)
    assert detail_resp.status_code == 200
    assert len(detail_resp.json()["assets"]) == 1


def test_update_and_delete_client_and_asset(client: TestClient, session: Session) -> None:
    """Permite editar y eliminar clientes y sus vehículos/equipos."""
    _, headers_a = _create_user_and_headers(
        session,
        email="taller_crud@example.com",
        business_name="Taller CRUD",
    )

    client_id = client.post(
        "/api/clientes",
        json={"full_name": "Ana Torres", "phone": "3000000000"},
        headers=headers_a,
    ).json()["id"]

    update_client_resp = client.patch(
        f"/api/clientes/{client_id}",
        json={"phone": "3159998877", "notes": "Actualizada"},
        headers=headers_a,
    )
    assert update_client_resp.status_code == 200
    assert update_client_resp.json()["phone"] == "3159998877"

    asset_id = client.post(
        f"/api/clientes/{client_id}/assets",
        json={
            "asset_type": "vehiculo",
            "brand": "Toyota",
            "model": "Corolla",
            "plate_or_serial": "XYZ987",
        },
        headers=headers_a,
    ).json()["id"]

    update_asset_resp = client.patch(
        f"/api/clientes/{client_id}/assets/{asset_id}",
        json={"color": "Blanco", "year": 2022},
        headers=headers_a,
    )
    assert update_asset_resp.status_code == 200
    assert update_asset_resp.json()["color"] == "Blanco"
    assert update_asset_resp.json()["year"] == 2022

    del_asset_resp = client.delete(
        f"/api/clientes/{client_id}/assets/{asset_id}",
        headers=headers_a,
    )
    assert del_asset_resp.status_code == 204
    assert client.get(f"/api/clientes/{client_id}/assets", headers=headers_a).json() == []

    del_client_resp = client.delete(f"/api/clientes/{client_id}", headers=headers_a)
    assert del_client_resp.status_code == 204
    assert client.get(f"/api/clientes/{client_id}", headers=headers_a).status_code == 404


def test_multi_tenant_isolation(client: TestClient, session: Session) -> None:
    """Confirma que un usuario B no puede ver, editar ni agregar equipos a clientes de A."""
    _, headers_a = _create_user_and_headers(
        session,
        email="owner_a@example.com",
        business_name="Taller Owner A",
    )
    _, headers_b = _create_user_and_headers(
        session,
        email="owner_b@example.com",
        business_name="Taller Owner B",
    )

    client_a_id = client.post(
        "/api/clientes",
        json={"full_name": "Cliente Secreto A", "document_id": "77788899"},
        headers=headers_a,
    ).json()["id"]

    asset_a_id = client.post(
        f"/api/clientes/{client_a_id}/assets",
        json={
            "asset_type": "equipo",
            "brand": "Bosch",
            "model": "GWS 850",
            "plate_or_serial": "SER-001",
        },
        headers=headers_a,
    ).json()["id"]

    # Usuario B recibe listas vacías en listados generales
    assert client.get("/api/clientes", headers=headers_b).json() == []
    assert client.get("/api/clientes/assets", headers=headers_b).json() == []

    # Usuario B recibe 404 al intentar acceder, editar o eliminar el cliente de A
    assert client.get(f"/api/clientes/{client_a_id}", headers=headers_b).status_code == 404
    assert (
        client.patch(
            f"/api/clientes/{client_a_id}",
            json={"full_name": "Intruso"},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert client.delete(f"/api/clientes/{client_a_id}", headers=headers_b).status_code == 404

    # Usuario B recibe 404 al intentar listar, agregar, editar o eliminar equipos del cliente de A
    assert client.get(f"/api/clientes/{client_a_id}/assets", headers=headers_b).status_code == 404
    assert (
        client.post(
            f"/api/clientes/{client_a_id}/assets",
            json={
                "asset_type": "moto",
                "brand": "Honda",
                "model": "CB190R",
                "plate_or_serial": "HACK99",
            },
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.patch(
            f"/api/clientes/{client_a_id}/assets/{asset_a_id}",
            json={"color": "Rojo"},
            headers=headers_b,
        ).status_code
        == 404
    )
    assert (
        client.delete(
            f"/api/clientes/{client_a_id}/assets/{asset_a_id}",
            headers=headers_b,
        ).status_code
        == 404
    )
