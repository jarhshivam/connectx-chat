from datetime import datetime, timezone
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..auth import get_current_admin
from ..database import get_db
from ..models import Call, Conversation, Group, Message, Report, User
from ..schemas import ResolveReportRequest
from ..serializers import serialize_user
from ..websocket_manager import manager

router = APIRouter(prefix="/api/admin", tags=["Admin Panel"])


@router.get("/stats")
def get_admin_stats(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    return {
        "total_users": db.query(User).count(),
        "active_users": db.query(User).filter(User.is_active == True).count(),
        "online_users": len(manager.active_connections),
        "total_conversations": db.query(Conversation).count(),
        "total_groups": db.query(Group).count(),
        "total_messages": db.query(Message).count(),
        "total_calls": db.query(Call).count(),
        "pending_reports": db.query(Report).filter(Report.status == "pending").count(),
        "system_health": {
            "status": "healthy",
            "database": "connected",
            "websocket_connections": sum(len(v) for v in manager.active_connections.values()),
        },
    }


@router.get("/users")
def admin_list_users(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    users = db.query(User).order_by(User.created_at.desc()).limit(200).all()
    return {"users": [serialize_user(u, include_email=True) for u in users]}


@router.patch("/users/{user_id}/toggle-active")
def admin_toggle_user_active(
    user_id: int,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    if user_id == admin.id:
        raise HTTPException(status_code=400, detail="Cannot suspend your own admin account.")
    user = db.query(User).filter(User.id == user_id).first()
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    user.is_active = not user.is_active
    db.commit()
    return {"id": user.id, "is_active": user.is_active}


@router.get("/groups")
def admin_list_groups(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    groups = db.query(Group).order_by(Group.created_at.desc()).limit(100).all()
    return {
        "groups": [
            {
                "id": g.id,
                "conversation_id": g.conversation_id,
                "name": g.name,
                "description": g.description,
                "member_count": len(g.conversation.members) if g.conversation else 0,
                "created_at": g.created_at.isoformat(),
            }
            for g in groups
        ]
    }


@router.delete("/groups/{group_id}")
def admin_delete_group(
    group_id: int,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    group = db.query(Group).filter(Group.id == group_id).first()
    if not group:
        raise HTTPException(status_code=404, detail="Group not found.")
    conv = group.conversation
    if conv:
        db.delete(conv)
    else:
        db.delete(group)
    db.commit()
    return {"message": "Group deleted."}


@router.get("/reports")
def admin_list_reports(
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    reports = db.query(Report).order_by(Report.created_at.desc()).limit(100).all()
    items = []
    for r in reports:
        reporter = db.query(User).filter(User.id == r.reporter_id).first() if r.reporter_id else None
        reported = db.query(User).filter(User.id == r.reported_user_id).first()
        items.append(
            {
                "id": r.id,
                "reason": r.reason,
                "details": r.details,
                "status": r.status,
                "created_at": r.created_at.isoformat(),
                "reporter": serialize_user(reporter) if reporter else None,
                "reported_user": serialize_user(reported) if reported else None,
            }
        )
    return {"reports": items}


@router.patch("/reports/{report_id}")
def admin_resolve_report(
    report_id: int,
    payload: ResolveReportRequest,
    admin: User = Depends(get_current_admin),
    db: Session = Depends(get_db),
):
    report = db.query(Report).filter(Report.id == report_id).first()
    if not report:
        raise HTTPException(status_code=404, detail="Report not found.")
    report.status = payload.status
    report.reviewed_by = admin.id
    report.resolved_at = datetime.now(timezone.utc)
    db.commit()
    return {"id": report.id, "status": report.status}
