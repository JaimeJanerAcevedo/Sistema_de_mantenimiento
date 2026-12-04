from typing import Annotated

from fastapi import APIRouter, Depends, status
from fastapi.security import OAuth2PasswordRequestForm
from sqlmodel import Session

from app.core.database import get_session
from app.core.security import get_current_user
from app.modules.auth import service
from app.modules.auth.models import User
from app.modules.auth.schemas import TokenResponse, UserRegister, UserResponse

router = APIRouter(prefix="/api/auth", tags=["Auth"])


@router.post("/register", response_model=UserResponse, status_code=status.HTTP_201_CREATED)
def register(
    payload: UserRegister,
    session: Annotated[Session, Depends(get_session)],
) -> User:
    """Registra una nueva cuenta de taller, empresa o técnico independiente."""
    return service.register_user(session, payload)


@router.post("/login", response_model=TokenResponse)
def login(
    form_data: Annotated[OAuth2PasswordRequestForm, Depends()],
    session: Annotated[Session, Depends(get_session)],
) -> TokenResponse:
    """Autentica un usuario (username = email) y devuelve un token JWT."""
    return service.login_user(session, email=form_data.username, password=form_data.password)


@router.get("/me", response_model=UserResponse)
def read_me(current_user: Annotated[User, Depends(get_current_user)]) -> User:
    """Retorna el perfil del usuario autenticado actualmente."""
    return current_user
