from pydantic import BaseModel, Field


class WhatsAppLinkRequest(BaseModel):
    phone: str = Field(..., min_length=7, max_length=30)
    message: str = Field(..., min_length=1, max_length=2000)


class WhatsAppLinkResponse(BaseModel):
    whatsapp_url: str


class NotificationStatusResponse(BaseModel):
    status: str
    detail: str
