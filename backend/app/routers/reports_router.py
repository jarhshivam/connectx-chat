from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import Report, User
from ..schemas import CreateReportRequest

router = APIRouter(prefix="/api/reports", tags=["Reports"])


@router.post("", status_code=201)
def create_report(
    payload: CreateReportRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.reported_user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot report yourself.")
    target = db.query(User).filter(User.id == payload.reported_user_id).first()
    if not target:
        raise HTTPException(status_code=404, detail="Reported user not found.")

    report = Report(
        reporter_id=current_user.id,
        reported_user_id=payload.reported_user_id,
        reported_message_id=payload.reported_message_id,
        reason=payload.reason.strip(),
        details=payload.details.strip(),
    )
    db.add(report)
    db.commit()
    db.refresh(report)
    return {"id": report.id, "status": report.status, "message": "Report submitted."}
