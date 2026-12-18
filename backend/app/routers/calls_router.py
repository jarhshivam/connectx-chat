from fastapi import APIRouter, Depends
from sqlalchemy import or_
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..config import get_settings
from ..database import get_db
from ..models import Call, User
from ..serializers import serialize_user

router = APIRouter(prefix="/api/calls", tags=["Calls & WebRTC"])
settings = get_settings()


@router.get("/ice-config")
def get_ice_config(current_user: User = Depends(get_current_user)):
    ice_servers = [{"urls": [s.strip() for s in settings.STUN_SERVERS.split(",") if s.strip()]}]
    has_turn = bool(
        settings.TURN_SERVER_URL.strip()
        and settings.TURN_USERNAME.strip()
        and settings.TURN_CREDENTIAL.strip()
    )
    if has_turn:
        ice_servers.append(
            {
                "urls": [u.strip() for u in settings.TURN_SERVER_URL.split(",") if u.strip()],
                "username": settings.TURN_USERNAME.strip(),
                "credential": settings.TURN_CREDENTIAL.strip(),
            }
        )
    return {
        "iceServers": ice_servers,
        "iceTransportPolicy": "all",
        "hasTurnServer": has_turn,
        "turnNotice": None
        if has_turn
        else "Using public STUN only. Calls work on local/open networks; strict symmetric NATs require a TURN server.",
    }


@router.get("/history")
def get_call_history(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    calls = (
        db.query(Call)
        .filter(or_(Call.caller_id == current_user.id, Call.callee_id == current_user.id))
        .order_by(Call.started_at.desc())
        .limit(50)
        .all()
    )
    results = []
    for c in calls:
        other_id = c.callee_id if c.caller_id == current_user.id else c.caller_id
        other_user = db.query(User).filter(User.id == other_id).first()
        results.append(
            {
                "id": c.id,
                "caller_id": c.caller_id,
                "callee_id": c.callee_id,
                "direction": "outgoing" if c.caller_id == current_user.id else "incoming",
                "call_type": c.call_type,
                "status": c.status,
                "started_at": c.started_at.isoformat(),
                "ended_at": c.ended_at.isoformat() if c.ended_at else None,
                "duration_seconds": c.duration_seconds,
                "peer": serialize_user(other_user) if other_user else None,
            }
        )
    return {"calls": results}
