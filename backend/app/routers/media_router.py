import os
import uuid
from pathlib import Path
from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import FileResponse
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..config import get_settings
from ..database import get_db
from ..models import User

router = APIRouter(prefix="/api/media", tags=["Media"])
settings = get_settings()

ALLOWED_EXTENSIONS = {
    # Images
    ".jpg": "image",
    ".jpeg": "image",
    ".png": "image",
    ".gif": "image",
    ".webp": "image",
    # Videos
    ".mp4": "video",
    ".webm": "video",
    ".mov": "video",
    # Documents
    ".pdf": "pdf",
    ".doc": "document",
    ".docx": "document",
    ".txt": "document",
    ".csv": "document",
    ".xlsx": "document",
    ".zip": "document",
}


def _upload_root() -> Path:
    p = Path(settings.UPLOAD_DIR)
    p.mkdir(parents=True, exist_ok=True)
    return p


@router.post("/upload")
async def upload_file(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
):
    original_name = os.path.basename(file.filename or "file")
    ext = Path(original_name).suffix.lower()
    if ext not in ALLOWED_EXTENSIONS:
        raise HTTPException(
            status_code=400,
            detail=f"Unsupported file type '{ext}'. Allowed: {', '.join(sorted(ALLOWED_EXTENSIONS))}",
        )

    content = await file.read()
    max_bytes = settings.MAX_UPLOAD_MB * 1024 * 1024
    if len(content) > max_bytes:
        raise HTTPException(
            status_code=413,
            detail=f"File exceeds maximum size of {settings.MAX_UPLOAD_MB} MB.",
        )

    stored_name = f"{uuid.uuid4().hex}{ext}"
    dest = _upload_root() / stored_name
    dest.write_bytes(content)

    return {
        "file_name": original_name,
        "file_url": f"/api/media/files/{stored_name}",
        "file_type": ALLOWED_EXTENSIONS[ext],
        "mime_type": file.content_type or "application/octet-stream",
        "file_size": len(content),
    }


@router.post("/avatar")
async def upload_avatar(
    file: UploadFile = File(...),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    original_name = os.path.basename(file.filename or "avatar.png")
    ext = Path(original_name).suffix.lower()
    if ext not in {".jpg", ".jpeg", ".png", ".webp"}:
        raise HTTPException(status_code=400, detail="Avatar must be JPG, PNG, or WEBP.")

    content = await file.read()
    if len(content) > 5 * 1024 * 1024:
        raise HTTPException(status_code=413, detail="Avatar image must be under 5 MB.")

    stored_name = f"avatar_{current_user.id}_{uuid.uuid4().hex[:12]}{ext}"
    dest = _upload_root() / stored_name
    dest.write_bytes(content)

    avatar_url = f"/api/media/files/{stored_name}"
    if current_user.profile:
        current_user.profile.avatar_url = avatar_url
        db.commit()

    return {"avatar_url": avatar_url}


@router.get("/files/{filename}")
def get_uploaded_file(filename: str):
    safe_name = os.path.basename(filename)
    target = _upload_root() / safe_name
    if not target.exists() or not target.is_file():
        raise HTTPException(status_code=404, detail="File not found.")
    return FileResponse(target, filename=safe_name)
