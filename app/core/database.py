from collections.abc import Generator

from sqlalchemy import event
from sqlmodel import Session, SQLModel, create_engine

from app.core.config import settings

connect_args = {"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {}

engine = create_engine(
    settings.DATABASE_URL,
    echo=settings.DEBUG,
    connect_args=connect_args,
)

if settings.DATABASE_URL.startswith("sqlite"):
    @event.listens_for(engine, "connect")
    def _set_sqlite_pragma(dbapi_connection, _connection_record) -> None:
        cursor = dbapi_connection.cursor()
        cursor.execute("PRAGMA foreign_keys=ON")
        cursor.close()


def create_db_and_tables() -> None:
    """Importa todos los modelos SQLModel y crea las tablas si no existen."""
    # Importación explícita para registrar todas las tablas en SQLModel.metadata
    from app.modules.auth.models import User  # noqa: F401
    from app.modules.clientes.models import Asset, Client  # noqa: F401
    from app.modules.ordenes.models import OrderItem, WorkOrder  # noqa: F401

    SQLModel.metadata.create_all(engine)


def get_session() -> Generator[Session]:
    """Dependencia de FastAPI que provee una sesión de base de datos por petición."""
    with Session(engine) as session:
        yield session
