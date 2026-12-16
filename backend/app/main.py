import time
from collections import defaultdict, deque
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from fastapi import FastAPI, Request, WebSocket, WebSocketDisconnect, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse

from .auth import decode_access_token, hash_password
from .config import get_settings
from .database import Base, SessionLocal, engine
from .models import Call, ConversationMember, MessageReceipt, User, UserProfile
from .routers import (
    admin_router,
    auth_router,
    calls_router,
    chats_router,
    media_router,
    notifications_router,
    reports_router,
    users_router,
)
from .websocket_manager import manager

settings = get_settings()

# Simple sliding-window rate limiter per IP
_rate_buckets: dict[str, deque[float]] = defaultdict(deque)


def _seed_admin() -> None:
    db = SessionLocal()
    try:
        email = settings.FIRST_ADMIN_EMAIL.strip().lower()
        existing = db.query(User).filter(User.email == email).first()
        if not existing:
            admin = User(
                email=email,
                username="connectx_admin",
                password_hash=hash_password(settings.FIRST_ADMIN_PASSWORD),
                is_active=True,
                is_admin=True,
                is_verified=True,
            )
            db.add(admin)
            db.flush()
            db.add(
                UserProfile(
                    user_id=admin.id,
                    display_name="ConnectX Admin",
                    bio="System Administrator",
                    status_text="Moderating ConnectX",
                )
            )
            db.commit()
    finally:
        db.close()


@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    _seed_admin()
    yield


app = FastAPI(
    title=settings.APP_NAME,
    version=settings.APP_VERSION,
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.cors_origins_list,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def rate_limit_middleware(request: Request, call_next):
    client_ip = request.client.host if request.client else "unknown"
    now = time.time()
    bucket = _rate_buckets[client_ip]
    while bucket and now - bucket[0] > 60:
        bucket.popleft()
    if len(bucket) >= settings.RATE_LIMIT_PER_MINUTE:
        return JSONResponse(
            status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            content={"detail": "Rate limit exceeded. Please slow down."},
        )
    bucket.append(now)
    return await call_next(request)


app.include_router(auth_router.router)
app.include_router(users_router.router)
app.include_router(chats_router.router)
app.include_router(media_router.router)
app.include_router(calls_router.router)
app.include_router(notifications_router.router)
app.include_router(reports_router.router)
app.include_router(admin_router.router)


@app.get("/api/health")
def health_check():
    return {
        "status": "ok",
        "app": settings.APP_NAME,
        "version": settings.APP_VERSION,
        "online_users": len(manager.active_connections),
    }


def _get_contact_user_ids(db, user_id: int) -> list[int]:
    conv_ids = [
        r[0]
        for r in db.query(ConversationMember.conversation_id)
        .filter(ConversationMember.user_id == user_id)
        .all()
    ]
    if not conv_ids:
        return []
    peer_ids = [
        r[0]
        for r in db.query(ConversationMember.user_id)
        .filter(
            ConversationMember.conversation_id.in_(conv_ids),
            ConversationMember.user_id != user_id,
        )
        .all()
    ]
    return list(set(peer_ids))


@app.websocket("/ws")
async def websocket_endpoint(websocket: WebSocket, token: str = ""):
    payload = decode_access_token(token)
    if not payload or not payload.get("sub"):
        await websocket.close(code=4001)
        return

    user_id = int(payload["sub"])
    db = SessionLocal()
    user = db.query(User).filter(User.id == user_id, User.is_active == True).first()
    if not user:
        db.close()
        await websocket.close(code=4001)
        return

    await manager.connect(user_id, websocket)
    now = datetime.now(timezone.utc)
    user.is_online = True
    user.last_seen = now

    # Mark any pending 'sent' receipts for this user as 'delivered'
    pending_receipts = (
        db.query(MessageReceipt)
        .filter(MessageReceipt.user_id == user_id, MessageReceipt.status == "sent")
        .all()
    )
    for rc in pending_receipts:
        rc.status = "delivered"
        rc.delivered_at = now
    db.commit()

    peer_ids = _get_contact_user_ids(db, user_id)
    db.close()

    await manager.broadcast_to_users(
        peer_ids,
        {"event": "presence:update", "user_id": user_id, "is_online": True, "last_seen": now.isoformat()},
    )

    try:
        while True:
            data = await websocket.receive_json()
            event = data.get("event")

            if event in ("typing:start", "typing:stop"):
                conv_id = data.get("conversation_id")
                if conv_id:
                    db = SessionLocal()
                    try:
                        m_ids = [
                            r[0]
                            for r in db.query(ConversationMember.user_id)
                            .filter(ConversationMember.conversation_id == int(conv_id))
                            .all()
                        ]
                    finally:
                        db.close()
                    await manager.broadcast_to_users(
                        m_ids,
                        {"event": event, "conversation_id": conv_id, "user_id": user_id},
                        exclude_user_id=user_id,
                    )

            elif event == "call:offer":
                callee_id = int(data["callee_id"])
                call_type = data.get("call_type", "voice")
                db = SessionLocal()
                try:
                    caller = db.query(User).filter(User.id == user_id).first()
                    call = Call(
                        caller_id=user_id,
                        callee_id=callee_id,
                        conversation_id=data.get("conversation_id"),
                        call_type=call_type,
                        status="ringing",
                    )
                    db.add(call)
                    db.commit()
                    db.refresh(call)
                    caller_info = {
                        "id": caller.id,
                        "username": caller.username,
                        "display_name": caller.profile.display_name if caller.profile else caller.username,
                        "avatar_url": caller.profile.avatar_url if caller.profile else None,
                    }
                    call_id = call.id
                finally:
                    db.close()

                await manager.send_personal_message(
                    user_id,
                    {"event": "call:created", "call_id": call_id, "callee_id": callee_id},
                )
                await manager.send_personal_message(
                    callee_id,
                    {
                        "event": "call:incoming",
                        "call_id": call_id,
                        "caller": caller_info,
                        "call_type": call_type,
                        "sdp": data.get("sdp"),
                    },
                )

            elif event == "call:answer":
                target_id = int(data["target_user_id"])
                call_id = data.get("call_id")
                if call_id:
                    db = SessionLocal()
                    try:
                        c = db.query(Call).filter(Call.id == int(call_id)).first()
                        if c:
                            c.status = "active"
                            db.commit()
                    finally:
                        db.close()
                await manager.send_personal_message(
                    target_id,
                    {"event": "call:answer", "call_id": call_id, "sdp": data.get("sdp"), "from_user_id": user_id},
                )

            elif event == "call:ice":
                target_id = int(data["target_user_id"])
                await manager.send_personal_message(
                    target_id,
                    {"event": "call:ice", "candidate": data.get("candidate"), "from_user_id": user_id},
                )

            elif event in ("call:reject", "call:end"):
                target_id = int(data["target_user_id"])
                call_id = data.get("call_id")
                if call_id:
                    db = SessionLocal()
                    try:
                        c = db.query(Call).filter(Call.id == int(call_id)).first()
                        if c:
                            end_time = datetime.now(timezone.utc)
                            c.ended_at = end_time
                            if event == "call:reject":
                                c.status = "rejected"
                            elif c.status == "ringing":
                                c.status = "missed"
                            else:
                                c.status = "ended"
                                start = c.started_at
                                if start.tzinfo is None:
                                    start = start.replace(tzinfo=timezone.utc)
                                c.duration_seconds = max(0, int((end_time - start).total_seconds()))
                            db.commit()
                    finally:
                        db.close()
                await manager.send_personal_message(
                    target_id,
                    {"event": event, "call_id": call_id, "from_user_id": user_id},
                )

            elif event == "ping":
                await websocket.send_json({"event": "pong"})

    except WebSocketDisconnect:
        pass
    except Exception:
        pass
    finally:
        went_offline = manager.disconnect(user_id, websocket)
        if went_offline:
            off_time = datetime.now(timezone.utc)
            db = SessionLocal()
            try:
                u = db.query(User).filter(User.id == user_id).first()
                if u:
                    u.is_online = False
                    u.last_seen = off_time
                    db.commit()
                peers = _get_contact_user_ids(db, user_id)
            finally:
                db.close()
            await manager.broadcast_to_users(
                peers,
                {"event": "presence:update", "user_id": user_id, "is_online": False, "last_seen": off_time.isoformat()},
            )
