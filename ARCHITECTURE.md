# ARCHITECTURE.md - Sistema de Gestión de Mantenimiento (Multi-Tenant)

## 1. Visión General y Principios
Aplicación web para la gestión de órdenes de mantenimiento (vehículos, motos, equipos) diseñada bajo una arquitectura de **Monolito Modular** en Python.
- **Aislamiento estricto (Multi-tenant):** Login individual por empresa, taller o persona natural (`owner_id`). Ningún usuario puede leer, editar o eliminar registros pertenecientes a otro `owner_id`.
- **Desacoplamiento:** Los módulos de negocio no se importan modelos entre sí directamente si no es necesario; se comunican a través de sus capas de `service.py`.
- **Iterabilidad:** Preparado para escalar módulos independientes (ej. pasarelas de pago, API oficial de WhatsApp) sin refactorizar el núcleo.

## 2. Stack Tecnológico
- **Gestor de paquetes y entorno:** `uv` (con exportación a `requirements.txt` para despliegue).
- **Backend:** Python 3.11+, FastAPI, Uvicorn.
- **Base de Datos y ORM:** SQLite (desarrollo/MVP) con SQLModel (SQLAlchemy + Pydantic).
- **Seguridad:** JWT (JSON Web Tokens) con `python-jose` y hashing de contraseñas con `passlib[bcrypt]`.
- **Frontend:** HTML5 + TailwindCSS (CDN) + Vanilla JS o HTMX (ligero, sin paso de compilación complejo, servido desde FastAPI o carpeta `frontend/`).

## 3. Estructura de Directorios Obligatoria
Todo el código debe respetar estrictamente esta jerarquía:

```text
taller-mantenimiento/
├── ARCHITECTURE.md
├── pyproject.toml
├── requirements.txt
├── .env
├── app/
│   ├── __init__.py
│   ├── main.py                 # Inicialización de FastAPI, CORS y registro de routers
│   ├── core/
│   │   ├── __init__.py
│   │   ├── config.py           # Variables de entorno (SECRET_KEY, DATABASE_URL, SMTP)
│   │   ├── database.py         # Motor de SQLite y dependencia get_session
│   │   └── security.py         # Creación/validación de JWT, hashing y dependencia get_current_user
│   └── modules/
│       ├── __init__.py
│       ├── auth/               # Registro, login y perfil del taller/técnico
│       │   ├── models.py
│       │   ├── schemas.py
│       │   ├── service.py
│       │   └── router.py
│       ├── dashboard/          # Métricas y KPIs agregados por sesión
│       │   ├── schemas.py
│       │   ├── service.py
│       │   └── router.py
│       ├── clientes/           # CRUD de clientes, sus datos y vehículos/equipos (assets)
│       │   ├── models.py
│       │   ├── schemas.py
│       │   ├── service.py
│       │   └── router.py
│       ├── ordenes/            # Órdenes, ítems desglosados, estados y filtros
│       │   ├── models.py
│       │   ├── schemas.py
│       │   ├── service.py
│       │   └── router.py
│       └── notificaciones/     # Generación de enlaces WhatsApp y envío de correos
│           ├── schemas.py
│           ├── service.py
│           └── router.py
└── frontend/                   # Archivos estáticos (index.html, login.html, app.js, styles.css)



4. Reglas de Diseño por Módulo
Cada módulo dentro de app/modules/ mantiene separación estricta:

models.py: Solo tablas de base de datos (SQLModel, table=True).

schemas.py: Esquemas Pydantic de entrada (Create, Update) y salida (Read).

service.py: Toda la lógica de negocio y consultas a la BD. Toda consulta debe recibir owner_id y filtrar por él.

router.py: Endpoints de FastAPI (APIRouter). Solo recibe peticiones HTTP, inyecta current_user y session, y delega al service.py.

5. Modelo de Datos y Relaciones
User (users):

id: int (PK)

nombre_negocio: str

email: str (unique, index)

password_hash: str

telefono: str

created_at: datetime

Client (clients):

id: int (PK)

owner_id: int (FK -> users.id, index)

nombre: str (index)

documento: Optional[str]

celular: str

correo: Optional[str]

notas: Optional[str]

Asset (assets) (Moto, carro o equipo asociado a un cliente - Un cliente puede tener varios):

id: int (PK)

owner_id: int (FK -> users.id, index)

client_id: int (FK -> clients.id)

tipo: str (ej. "Moto", "Automóvil", "Equipo")

identificador: str (Placa o serial)

descripcion_equipo: str (Marca/Modelo/Año)

WorkOrder (work_orders) (Un cliente puede tener múltiples órdenes):

id: int (PK)

owner_id: int (FK -> users.id, index)

client_id: int (FK -> clients.id)

asset_id: Optional[int] (FK -> assets.id)

titulo: str (Resumen rápido del trabajo)

diagnostico_general: Optional[str]

precio_total: float (Calculado automáticamente como la suma de sus OrderItem)

estado: str (Enum: "BORRADOR", "COTIZACION", "EN_PROCESO", "ENTREGADO")

estado_pago: str (Enum: "NO_PAGADO", "PAGADO" - default "NO_PAGADO")

link_pago: Optional[str] (Reservado para futura pasarela de pagos)

created_at: datetime (index)

updated_at: datetime

OrderItem (order_items) (Múltiples ítems por orden):

id: int (PK)

order_id: int (FK -> work_orders.id, index)

nombre: str (ej. "Cambio de aceite", "Kit de arrastre")

descripcion: Optional[str]

precio: float

6. Máquina de Estados y Flujos Clave
Creación en Borrador (BORRADOR / Pendiente sin cotización):

Se selecciona o crea un cliente, se abre una orden y se agregan múltiples ítems (nombre, descripcion, precio).

El botón "Guardar" almacena la orden y sus ítems en estado BORRADOR (aún no enviada al cliente) y recalcula precio_total.

Cotizar (COTIZACION):

Al presionar el botón "Cotizar", la orden pasa a COTIZACION y el módulo notificaciones genera el mensaje detallado con todos los ítems y el total listo para enviar por WhatsApp (https://wa.me/{celular}?text=...) y/o correo.

Aprobación y Ejecución (EN_PROCESO):

Cuando el cliente acepta la cotización, el usuario pasa la orden a EN_PROCESO para empezar a trabajar.

Finalización y Entrega (ENTREGADO):

Al presionar el botón "Entregar", el estado cambia a ENTREGADO, se actualiza updated_at y se dispara automáticamente la notificación de entrega (Correo + enlace WhatsApp) indicando que puede recoger su equipo/vehículo y el valor total a pagar.

Dashboard Inicial (GET /dashboard/metrics):

Devuelve conteos aislados por owner_id:

sin_cotizar (BORRADOR)

cotizadas_esperando (COTIZACION)

en_proceso (EN_PROCESO)

completadas (ENTREGADO)

total_clientes

Filtros Obligatorios (GET /ordenes):

Soporta filtrado combinado por: estado, client_id, nombre_cliente (búsqueda parcial), fecha_inicio y fecha_fin, siempre restringido al owner_id activo.