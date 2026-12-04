import secrets
from collections.abc import Generator

from sqlalchemy import event, text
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
    _ensure_sqlite_work_order_public_token()


def _ensure_sqlite_work_order_public_token() -> None:
    """Agrega y rellena la columna public_token en bases SQLite existentes sin pérdida de datos."""
    if not settings.DATABASE_URL.startswith("sqlite"):
        return

    with engine.begin() as conn:
        cols = [row[1] for row in conn.execute(text("PRAGMA table_info(work_orders)")).fetchall()]
        if not cols or "public_token" in cols:
            return

        conn.execute(text("ALTER TABLE work_orders ADD COLUMN public_token VARCHAR(64)"))
        order_ids = [row[0] for row in conn.execute(text("SELECT id FROM work_orders")).fetchall()]
        for order_id in order_ids:
            conn.execute(
                text("UPDATE work_orders SET public_token = :token WHERE id = :id"),
                {"token": secrets.token_urlsafe(16), "id": order_id},
            )
        conn.execute(
            text(
                "CREATE UNIQUE INDEX IF NOT EXISTS ix_work_orders_public_token "
                "ON work_orders (public_token)"
            )
        )


def get_session() -> Generator[Session]:
    """Dependencia de FastAPI que provee una sesión de base de datos por petición."""
    with Session(engine) as session:
        yield session
