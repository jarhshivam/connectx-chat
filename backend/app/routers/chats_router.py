import json
import secrets
from datetime import datetime, timezone
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.orm import Session

from ..auth import get_current_user
from ..database import get_db
from ..models import (
    Conversation,
    ConversationMember,
    Group,
    Message,
    MessageAttachment,
    MessageReaction,
    MessageReceipt,
    Notification,
    User,
)
from ..schemas import (
    ConversationPrefsRequest,
    CreateDirectChatRequest,
    CreateGroupRequest,
    EditMessageRequest,
    ForwardMessageRequest,
    GroupMemberActionRequest,
    ReactionRequest,
    SendMessageRequest,
    UpdateGroupRequest,
)
from ..serializers import is_blocked_between, serialize_conversation, serialize_message
from ..websocket_manager import manager

router = APIRouter(prefix="/api/chats", tags=["Chats & Messages"])


def _require_member(db: Session, conversation_id: int, user_id: int) -> ConversationMember:
    m = (
        db.query(ConversationMember)
        .filter(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == user_id,
        )
        .first()
    )
    if not m:
        raise HTTPException(status_code=403, detail="You are not a member of this conversation.")
    return m


def _member_ids(db: Session, conversation_id: int) -> list[int]:
    rows = (
        db.query(ConversationMember.user_id)
        .filter(ConversationMember.conversation_id == conversation_id)
        .all()
    )
    return [r[0] for r in rows]


@router.get("")
def list_conversations(
    q: str = Query("", max_length=100),
    include_archived: bool = Query(False),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    memberships = (
        db.query(ConversationMember)
        .filter(ConversationMember.user_id == current_user.id)
        .all()
    )
    items = []
    for m in memberships:
        if not include_archived and m.is_archived:
            continue
        conv_dict = serialize_conversation(m.conversation, current_user.id, db)
        if q.strip():
            term = q.strip().lower()
            title_match = term in (conv_dict["title"] or "").lower()
            last_msg_match = term in (
                (conv_dict["last_message"]["content"] if conv_dict["last_message"] else "") or ""
            ).lower()
            if not (title_match or last_msg_match):
                continue
        items.append(conv_dict)

    items.sort(key=lambda c: (not c["is_pinned"], c["last_message_at"]), reverse=False)
    # Sort pinned first, then most recent last_message_at descending
    items.sort(key=lambda c: c["last_message_at"], reverse=True)
    items.sort(key=lambda c: c["is_pinned"], reverse=True)
    return {"conversations": items}


@router.post("/direct")
def create_or_get_direct_chat(
    payload: CreateDirectChatRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if payload.target_user_id == current_user.id:
        raise HTTPException(status_code=400, detail="Cannot start a direct chat with yourself.")
    target = db.query(User).filter(User.id == payload.target_user_id, User.is_active == True).first()
    if not target:
        raise HTTPException(status_code=404, detail="Target user not found.")
    if is_blocked_between(db, current_user.id, target.id):
        raise HTTPException(status_code=403, detail="Messaging is blocked between these users.")

    my_directs = (
        db.query(Conversation)
        .join(ConversationMember)
        .filter(Conversation.type == "direct", ConversationMember.user_id == current_user.id)
        .all()
    )
    for conv in my_directs:
        m_ids = {m.user_id for m in conv.members}
        if m_ids == {current_user.id, target.id}:
            return serialize_conversation(conv, current_user.id, db)

    conv = Conversation(type="direct", created_by=current_user.id)
    db.add(conv)
    db.flush()
    db.add(ConversationMember(conversation_id=conv.id, user_id=current_user.id, role="member"))
    db.add(ConversationMember(conversation_id=conv.id, user_id=target.id, role="member"))
    db.commit()
    db.refresh(conv)
    return serialize_conversation(conv, current_user.id, db)


@router.post("/groups", status_code=201)
async def create_group(
    payload: CreateGroupRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    conv = Conversation(type="group", title=payload.name.strip(), created_by=current_user.id)
    db.add(conv)
    db.flush()

    group = Group(
        conversation_id=conv.id,
        name=payload.name.strip(),
        description=payload.description.strip(),
        invite_code=secrets.token_urlsafe(8),
        created_by=current_user.id,
    )
    db.add(group)
    db.add(ConversationMember(conversation_id=conv.id, user_id=current_user.id, role="owner"))

    unique_members = {uid for uid in payload.member_ids if uid != current_user.id}
    valid_users = db.query(User).filter(User.id.in_(unique_members), User.is_active == True).all() if unique_members else []
    for u in valid_users:
        db.add(ConversationMember(conversation_id=conv.id, user_id=u.id, role="member"))

    sys_msg = Message(
        conversation_id=conv.id,
        sender_id=current_user.id,
        content=f"created group \"{group.name}\"",
        message_type="system",
    )
    db.add(sys_msg)
    db.commit()
    db.refresh(conv)

    member_ids = [current_user.id] + [u.id for u in valid_users]
    await manager.broadcast_to_users(
        member_ids,
        {"event": "conversation:updated", "conversation_id": conv.id},
    )
    return serialize_conversation(conv, current_user.id, db)


@router.put("/groups/{conversation_id}")
def update_group(
    conversation_id: int,
    payload: UpdateGroupRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    member = _require_member(db, conversation_id, current_user.id)
    if member.role not in ("owner", "admin"):
        raise HTTPException(status_code=403, detail="Only group admins can update group settings.")
    group = db.query(Group).filter(Group.conversation_id == conversation_id).first()
    if not group:
        raise HTTPException(status_code=404, detail="Group not found.")
    if payload.name is not None:
        group.name = payload.name.strip()
        group.conversation.title = group.name
    if payload.description is not None:
        group.description = payload.description.strip()
    if payload.avatar_url is not None:
        group.avatar_url = payload.avatar_url
        group.conversation.avatar_url = payload.avatar_url
    db.commit()
    return serialize_conversation(group.conversation, current_user.id, db)


@router.post("/groups/{conversation_id}/members")
def add_group_member(
    conversation_id: int,
    payload: GroupMemberActionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    member = _require_member(db, conversation_id, current_user.id)
    if member.role not in ("owner", "admin"):
        raise HTTPException(status_code=403, detail="Only group admins can add members.")
    target = db.query(User).filter(User.id == payload.user_id, User.is_active == True).first()
    if not target:
        raise HTTPException(status_code=404, detail="User not found.")
    exists = (
        db.query(ConversationMember)
        .filter(
            ConversationMember.conversation_id == conversation_id,
            ConversationMember.user_id == payload.user_id,
        )
        .first()
    )
    if not exists:
        db.add(ConversationMember(conversation_id=conversation_id, user_id=payload.user_id, role="member"))
        db.commit()
    conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
    return serialize_conversation(conv, current_user.id, db)


@router.delete("/groups/{conversation_id}/members/{user_id}")
def remove_group_member(
    conversation_id: int,
    user_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    member = _require_member(db, conversation_id, current_user.id)
    if user_id != current_user.id and member.role not in ("owner", "admin"):
        raise HTTPException(status_code=403, detail="Only group admins can remove other members.")
    db.query(ConversationMember).filter(
        ConversationMember.conversation_id == conversation_id,
        ConversationMember.user_id == user_id,
    ).delete()
    db.commit()
    return {"message": "Member removed."}


@router.patch("/{conversation_id}/preferences")
def update_conversation_preferences(
    conversation_id: int,
    payload: ConversationPrefsRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    member = _require_member(db, conversation_id, current_user.id)
    if payload.is_pinned is not None:
        member.is_pinned = payload.is_pinned
    if payload.is_archived is not None:
        member.is_archived = payload.is_archived
    if payload.is_muted is not None:
        member.is_muted = payload.is_muted
    db.commit()
    return {
        "is_pinned": member.is_pinned,
        "is_archived": member.is_archived,
        "is_muted": member.is_muted,
    }


@router.get("/{conversation_id}/messages")
def list_messages(
    conversation_id: int,
    q: str = Query("", max_length=120),
    limit: int = Query(60, ge=1, le=200),
    offset: int = Query(0, ge=0),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_member(db, conversation_id, current_user.id)
    query = db.query(Message).filter(Message.conversation_id == conversation_id)
    if q.strip():
        query = query.filter(Message.content.ilike(f"%{q.strip()}%"), Message.is_deleted == False)
    total = query.count()
    msgs = (
        query.order_by(Message.created_at.desc(), Message.id.desc())
        .offset(offset)
        .limit(limit)
        .all()
    )
    msgs.reverse()
    return {
        "total": total,
        "messages": [serialize_message(m, db) for m in msgs],
    }


@router.post("/{conversation_id}/messages", status_code=201)
async def send_message(
    conversation_id: int,
    payload: SendMessageRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    _require_member(db, conversation_id, current_user.id)
    conv = db.query(Conversation).filter(Conversation.id == conversation_id).first()
    if not conv:
        raise HTTPException(status_code=404, detail="Conversation not found.")

    if not payload.content.strip() and not payload.attachments:
        raise HTTPException(status_code=400, detail="Message content or attachment is required.")

    members = (
        db.query(ConversationMember)
        .filter(ConversationMember.conversation_id == conversation_id)
        .all()
    )
    if conv.type == "direct":
        other_ids = [m.user_id for m in members if m.user_id != current_user.id]
        if other_ids and is_blocked_between(db, current_user.id, other_ids[0]):
            raise HTTPException(status_code=403, detail="You cannot send messages to this user.")

    msg = Message(
        conversation_id=conversation_id,
        sender_id=current_user.id,
        content=payload.content.strip(),
        message_type=payload.message_type,
        reply_to_id=payload.reply_to_id,
        forwarded_from_id=payload.forwarded_from_id,
    )
    db.add(msg)
    db.flush()

    for att in payload.attachments:
        db.add(
            MessageAttachment(
                message_id=msg.id,
                file_name=att.file_name,
                file_url=att.file_url,
                file_type=att.file_type,
                mime_type=att.mime_type,
                file_size=att.file_size,
                thumbnail_url=att.thumbnail_url,
            )
        )

    now = datetime.now(timezone.utc)
    conv.last_message_at = now

    sender_name = current_user.profile.display_name if current_user.profile else current_user.username
    recipient_ids = []
    for m in members:
        if m.user_id == current_user.id:
            continue
        recipient_ids.append(m.user_id)
        m.unread_count = (m.unread_count or 0) + 1
        is_online = manager.is_user_online(m.user_id)
        db.add(
            MessageReceipt(
                message_id=msg.id,
                user_id=m.user_id,
                status="delivered" if is_online else "sent",
                delivered_at=now if is_online else None,
            )
        )
        if not m.is_muted:
            db.add(
                Notification(
                    user_id=m.user_id,
                    type="message",
                    title=sender_name if conv.type == "direct" else f"{sender_name} in {conv.title or 'Group'}",
                    body=payload.content.strip()[:160] or f"Sent a {payload.message_type}",
                    data_json=json.dumps({"conversation_id": conversation_id, "message_id": msg.id}),
                )
            )

    db.commit()
    db.refresh(msg)
    serialized = serialize_message(msg, db)

    await manager.broadcast_to_users(
        [current_user.id] + recipient_ids,
        {"event": "message:new", "conversation_id": conversation_id, "message": serialized},
    )
    return serialized


@router.put("/messages/{message_id}")
async def edit_message(
    message_id: int,
    payload: EditMessageRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    msg = db.query(Message).filter(Message.id == message_id).first()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found.")
    if msg.sender_id != current_user.id:
        raise HTTPException(status_code=403, detail="You can only edit your own messages.")
    if msg.is_deleted:
        raise HTTPException(status_code=400, detail="Cannot edit a deleted message.")

    msg.content = payload.content.strip()
    msg.is_edited = True
    msg.edited_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(msg)
    serialized = serialize_message(msg, db)

    await manager.broadcast_to_users(
        _member_ids(db, msg.conversation_id),
        {"event": "message:edited", "conversation_id": msg.conversation_id, "message": serialized},
    )
    return serialized


@router.delete("/messages/{message_id}")
async def delete_message(
    message_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    msg = db.query(Message).filter(Message.id == message_id).first()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found.")
    member = _require_member(db, msg.conversation_id, current_user.id)
    if msg.sender_id != current_user.id and member.role not in ("owner", "admin") and not current_user.is_admin:
        raise HTTPException(status_code=403, detail="Not permitted to delete this message.")

    msg.is_deleted = True
    msg.deleted_at = datetime.now(timezone.utc)
    msg.content = ""
    db.commit()
    db.refresh(msg)
    serialized = serialize_message(msg, db)

    await manager.broadcast_to_users(
        _member_ids(db, msg.conversation_id),
        {"event": "message:deleted", "conversation_id": msg.conversation_id, "message": serialized},
    )
    return serialized


@router.post("/messages/{message_id}/reactions")
async def toggle_reaction(
    message_id: int,
    payload: ReactionRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    msg = db.query(Message).filter(Message.id == message_id).first()
    if not msg:
        raise HTTPException(status_code=404, detail="Message not found.")
    _require_member(db, msg.conversation_id, current_user.id)

    existing = (
        db.query(MessageReaction)
        .filter(
            MessageReaction.message_id == message_id,
            MessageReaction.user_id == current_user.id,
            MessageReaction.emoji == payload.emoji,
        )
        .first()
    )
    if existing:
        db.delete(existing)
    else:
        db.add(MessageReaction(message_id=message_id, user_id=current_user.id, emoji=payload.emoji))
    db.commit()
    db.refresh(msg)
    serialized = serialize_message(msg, db)

    await manager.broadcast_to_users(
        _member_ids(db, msg.conversation_id),
        {"event": "message:reaction", "conversation_id": msg.conversation_id, "message": serialized},
    )
    return serialized


@router.post("/messages/{message_id}/forward")
async def forward_message(
    message_id: int,
    payload: ForwardMessageRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    orig = db.query(Message).filter(Message.id == message_id).first()
    if not orig or orig.is_deleted:
        raise HTTPException(status_code=404, detail="Original message not found.")
    _require_member(db, orig.conversation_id, current_user.id)

    created = []
    now = datetime.now(timezone.utc)
    for target_conv_id in payload.target_conversation_ids:
        _require_member(db, target_conv_id, current_user.id)
        fwd = Message(
            conversation_id=target_conv_id,
            sender_id=current_user.id,
            content=orig.content,
            message_type=orig.message_type,
            forwarded_from_id=orig.id,
        )
        db.add(fwd)
        db.flush()
        for a in orig.attachments:
            db.add(
                MessageAttachment(
                    message_id=fwd.id,
                    file_name=a.file_name,
                    file_url=a.file_url,
                    file_type=a.file_type,
                    mime_type=a.mime_type,
                    file_size=a.file_size,
                    thumbnail_url=a.thumbnail_url,
                )
            )
        conv = db.query(Conversation).filter(Conversation.id == target_conv_id).first()
        if conv:
            conv.last_message_at = now
        m_ids = _member_ids(db, target_conv_id)
        for uid in m_ids:
            if uid != current_user.id:
                mem = (
                    db.query(ConversationMember)
                    .filter(
                        ConversationMember.conversation_id == target_conv_id,
                        ConversationMember.user_id == uid,
                    )
                    .first()
                )
                if mem:
                    mem.unread_count = (mem.unread_count or 0) + 1
        db.commit()
        db.refresh(fwd)
        ser = serialize_message(fwd, db)
        created.append(ser)
        await manager.broadcast_to_users(
            m_ids,
            {"event": "message:new", "conversation_id": target_conv_id, "message": ser},
        )
    return {"forwarded": created}


@router.post("/{conversation_id}/read")
async def mark_conversation_read(
    conversation_id: int,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    member = _require_member(db, conversation_id, current_user.id)
    member.unread_count = 0
    now = datetime.now(timezone.utc)

    unread_receipts = (
        db.query(MessageReceipt)
        .join(Message)
        .filter(
            Message.conversation_id == conversation_id,
            MessageReceipt.user_id == current_user.id,
            MessageReceipt.status != "read",
        )
        .all()
    )
    for rc in unread_receipts:
        rc.status = "read"
        if not rc.delivered_at:
            rc.delivered_at = now
        rc.read_at = now

    db.commit()
    await manager.broadcast_to_users(
        _member_ids(db, conversation_id),
        {
            "event": "message:read",
            "conversation_id": conversation_id,
            "reader_id": current_user.id,
            "read_at": now.isoformat(),
        },
        exclude_user_id=current_user.id,
    )
    return {"message": "Conversation marked as read."}
