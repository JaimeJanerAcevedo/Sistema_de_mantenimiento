from datetime import datetime

from fpdf import FPDF
from fpdf.enums import Align, TableCellFillMode, XPos, YPos
from fpdf.fonts import FontFace

from app.modules.auth.models import User
from app.modules.clientes.models import Asset, Client
from app.modules.ordenes.models import OrderStatus, PaymentStatus, WorkOrder

# Paleta Industrial Moderna (RGB)
COLOR_SLATE_900 = (15, 23, 42)
COLOR_SLATE_700 = (51, 65, 85)
COLOR_SLATE_500 = (100, 116, 139)
COLOR_SLATE_200 = (226, 232, 240)
COLOR_SLATE_50 = (248, 250, 252)
COLOR_ORANGE_600 = (234, 88, 12)
COLOR_WHITE = (255, 255, 255)
COLOR_EMERALD_700 = (4, 120, 87)

STATUS_LABELS: dict[OrderStatus, str] = {
    OrderStatus.BORRADOR: "Borrador",
    OrderStatus.COTIZACION: "Cotización",
    OrderStatus.EN_PROCESO: "En Proceso",
    OrderStatus.ENTREGADO: "Entregado",
}


def _safe_text(value: str | None, default: str = "—") -> str:
    """Normaliza texto a latin-1 seguro para fuentes estándar de fpdf2."""
    if value is None or not str(value).strip():
        return default.replace("—", "-")
    replacements = {
        "—": "-",
        "–": "-",
        "“": '"',
        "”": '"',
        "‘": "'",
        "’": "'",
        "•": "-",
        "\u00a0": " ",
    }
    cleaned = str(value).strip()
    for src, dst in replacements.items():
        cleaned = cleaned.replace(src, dst)
    return cleaned.encode("latin-1", errors="replace").decode("latin-1")


def _format_currency(amount: float) -> str:
    """Formatea un valor numérico en formato moneda con separador de miles."""
    return f"${amount:,.2f}"


def _format_date(dt: datetime | None) -> str:
    """Formatea una fecha para encabezado del documento."""
    if dt is None:
        return "-"
    return dt.strftime("%d/%m/%Y %H:%M")


class WorkOrderPDF(FPDF):
    """Documento PDF con pie de página institucional para órdenes de mantenimiento."""

    def __init__(self, business_name: str, order_id: int) -> None:
        super().__init__(orientation="P", unit="mm", format="A4")
        self._business_name = _safe_text(business_name)
        self._order_id = order_id
        self.set_auto_page_break(auto=True, margin=18)

    def footer(self) -> None:
        self.set_y(-14)
        self.set_draw_color(*COLOR_SLATE_200)
        self.line(15, self.get_y(), 195, self.get_y())
        self.ln(2)
        self.set_font("Helvetica", size=8)
        self.set_text_color(*COLOR_SLATE_500)
        self.cell(
            120,
            6,
            _safe_text(f"{self._business_name} | Orden #{self._order_id}"),
            align=Align.L,
        )
        self.cell(
            60,
            6,
            _safe_text(f"Página {self.page_no()}/{{nb}}"),
            align=Align.R,
        )


def generate_work_order_pdf(
    order: WorkOrder,
    owner: User,
    client: Client,
    asset: Asset | None = None,
) -> bytes:
    """Genera en memoria un PDF profesional de cotización o recibo de entrega."""
    order_id = order.id or 0
    is_delivered = order.estado == OrderStatus.ENTREGADO
    doc_title = "RECIBO DE ENTREGA" if is_delivered else "COTIZACIÓN"
    status_label = STATUS_LABELS.get(order.estado, str(order.estado.value))

    pdf = WorkOrderPDF(business_name=owner.business_name, order_id=order_id)
    pdf.alias_nb_pages()
    pdf.set_margins(15, 15, 15)
    pdf.add_page()

    # ------------------------------------------------------------------
    # 1. Encabezado industrial oscuro con acento naranja
    # ------------------------------------------------------------------
    header_height = 34
    pdf.set_fill_color(*COLOR_SLATE_900)
    pdf.rect(0, 0, 210, header_height, style="F")
    pdf.set_fill_color(*COLOR_ORANGE_600)
    pdf.rect(0, header_height, 210, 2.2, style="F")

    # Columna izquierda: datos del taller
    pdf.set_xy(15, 7)
    pdf.set_font("Helvetica", style="B", size=16)
    pdf.set_text_color(*COLOR_WHITE)
    pdf.cell(115, 8, _safe_text(owner.business_name), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.set_font("Helvetica", size=9)
    pdf.set_text_color(203, 213, 225)
    contact_parts = []
    if owner.phone:
        contact_parts.append(f"Tel: {owner.phone}")
    if owner.email:
        contact_parts.append(owner.email)
    contact_line = "  |  ".join(contact_parts) if contact_parts else "Servicio Técnico Especializado"
    pdf.set_x(15)
    pdf.cell(115, 5, _safe_text(contact_line), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    # Columna derecha: tipo de documento, #ID, fecha y estado
    pdf.set_xy(130, 6)
    pdf.set_font("Helvetica", style="B", size=12)
    pdf.set_text_color(251, 146, 60)  # Orange-400
    pdf.cell(65, 6, _safe_text(doc_title), align=Align.R, new_x=XPos.LEFT, new_y=YPos.NEXT)

    pdf.set_x(130)
    pdf.set_font("Helvetica", style="B", size=11)
    pdf.set_text_color(*COLOR_WHITE)
    pdf.cell(65, 6, _safe_text(f"Orden #{order_id}"), align=Align.R, new_x=XPos.LEFT, new_y=YPos.NEXT)

    pdf.set_x(130)
    pdf.set_font("Helvetica", size=8.5)
    pdf.set_text_color(203, 213, 225)
    pdf.cell(
        65,
        5,
        _safe_text(f"Fecha: {_format_date(order.updated_at if is_delivered else order.created_at)}"),
        align=Align.R,
        new_x=XPos.LEFT,
        new_y=YPos.NEXT,
    )

    pdf.set_x(130)
    pdf.cell(65, 5, _safe_text(f"Estado: {status_label}"), align=Align.R)

    # ------------------------------------------------------------------
    # 2. Bloques de Cliente y Vehículo / Equipo
    # ------------------------------------------------------------------
    cards_top_y = header_height + 9
    card_w = 87.5
    card_h = 34
    gap = 5

    # Tarjeta Cliente
    pdf.set_fill_color(*COLOR_SLATE_50)
    pdf.set_draw_color(*COLOR_SLATE_200)
    pdf.rect(15, cards_top_y, card_w, card_h, style="DF")

    pdf.set_xy(19, cards_top_y + 3)
    pdf.set_font("Helvetica", style="B", size=8.5)
    pdf.set_text_color(*COLOR_ORANGE_600)
    pdf.cell(card_w - 8, 5, "DATOS DEL CLIENTE", new_x=XPos.LEFT, new_y=YPos.NEXT)

    pdf.set_x(19)
    pdf.set_font("Helvetica", style="B", size=10.5)
    pdf.set_text_color(*COLOR_SLATE_900)
    pdf.cell(card_w - 8, 6, _safe_text(client.full_name), new_x=XPos.LEFT, new_y=YPos.NEXT)

    pdf.set_font("Helvetica", size=8.5)
    pdf.set_text_color(*COLOR_SLATE_700)
    pdf.set_x(19)
    pdf.cell(
        card_w - 8,
        5,
        _safe_text(f"Teléfono: {client.phone or 'No registrado'}"),
        new_x=XPos.LEFT,
        new_y=YPos.NEXT,
    )
    pdf.set_x(19)
    doc_info = client.document_id or "No registrado"
    pdf.cell(
        card_w - 8,
        5,
        _safe_text(f"Documento: {doc_info}"),
        new_x=XPos.LEFT,
        new_y=YPos.NEXT,
    )
    pdf.set_x(19)
    pdf.cell(
        card_w - 8,
        5,
        _safe_text(f"Correo: {client.email or 'No registrado'}"),
    )

    # Tarjeta Vehículo / Equipo
    right_x = 15 + card_w + gap
    pdf.set_fill_color(*COLOR_SLATE_50)
    pdf.set_draw_color(*COLOR_SLATE_200)
    pdf.rect(right_x, cards_top_y, card_w, card_h, style="DF")

    pdf.set_xy(right_x + 4, cards_top_y + 3)
    pdf.set_font("Helvetica", style="B", size=8.5)
    pdf.set_text_color(*COLOR_ORANGE_600)
    pdf.cell(card_w - 8, 5, "VEHÍCULO / EQUIPO", new_x=XPos.LEFT, new_y=YPos.NEXT)

    if asset is not None:
        brand_model = f"{asset.brand} {asset.model}"
        if asset.year:
            brand_model = f"{brand_model} ({asset.year})"
        pdf.set_x(right_x + 4)
        pdf.set_font("Helvetica", style="B", size=10.5)
        pdf.set_text_color(*COLOR_SLATE_900)
        pdf.cell(card_w - 8, 6, _safe_text(brand_model), new_x=XPos.LEFT, new_y=YPos.NEXT)

        pdf.set_font("Helvetica", size=8.5)
        pdf.set_text_color(*COLOR_SLATE_700)
        pdf.set_x(right_x + 4)
        pdf.cell(
            card_w - 8,
            5,
            _safe_text(f"Tipo: {asset.asset_type.capitalize()}"),
            new_x=XPos.LEFT,
            new_y=YPos.NEXT,
        )
        pdf.set_x(right_x + 4)
        pdf.cell(
            card_w - 8,
            5,
            _safe_text(f"Placa / Serial: {asset.plate_or_serial}"),
            new_x=XPos.LEFT,
            new_y=YPos.NEXT,
        )
        if asset.color:
            pdf.set_x(right_x + 4)
            pdf.cell(card_w - 8, 5, _safe_text(f"Color: {asset.color}"))
    else:
        pdf.set_x(right_x + 4)
        pdf.set_font("Helvetica", size=9.5)
        pdf.set_text_color(*COLOR_SLATE_500)
        pdf.cell(card_w - 8, 6, "Sin vehículo o equipo asociado.")

    # ------------------------------------------------------------------
    # 3. Título y Diagnóstico General / Observaciones
    # ------------------------------------------------------------------
    pdf.set_y(cards_top_y + card_h + 7)
    pdf.set_font("Helvetica", style="B", size=9)
    pdf.set_text_color(*COLOR_ORANGE_600)
    pdf.cell(0, 5, "TRABAJO Y DIAGNÓSTICO GENERAL", new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.set_font("Helvetica", style="B", size=11)
    pdf.set_text_color(*COLOR_SLATE_900)
    pdf.multi_cell(180, 6, _safe_text(order.titulo))

    diagnostico = (
        order.diagnostico_general.strip()
        if order.diagnostico_general and order.diagnostico_general.strip()
        else "Sin observaciones adicionales registradas."
    )
    pdf.set_font("Helvetica", size=9)
    pdf.set_text_color(*COLOR_SLATE_700)
    pdf.multi_cell(180, 5, _safe_text(diagnostico))
    pdf.ln(5)

    # ------------------------------------------------------------------
    # 4. Tabla formal de ítems + fila destacada TOTAL A PAGAR
    # ------------------------------------------------------------------
    pdf.set_font("Helvetica", style="B", size=9)
    pdf.set_text_color(*COLOR_ORANGE_600)
    pdf.cell(0, 5, "DETALLE DE SERVICIOS Y REPUESTOS", new_x=XPos.LMARGIN, new_y=YPos.NEXT)
    pdf.ln(1)

    headings_style = FontFace(
        emphasis="BOLD",
        color=COLOR_WHITE,
        fill_color=COLOR_SLATE_900,
        size_pt=9,
    )
    total_style = FontFace(
        emphasis="BOLD",
        color=COLOR_WHITE,
        fill_color=COLOR_ORANGE_600,
        size_pt=10,
    )

    pdf.set_font("Helvetica", size=9)
    pdf.set_text_color(*COLOR_SLATE_900)
    pdf.set_draw_color(*COLOR_SLATE_200)

    with pdf.table(
        width=180,
        col_widths=(58, 86, 36),
        text_align=(Align.L, Align.L, Align.R),
        headings_style=headings_style,
        cell_fill_color=COLOR_SLATE_50,
        cell_fill_mode=TableCellFillMode.EVEN_ROWS,
        line_height=6.5,
        padding=2.5,
    ) as table:
        header = table.row()
        header.cell("Concepto / Servicio")
        header.cell("Descripción")
        header.cell("Precio")

        if order.items:
            for item in order.items:
                row = table.row()
                row.cell(_safe_text(item.nombre))
                row.cell(_safe_text(item.descripcion, default="-"))
                row.cell(_format_currency(item.precio))
        else:
            empty_row = table.row()
            empty_row.cell("Sin ítems registrados", colspan=2)
            empty_row.cell(_format_currency(0.0))

        total_row = table.row(style=total_style)
        total_row.cell("TOTAL A PAGAR", colspan=2, align=Align.R)
        total_row.cell(_format_currency(order.precio_total), align=Align.R)

    # ------------------------------------------------------------------
    # 5. Estado de pago y nota final
    # ------------------------------------------------------------------
    pdf.ln(6)
    is_paid = order.estado_pago == PaymentStatus.PAGADO
    pdf.set_font("Helvetica", style="B", size=9.5)
    pdf.set_text_color(*(COLOR_EMERALD_700 if is_paid else COLOR_SLATE_700))
    payment_label = "PAGADO" if is_paid else "PENDIENTE DE PAGO"
    pdf.cell(0, 6, _safe_text(f"Estado de pago: {payment_label}"), new_x=XPos.LMARGIN, new_y=YPos.NEXT)

    pdf.set_font("Helvetica", size=8.5)
    pdf.set_text_color(*COLOR_SLATE_500)
    closing_note = (
        "Gracias por confiar en nuestro taller. Conserve este recibo como soporte de su servicio."
        if is_delivered
        else "Esta cotización está sujeta a aprobación del cliente antes de iniciar los trabajos."
    )
    pdf.multi_cell(180, 5, _safe_text(closing_note))

    return bytes(pdf.output())
