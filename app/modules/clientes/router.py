from typing import Annotated

from fastapi import APIRouter, Depends, Query, Response, status
from sqlmodel import Session

from app.core.database import get_session
from app.core.security import get_current_user
from app.modules.auth.models import User
from app.modules.clientes import service
from app.modules.clientes.models import Asset, Client
from app.modules.clientes.schemas import (
    AssetCreate,
    AssetResponse,
    AssetUpdate,
    ClientCreate,
    ClientDetailResponse,
    ClientResponse,
    ClientUpdate,
)

router = APIRouter(prefix="/api/clientes", tags=["Clientes"])

SessionDep = Annotated[Session, Depends(get_session)]
CurrentUserDep = Annotated[User, Depends(get_current_user)]


@router.get("", response_model=list[ClientResponse])
def get_clients(
    session: SessionDep,
    current_user: CurrentUserDep,
    search: Annotated[
        str | None,
        Query(description="Filtro opcional por nombre o documento del cliente"),
    ] = None,
) -> list[Client]:
    """Lista los clientes del taller autenticado con búsqueda opcional."""
    return service.list_clients(session, owner_id=current_user.id, search=search)


@router.post("", response_model=ClientResponse, status_code=status.HTTP_201_CREATED)
def post_client(
    payload: ClientCreate,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> Client:
    """Crea un nuevo cliente para el taller autenticado."""
    return service.create_client(session, owner_id=current_user.id, data=payload)


@router.get("/assets", response_model=list[AssetResponse])
def get_assets(
    session: SessionDep,
    current_user: CurrentUserDep,
) -> list[Asset]:
    """Lista todos los vehículos o equipos del taller autenticado."""
    return service.list_assets(session, owner_id=current_user.id)


@router.get("/{client_id}", response_model=ClientDetailResponse)
def get_client_detail(
    client_id: int,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> Client:
    """Obtiene el detalle de un cliente del taller autenticado."""
    return service.get_client(session, owner_id=current_user.id, client_id=client_id)


@router.patch("/{client_id}", response_model=ClientResponse)
def patch_client(
    client_id: int,
    payload: ClientUpdate,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> Client:
    """Actualiza parcialmente un cliente del taller autenticado."""
    return service.update_client(
        session,
        owner_id=current_user.id,
        client_id=client_id,
        data=payload,
    )


@router.delete("/{client_id}", status_code=status.HTTP_204_NO_CONTENT)
def remove_client(
    client_id: int,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> Response:
    """Elimina un cliente del taller autenticado."""
    service.delete_client(session, owner_id=current_user.id, client_id=client_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/{client_id}/assets", response_model=list[AssetResponse])
def get_client_assets(
    client_id: int,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> list[Asset]:
    """Lista los vehículos o equipos asociados a un cliente del taller autenticado."""
    return service.list_client_assets(
        session,
        owner_id=current_user.id,
        client_id=client_id,
    )


@router.post(
    "/{client_id}/assets",
    response_model=AssetResponse,
    status_code=status.HTTP_201_CREATED,
)
def post_client_asset(
    client_id: int,
    payload: AssetCreate,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> Asset:
    """Agrega un vehículo o equipo a un cliente del taller autenticado."""
    return service.create_asset(
        session,
        owner_id=current_user.id,
        client_id=client_id,
        data=payload,
    )


@router.patch("/{client_id}/assets/{asset_id}", response_model=AssetResponse)
def patch_client_asset(
    client_id: int,
    asset_id: int,
    payload: AssetUpdate,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> Asset:
    """Actualiza un vehículo o equipo de un cliente del taller autenticado."""
    return service.update_asset(
        session,
        owner_id=current_user.id,
        client_id=client_id,
        asset_id=asset_id,
        data=payload,
    )


@router.delete(
    "/{client_id}/assets/{asset_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def remove_client_asset(
    client_id: int,
    asset_id: int,
    session: SessionDep,
    current_user: CurrentUserDep,
) -> Response:
    """Elimina un vehículo o equipo de un cliente del taller autenticado."""
    service.delete_asset(
        session,
        owner_id=current_user.id,
        client_id=client_id,
        asset_id=asset_id,
    )
    return Response(status_code=status.HTTP_204_NO_CONTENT)
