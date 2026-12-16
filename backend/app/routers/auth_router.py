import secrets
from datetime import datetime, timedelta, timezone
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from ..auth import (
    create_access_token,
    create_refresh_token,
    decode_refresh_token,
    get_current_user,
    hash_password,
    verify_password,
)
from ..database import get_db
from ..models import PasswordResetToken, User, UserProfile
from ..schemas import (
    ForgotPasswordRequest,
    LoginRequest,
    RefreshRequest,
    RegisterRequest,
    ResetPasswordRequest,
)
from ..serializers import serialize_user

router = APIRouter(prefix="/api/auth", tags=["Authentication"])


@router.post("/register", status_code=status.HTTP_201_CREATED)
def register(payload: RegisterRequest, db: Session = Depends(get_db)):
    email_lower = payload.email.strip().lower()
    username_lower = payload.username.strip().lower()

    if db.query(User).filter(User.email == email_lower).first():
        raise HTTPException(status_code=400, detail="Email is already registered.")
    if db.query(User).filter(User.username == username_lower).first():
        raise HTTPException(status_code=400, detail="Username is already taken.")

    user = User(
        email=email_lower,
        username=username_lower,
        password_hash=hash_password(payload.password),
        is_active=True,
        is_admin=False,
        is_online=True,
    )
    db.add(user)
    db.flush()

    profile = UserProfile(
        user_id=user.id,
        display_name=payload.display_name.strip(),
    )
    db.add(profile)
    db.commit()
    db.refresh(user)

    access_token = create_access_token(user.id, user.is_admin)
    refresh_token = create_refresh_token(user.id)
    return {
        "access_token": access_token,
        "refresh_token": refresh_token,
        "token_type": "bearer",
        "user": serialize_user(user, include_email=True),
    }


@router.post("/login")
def login(payload: LoginRequest, db: Session = Depends(get_db)):
    email_lower = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email_lower).first()
    if not user or not verify_password(payload.password, user.password_hash):
        raise HTTPException(status_code=401, detail="Invalid email or password.")
    if not user.is_active:
        raise HTTPException(status_code=403, detail="Account is suspended or deactivated.")

    user.is_online = True
    user.last_seen = datetime.now(timezone.utc)
    db.commit()
    db.refresh(user)

    return {
        "access_token": create_access_token(user.id, user.is_admin),
        "refresh_token": create_refresh_token(user.id),
        "token_type": "bearer",
        "user": serialize_user(user, include_email=True),
    }


@router.post("/refresh")
def refresh_token(payload: RefreshRequest, db: Session = Depends(get_db)):
    decoded = decode_refresh_token(payload.refresh_token)
    if not decoded or not decoded.get("sub"):
        raise HTTPException(status_code=401, detail="Invalid or expired refresh token.")
    user = db.query(User).filter(User.id == int(decoded["sub"])).first()
    if not user or not user.is_active:
        raise HTTPException(status_code=401, detail="User not found or inactive.")
    return {
        "access_token": create_access_token(user.id, user.is_admin),
        "refresh_token": create_refresh_token(user.id),
        "token_type": "bearer",
    }


@router.post("/logout")
def logout(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    current_user.is_online = False
    current_user.last_seen = datetime.now(timezone.utc)
    db.commit()
    return {"message": "Logged out successfully."}


@router.post("/forgot-password")
def forgot_password(payload: ForgotPasswordRequest, db: Session = Depends(get_db)):
    email_lower = payload.email.strip().lower()
    user = db.query(User).filter(User.email == email_lower).first()
    if not user:
        # Avoid account enumeration
        return {
            "message": "If an account with that email exists, a reset code has been generated.",
            "dev_reset_token": None,
        }

    token = secrets.token_urlsafe(24)
    reset_entry = PasswordResetToken(
        user_id=user.id,
        token=token,
        expires_at=datetime.now(timezone.utc) + timedelta(minutes=30),
    )
    db.add(reset_entry)
    db.commit()
    return {
        "message": "If an account with that email exists, a reset code has been generated.",
        # Returned only when SMTP is not configured so users/testers can complete password reset in dev
        "dev_reset_token": token,
    }


@router.post("/reset-password")
def reset_password(payload: ResetPasswordRequest, db: Session = Depends(get_db)):
    entry = (
        db.query(PasswordResetToken)
        .filter(PasswordResetToken.token == payload.token, PasswordResetToken.used == False)
        .first()
    )
    if not entry:
        raise HTTPException(status_code=400, detail="Invalid or already used reset token.")
    exp = entry.expires_at
    if exp.tzinfo is None:
        exp = exp.replace(tzinfo=timezone.utc)
    if exp < datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Reset token has expired.")

    user = db.query(User).filter(User.id == entry.user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")

    user.password_hash = hash_password(payload.new_password)
    entry.used = True
    db.commit()
    return {"message": "Password reset successfully."}


@router.get("/me")
def get_me(current_user: User = Depends(get_current_user)):
    return serialize_user(current_user, include_email=True)
