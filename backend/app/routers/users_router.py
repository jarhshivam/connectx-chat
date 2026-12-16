from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import BlockedUser, User, UserProfile
from ..schemas import RegisterFCMRequest, UpdateProfileRequest
from ..serializers import serialize_user

router = APIRouter(prefix="/api/users", tags=["Users"])


@router.get("/search")
def search_users(
    q: str = Query("", max_length=80),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(User).join(UserProfile).filter(User.id != current_user.id, User.is_active == True)
    if q.strip():
        pattern = f"%{q.strip()}%"
        query = query.filter(
            or_(
                User.username.ilike(pattern),
                UserProfile.display_name.ilike(pattern),
            )
        )
    users = query.order_by(User.is_online.desc(), UserProfile.display_name.asc()).limit(50).all()
    blocked_ids = {
        b.blocked_id
        for b in db.query(BlockedUser).filter(BlockedUser.blocker_id == current_user.id).all()
    }
    results = []
    for u in users:
        item = serialize_user(u)
        item["is_blocked"] = u.id in blocked_ids
        results.append(item)
    return {"users": results}


@router.get("/blocked/list")
def list_blocked_users(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    blocks = db.query(BlockedUser).filter(BlockedUser.blocker_id == current_user.id).all()
    blocked_ids = [b.blocked_id for b in blocks]
    users = db.query(User).filter(User.id.in_(blocked_ids)).all() if blocked_ids else []
    return {"blocked_users": [serialize_user(u) for u in users]}


@router.post("/{target_user_id}/block")
def block_user(
    target_user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if target_user_id == current_user.id:
        raise HTTPException(status_code=400, detail="You cannot block yourself.")
    target = db.query(User).filter(User.id == target_user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    existing = (
        db.query(BlockedUser)
        .filter(BlockedUser.blocker_id == current_user.id, BlockedUser.blocked_id == target_user_id)
        .first()
    )
    if not existing:
        db.add(BlockedUser(blocker_id=current_user.id, blocked_id=target_user_id))
        db.commit()
    return {"message": "User blocked."}


@router.delete("/{target_user_id}/block")
def unblock_user(
    target_user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.query(BlockedUser).filter(
        BlockedUser.blocker_id == current_user.id,
        BlockedUser.blocked_id == target_user_id,
    ).delete()
    db.commit()
    return {"message": "User unblocked."}


@router.put("/me/profile")
def update_profile(
    payload: UpdateProfileRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    profile = current_user.profile
    if not profile:
        profile = UserProfile(user_id=current_user.id, display_name=current_user.username)
        db.add(profile)

    if payload.username is not None:
        new_uname = payload.username.strip().lower()
        if new_uname != current_user.username:
            exists = db.query(User).filter(User.username == new_uname, User.id != current_user.id).first()
            if exists:
                raise HTTPException(status_code=400, detail="Username is already taken.")
            current_user.username = new_uname

    for field in (
        "display_name",
        "bio",
        "status_text",
        "privacy_last_seen",
        "privacy_profile_photo",
        "privacy_read_receipts",
        "notifications_enabled",
        "notification_sound",
        "theme_preference",
    ):
        val = getattr(payload, field)
        if val is not None:
            setattr(profile, field, val.strip() if isinstance(val, str) else val)

    db.commit()
    db.refresh(current_user)
    return serialize_user(current_user, include_email=True)


@router.post("/me/fcm-token")
def register_fcm_token(
    payload: RegisterFCMRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if current_user.profile:
        current_user.profile.fcm_token = payload.fcm_token
        db.commit()
    return {"message": "Push notification token registered."}


@router.delete("/me")
def delete_my_account(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    db.delete(current_user)
    db.commit()
    return {"message": "Account permanently deleted."}


@router.get("/{user_id}")
def get_user_profile(
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    return serialize_user(user)
