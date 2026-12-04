from fastapi import HTTPException, status
from sqlmodel import Session, select

from app.core.security import create_access_token, hash_password, verify_password
from app.modules.auth.models import User
from app.modules.auth.schemas import TokenResponse, UserRegister, UserResponse


def get_user_by_email(session: Session, email: str) -> User | None:
    normalized_email = email.strip().lower()
    return session.exec(select(User).where(User.email == normalized_email)).first()


def register_user(session: Session, data: UserRegister) -> User:
    existing = get_user_by_email(session, data.email)
    if existing is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Ya existe una cuenta registrada con ese correo electrónico",
        )

    user = User(
        email=data.email,
        hashed_password=hash_password(data.password),
        business_name=data.business_name.strip(),
        full_name=data.full_name.strip() if data.full_name else None,
        phone=data.phone.strip() if data.phone else None,
    )
    session.add(user)
    session.commit()
    session.refresh(user)
    return user


def authenticate_user(session: Session, email: str, password: str) -> User:
    user = get_user_by_email(session, email)
    if user is None or not verify_password(password, user.hashed_password):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="Correo o contraseña incorrectos",
            headers={"WWW-Authenticate": "Bearer"},
        )
    if not user.is_active:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="La cuenta se encuentra inactiva",
        )
    return user


def login_user(session: Session, email: str, password: str) -> TokenResponse:
    user = authenticate_user(session, email, password)
    token = create_access_token(
        subject=user.id,
        extra_claims={"email": user.email},
    )
    return TokenResponse(
        access_token=token,
        token_type="bearer",
        user=UserResponse.model_validate(user),
    )
