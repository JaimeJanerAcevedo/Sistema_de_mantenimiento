from datetime import UTC, datetime

from sqlmodel import Field, Relationship, SQLModel


class Client(SQLModel, table=True):
    """Cliente perteneciente a un taller/empresa (multi-tenant por owner_id)."""

    __tablename__ = "clients"

    id: int | None = Field(default=None, primary_key=True)
    owner_id: int = Field(foreign_key="users.id", index=True)
    full_name: str = Field(index=True, max_length=150)
    document_id: str | None = Field(default=None, index=True, max_length=50)
    phone: str | None = Field(default=None, max_length=30)
    email: str | None = Field(default=None, max_length=255)
    address: str | None = Field(default=None, max_length=255)
    notes: str | None = Field(default=None)
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))

    assets: list[Asset] = Relationship(back_populates="client")


class Asset(SQLModel, table=True):
    """Vehículo, moto o equipo asociado a un cliente y aislado por owner_id."""

    __tablename__ = "assets"

    id: int | None = Field(default=None, primary_key=True)
    owner_id: int = Field(foreign_key="users.id", index=True)
    client_id: int = Field(foreign_key="clients.id", index=True)
    asset_type: str = Field(default="vehiculo", max_length=50)
    brand: str = Field(max_length=100)
    model: str = Field(max_length=100)
    year: int | None = Field(default=None)
    plate_or_serial: str = Field(index=True, max_length=100)
    color: str | None = Field(default=None, max_length=50)
    notes: str | None = Field(default=None)
    created_at: datetime = Field(default_factory=lambda: datetime.now(UTC))

    client: Client | None = Relationship(back_populates="assets")
