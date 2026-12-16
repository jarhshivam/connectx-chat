from datetime import datetime
from typing import List, Optional
from pydantic import BaseModel, EmailStr, Field


# --- Auth ---
class RegisterRequest(BaseModel):
    email: EmailStr
    username: str = Field(..., min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_]+$")
    password: str = Field(..., min_length=6, max_length=128)
    display_name: str = Field(..., min_length=1, max_length=80)


class LoginRequest(BaseModel):
    email: EmailStr
    password: str


class RefreshRequest(BaseModel):
    refresh_token: str


class ForgotPasswordRequest(BaseModel):
    email: EmailStr


class ResetPasswordRequest(BaseModel):
    token: str
    new_password: str = Field(..., min_length=6, max_length=128)


class TokenResponse(BaseModel):
    access_token: str
    refresh_token: str
    token_type: str = "bearer"


# --- User & Profile ---
class UserProfileOut(BaseModel):
    display_name: str
    bio: str
    avatar_url: Optional[str] = None
    status_text: str
    privacy_last_seen: str
    privacy_profile_photo: str
    privacy_read_receipts: bool
    notifications_enabled: bool
    notification_sound: str
    theme_preference: str

    class Config:
        from_attributes = True


class UserOut(BaseModel):
    id: int
    email: Optional[str] = None
    username: str
    is_active: bool
    is_admin: bool
    is_online: bool
    last_seen: Optional[datetime] = None
    created_at: datetime
    profile: Optional[UserProfileOut] = None

    class Config:
        from_attributes = True


class UpdateProfileRequest(BaseModel):
    display_name: Optional[str] = Field(None, min_length=1, max_length=80)
    username: Optional[str] = Field(None, min_length=3, max_length=32, pattern=r"^[a-zA-Z0-9_]+$")
    bio: Optional[str] = Field(None, max_length=300)
    status_text: Optional[str] = Field(None, max_length=120)
    privacy_last_seen: Optional[str] = Field(None, pattern=r"^(everyone|contacts|nobody)$")
    privacy_profile_photo: Optional[str] = Field(None, pattern=r"^(everyone|contacts|nobody)$")
    privacy_read_receipts: Optional[bool] = None
    notifications_enabled: Optional[bool] = None
    notification_sound: Optional[str] = Field(None, max_length=50)
    theme_preference: Optional[str] = Field(None, pattern=r"^(dark|light|system)$")


class RegisterFCMRequest(BaseModel):
    fcm_token: str = Field(..., min_length=10, max_length=512)


# --- Conversations & Messages ---
class CreateDirectChatRequest(BaseModel):
    target_user_id: int


class CreateGroupRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=120)
    description: str = Field("", max_length=500)
    member_ids: List[int] = Field(default_factory=list)


class UpdateGroupRequest(BaseModel):
    name: Optional[str] = Field(None, min_length=1, max_length=120)
    description: Optional[str] = Field(None, max_length=500)
    avatar_url: Optional[str] = None


class GroupMemberActionRequest(BaseModel):
    user_id: int


class ConversationPrefsRequest(BaseModel):
    is_pinned: Optional[bool] = None
    is_archived: Optional[bool] = None
    is_muted: Optional[bool] = None


class AttachmentIn(BaseModel):
    file_name: str
    file_url: str
    file_type: str
    mime_type: str
    file_size: int
    thumbnail_url: Optional[str] = None


class SendMessageRequest(BaseModel):
    content: str = ""
    message_type: str = "text"
    reply_to_id: Optional[int] = None
    forwarded_from_id: Optional[int] = None
    attachments: List[AttachmentIn] = Field(default_factory=list)


class EditMessageRequest(BaseModel):
    content: str = Field(..., min_length=1, max_length=5000)


class ReactionRequest(BaseModel):
    emoji: str = Field(..., min_length=1, max_length=16)


class ForwardMessageRequest(BaseModel):
    target_conversation_ids: List[int] = Field(..., min_length=1)


# --- Reports ---
class CreateReportRequest(BaseModel):
    reported_user_id: int
    reported_message_id: Optional[int] = None
    reason: str = Field(..., min_length=2, max_length=120)
    details: str = Field("", max_length=2000)


class ResolveReportRequest(BaseModel):
    status: str = Field(..., pattern=r"^(reviewed|resolved|dismissed)$")
