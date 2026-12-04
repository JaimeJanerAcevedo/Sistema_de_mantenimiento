import smtplib
from email.message import EmailMessage
from urllib.parse import quote

from sqlmodel import Session

from app.core.config import settings
from app.modules.clientes import service as clientes_service
from app.modules.clientes.models import Asset, Client
from app.modules.notificaciones.schemas import (
    EmailNotificationStatus,
    NotificationType,
    OrderNotificationResult,
)
from app.modules.ordenes.models import WorkOrder


def clean_phone_number(phone: str) -> str:
    """Extrae únicamente los dígitos de un número telefónico."""
    return "".join(ch for ch in phone if ch.isdigit())


def build_whatsapp_link(phone: str, message: str) -> str:
    """Construye un enlace wa.me listo para abrir WhatsApp con mensaje prellenado."""
    digits = clean_phone_number(phone)
    encoded_message = quote(message)
    return f"https://wa.me/{digits}?text={encoded_message}"


def _format_currency(amount: float) -> str:
    """Formatea un valor numérico monetario con separadores de miles y dos decimales."""
    return f"${amount:,.2f}"


def _format_asset_label(asset: Asset | None) -> str:
    """Construye una descripción legible del vehículo o equipo asociado."""
    if asset is None:
        return "su vehículo/equipo"
    parts = [asset.asset_type.capitalize(), asset.brand, asset.model]
    if asset.year is not None:
        parts.append(str(asset.year))
    label = " ".join(part for part in parts if part)
    return f"{label} ({asset.plate_or_serial})"


def _build_public_pdf_url(order: WorkOrder, base_url: str | None = None) -> str:
    """Construye la URL pública de descarga del PDF de la orden."""
    resolved_base = (base_url or settings.BASE_URL).rstrip("/")
    return f"{resolved_base}/api/ordenes/public/{order.public_token}/pdf"


def build_order_notification_message(
    order: WorkOrder,
    client: Client,
    notification_type: NotificationType,
    asset: Asset | None = None,
    business_name: str | None = None,
    base_url: str | None = None,
) -> str:
    """Genera el texto de notificación para cotización o entrega de una orden."""
    header_business = f" de {business_name}" if business_name else ""
    asset_label = _format_asset_label(asset)
    pdf_url = _build_public_pdf_url(order, base_url=base_url)

    if notification_type == NotificationType.COTIZACION:
        lines = [
            (
                f"Hola {client.full_name}, te enviamos la cotización{header_business} "
                f"para la orden #{order.id}: {order.titulo}."
            ),
            f"Vehículo/Equipo: {asset_label}.",
            "Detalle de ítems:",
        ]
        if order.items:
            for item in order.items:
                item_line = f"- {item.nombre}: {_format_currency(item.precio)}"
                if item.descripcion:
                    item_line = f"- {item.nombre} ({item.descripcion}): {_format_currency(item.precio)}"
                lines.append(item_line)
        else:
            lines.append("- Sin ítems registrados")
        lines.append(f"Total: {_format_currency(order.precio_total)}")
        lines.append("Por favor confírmanos si apruebas la cotización para iniciar el trabajo.")
        lines.append(f"Ver/descargar cotización en PDF: {pdf_url}")
        return "\n".join(lines)

    lines = [
        (
            f"Hola {client.full_name}, te informamos{header_business} que {asset_label} "
            f"(orden #{order.id}: {order.titulo}) está listo y ya puede recoger su vehículo/equipo."
        ),
        f"Total a pagar: {_format_currency(order.precio_total)}",
    ]
    if order.link_pago:
        lines.append(f"Enlace de pago: {order.link_pago}")
    lines.append("¡Gracias por confiar en nosotros!")
    lines.append(f"Ver/descargar recibo en PDF: {pdf_url}")
    return "\n".join(lines)


def generate_order_whatsapp_link(
    order: WorkOrder,
    client: Client,
    notification_type: NotificationType,
    asset: Asset | None = None,
    business_name: str | None = None,
    base_url: str | None = None,
) -> tuple[str | None, str]:
    """Genera el enlace formateado de WhatsApp y el mensaje para una orden."""
    message = build_order_notification_message(
        order=order,
        client=client,
        notification_type=notification_type,
        asset=asset,
        business_name=business_name,
        base_url=base_url,
    )
    if not client.phone:
        return None, message

    digits = clean_phone_number(client.phone)
    if not digits:
        return None, message

    return build_whatsapp_link(phone=digits, message=message), message


def send_email_notification(
    recipient_email: str | None,
    subject: str,
    body: str,
) -> EmailNotificationStatus:
    """Envía un correo vía SMTP manejando limpiamente la ausencia de credenciales o errores."""
    if not recipient_email or not recipient_email.strip():
        return EmailNotificationStatus(
            sent=False,
            status="SKIPPED",
            detail="El cliente no tiene correo electrónico registrado.",
        )

    smtp_host = settings.SMTP_HOST.strip()
    smtp_user = settings.SMTP_USER.strip()
    smtp_password = settings.SMTP_PASSWORD.strip()
    if not smtp_host or not smtp_user or not smtp_password:
        return EmailNotificationStatus(
            sent=False,
            status="SKIPPED",
            detail="Credenciales SMTP no configuradas en el entorno.",
        )

    from_email = settings.SMTP_FROM_EMAIL.strip() or smtp_user
    email_msg = EmailMessage()
    email_msg["Subject"] = subject
    email_msg["From"] = from_email
    email_msg["To"] = recipient_email.strip()
    email_msg.set_content(body)

    try:
        with smtplib.SMTP(smtp_host, settings.SMTP_PORT, timeout=10) as server:
            if settings.SMTP_USE_TLS:
                server.ehlo()
                server.starttls()
                server.ehlo()
            server.login(smtp_user, smtp_password)
            server.send_message(email_msg)
    except (smtplib.SMTPException, OSError) as exc:
        return EmailNotificationStatus(
            sent=False,
            status="ERROR",
            detail=f"No se pudo enviar el correo: {exc}",
        )

    return EmailNotificationStatus(
        sent=True,
        status="SENT",
        detail=f"Correo enviado correctamente a {recipient_email.strip()}.",
    )


def notify_order_event(
    session: Session,
    owner_id: int,
    order: WorkOrder,
    notification_type: NotificationType,
    business_name: str | None = None,
    base_url: str | None = None,
) -> OrderNotificationResult:
    """Genera el enlace de WhatsApp y envía el correo para un evento de orden."""
    client = clientes_service.get_client(
        session,
        owner_id=owner_id,
        client_id=order.client_id,
    )
    asset: Asset | None = None
    if order.asset_id is not None:
        asset = clientes_service.get_asset(
            session,
            owner_id=owner_id,
            client_id=order.client_id,
            asset_id=order.asset_id,
        )

    whatsapp_url, message = generate_order_whatsapp_link(
        order=order,
        client=client,
        notification_type=notification_type,
        asset=asset,
        business_name=business_name,
        base_url=base_url,
    )

    if notification_type == NotificationType.COTIZACION:
        subject = f"Cotización Orden #{order.id} - {order.titulo}"
    else:
        subject = f"Orden #{order.id} lista para entrega - {order.titulo}"

    email_status = send_email_notification(
        recipient_email=client.email,
        subject=subject,
        body=message,
    )

    return OrderNotificationResult(
        notification_type=notification_type,
        whatsapp_url=whatsapp_url,
        message=message,
        email_status=email_status,
    )
