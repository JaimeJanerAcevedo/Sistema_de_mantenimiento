from fastapi import HTTPException, status
from sqlalchemy import or_
from sqlmodel import Session, col, select

from app.modules.clientes.models import Asset, Client
from app.modules.clientes.schemas import (
    AssetCreate,
    AssetUpdate,
    ClientCreate,
    ClientUpdate,
)


def _clean_optional_str(value: str | None) -> str | None:
    """Limpia espacios en blanco en cadenas opcionales y convierte vacíos en None."""
    if value is None:
        return None
    cleaned = value.strip()
    return cleaned or None


def list_clients(
    session: Session,
    owner_id: int,
    search: str | None = None,
) -> list[Client]:
    """Lista los clientes del tenant con búsqueda opcional por nombre o documento."""
    statement = select(Client).where(Client.owner_id == owner_id)
    if search and search.strip():
        term = f"%{search.strip()}%"
        statement = statement.where(
            or_(
                col(Client.full_name).ilike(term),
                col(Client.document_id).ilike(term),
            )
        )
    statement = statement.order_by(col(Client.id).desc())
    return list(session.exec(statement).all())


def get_client(session: Session, owner_id: int, client_id: int) -> Client:
    """Obtiene un cliente por ID verificando que pertenezca al tenant."""
    client = session.exec(
        select(Client).where(Client.id == client_id, Client.owner_id == owner_id)
    ).first()
    if client is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Cliente no encontrado",
        )
    return client


def create_client(session: Session, owner_id: int, data: ClientCreate) -> Client:
    """Crea un nuevo cliente asociado al tenant autenticado."""
    client = Client(
        owner_id=owner_id,
        full_name=data.full_name.strip(),
        document_id=_clean_optional_str(data.document_id),
        phone=_clean_optional_str(data.phone),
        email=_clean_optional_str(data.email),
        address=_clean_optional_str(data.address),
        notes=_clean_optional_str(data.notes),
    )
    session.add(client)
    session.commit()
    session.refresh(client)
    return client


def update_client(
    session: Session,
    owner_id: int,
    client_id: int,
    data: ClientUpdate,
) -> Client:
    """Actualiza parcialmente un cliente del tenant autenticado."""
    client = get_client(session, owner_id=owner_id, client_id=client_id)
    updates = data.model_dump(exclude_unset=True)

    for field, value in updates.items():
        if field == "full_name" and value is not None:
            setattr(client, field, value.strip())
        elif isinstance(value, str):
            setattr(client, field, _clean_optional_str(value))
        else:
            setattr(client, field, value)

    session.add(client)
    session.commit()
    session.refresh(client)
    return client


def delete_client(session: Session, owner_id: int, client_id: int) -> None:
    """Elimina un cliente del tenant junto con sus vehículos/equipos asociados."""
    client = get_client(session, owner_id=owner_id, client_id=client_id)
    assets = list(
        session.exec(
            select(Asset).where(
                Asset.owner_id == owner_id,
                Asset.client_id == client_id,
            )
        ).all()
    )
    for asset in assets:
        session.delete(asset)
    session.delete(client)
    session.commit()


def list_assets(session: Session, owner_id: int) -> list[Asset]:
    """Lista todos los vehículos o equipos pertenecientes al tenant autenticado."""
    statement = (
        select(Asset)
        .where(Asset.owner_id == owner_id)
        .order_by(col(Asset.id).desc())
    )
    return list(session.exec(statement).all())


def list_client_assets(
    session: Session,
    owner_id: int,
    client_id: int,
) -> list[Asset]:
    """Lista los vehículos o equipos de un cliente tras validar su pertenencia."""
    get_client(session, owner_id=owner_id, client_id=client_id)
    statement = (
        select(Asset)
        .where(Asset.owner_id == owner_id, Asset.client_id == client_id)
        .order_by(col(Asset.id).desc())
    )
    return list(session.exec(statement).all())


def get_asset(
    session: Session,
    owner_id: int,
    client_id: int,
    asset_id: int,
) -> Asset:
    """Obtiene un vehículo o equipo validando el cliente y el aislamiento multi-tenant."""
    get_client(session, owner_id=owner_id, client_id=client_id)
    asset = session.exec(
        select(Asset).where(
            Asset.id == asset_id,
            Asset.client_id == client_id,
            Asset.owner_id == owner_id,
        )
    ).first()
    if asset is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Vehículo o equipo no encontrado",
        )
    return asset


def create_asset(
    session: Session,
    owner_id: int,
    client_id: int,
    data: AssetCreate,
) -> Asset:
    """Crea un vehículo o equipo para un cliente perteneciente al mismo tenant."""
    get_client(session, owner_id=owner_id, client_id=client_id)
    asset = Asset(
        owner_id=owner_id,
        client_id=client_id,
        asset_type=data.asset_type.strip(),
        brand=data.brand.strip(),
        model=data.model.strip(),
        year=data.year,
        plate_or_serial=data.plate_or_serial.strip(),
        color=_clean_optional_str(data.color),
        notes=_clean_optional_str(data.notes),
    )
    session.add(asset)
    session.commit()
    session.refresh(asset)
    return asset


def update_asset(
    session: Session,
    owner_id: int,
    client_id: int,
    asset_id: int,
    data: AssetUpdate,
) -> Asset:
    """Actualiza parcialmente un vehículo o equipo tras validar cliente y tenant."""
    asset = get_asset(
        session,
        owner_id=owner_id,
        client_id=client_id,
        asset_id=asset_id,
    )
    updates = data.model_dump(exclude_unset=True)

    for field, value in updates.items():
        if field in {"asset_type", "brand", "model", "plate_or_serial"} and value is not None:
            setattr(asset, field, value.strip())
        elif isinstance(value, str):
            setattr(asset, field, _clean_optional_str(value))
        else:
            setattr(asset, field, value)

    session.add(asset)
    session.commit()
    session.refresh(asset)
    return asset


def delete_asset(
    session: Session,
    owner_id: int,
    client_id: int,
    asset_id: int,
) -> None:
    """Elimina un vehículo o equipo tras validar cliente y tenant."""
    asset = get_asset(
        session,
        owner_id=owner_id,
        client_id=client_id,
        asset_id=asset_id,
    )
    session.delete(asset)
    session.commit()
