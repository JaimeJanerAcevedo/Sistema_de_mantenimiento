from urllib.parse import quote


def build_whatsapp_link(phone: str, message: str) -> str:
    """Construye un enlace wa.me listo para abrir WhatsApp con mensaje prellenado."""
    digits = "".join(ch for ch in phone if ch.isdigit())
    encoded_message = quote(message)
    return f"https://wa.me/{digits}?text={encoded_message}"
