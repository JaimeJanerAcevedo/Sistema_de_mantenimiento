from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class ClientBase(BaseModel):
    """Campos base compartidos para la gestión de clientes."""

    full_name: str = Field(..., min_length=2, max_length=150)
    document_id: str | None = Field(default=None, max_length=50)
    phone: str | None = Field(default=None, max_length=30)
    email: str | None = Field(default=None, max_length=255)
    address: str | None = Field(default=None, max_length=255)
    notes: str | None = None


class ClientCreate(ClientBase):
    """Esquema de entrada para crear un cliente."""


class ClientUpdate(BaseModel):
    """Esquema de entrada para actualizar parcialmente un cliente."""

    full_name: str | None = Field(default=None, min_length=2, max_length=150)
    document_id: str | None = Field(default=None, max_length=50)
    phone: str | None = Field(default=None, max_length=30)
    email: str | None = Field(default=None, max_length=255)
    address: str | None = Field(default=None, max_length=255)
    notes: str | None = None


class AssetBase(BaseModel):
    """Campos base compartidos para vehículos o equipos de un cliente."""

    asset_type: str = Field(default="vehiculo", min_length=1, max_length=50)
    brand: str = Field(..., min_length=1, max_length=100)
    model: str = Field(..., min_length=1, max_length=100)
    year: int | None = Field(default=None, ge=1900, le=2100)
    plate_or_serial: str = Field(..., min_length=1, max_length=100)
    color: str | None = Field(default=None, max_length=50)
    notes: str | None = None


class AssetCreate(AssetBase):
    """Esquema de entrada para registrar un vehículo o equipo."""


class AssetUpdate(BaseModel):
    """Esquema de entrada para actualizar parcialmente un vehículo o equipo."""

    asset_type: str | None = Field(default=None, min_length=1, max_length=50)
    brand: str | None = Field(default=None, min_length=1, max_length=100)
    model: str | None = Field(default=None, min_length=1, max_length=100)
    year: int | None = Field(default=None, ge=1900, le=2100)
    plate_or_serial: str | None = Field(default=None, min_length=1, max_length=100)
    color: str | None = Field(default=None, max_length=50)
    notes: str | None = None


class AssetResponse(AssetBase):
    """Esquema de salida de un vehículo o equipo."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    client_id: int
    created_at: datetime


class ClientResponse(ClientBase):
    """Esquema de salida de un cliente."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    owner_id: int
    created_at: datetime


class ClientDetailResponse(ClientResponse):
    """Esquema de salida de un cliente incluyendo sus vehículos o equipos."""

    assets: list[AssetResponse] = Field(default_factory=list)
