from sqlalchemy.orm import Session
from .models import (
    BlockedUser,
    Conversation,
    ConversationMember,
    Message,
    User,
)


def is_blocked_between(db: Session, user_a: int, user_b: int) -> bool:
    return (
        db.query(BlockedUser)
        .filter(
            ((BlockedUser.blocker_id == user_a) & (BlockedUser.blocked_id == user_b))
            | ((BlockedUser.blocker_id == user_b) & (BlockedUser.blocked_id == user_a))
        )
        .first()
        is not None
    )


def serialize_user(user: User, include_email: bool = False) -> dict:
    p = user.profile
    data = {
        "id": user.id,
        "username": user.username,
        "is_active": user.is_active,
        "is_admin": user.is_admin,
        "is_online": user.is_online,
        "last_seen": user.last_seen.isoformat() if user.last_seen else None,
        "created_at": user.created_at.isoformat() if user.created_at else None,
        "profile": {
            "display_name": p.display_name if p else user.username,
            "bio": p.bio if p else "",
            "avatar_url": p.avatar_url if p else None,
            "status_text": p.status_text if p else "Available",
            "privacy_last_seen": p.privacy_last_seen if p else "everyone",
            "privacy_profile_photo": p.privacy_profile_photo if p else "everyone",
            "privacy_read_receipts": p.privacy_read_receipts if p else True,
            "notifications_enabled": p.notifications_enabled if p else True,
            "notification_sound": p.notification_sound if p else "default",
            "theme_preference": p.theme_preference if p else "dark",
        },
    }
    if include_email:
        data["email"] = user.email
    return data


def serialize_message(msg: Message, db: Session) -> dict:
    sender_data = None
    if msg.sender:
        sender_data = {
            "id": msg.sender.id,
            "username": msg.sender.username,
            "display_name": msg.sender.profile.display_name if msg.sender.profile else msg.sender.username,
            "avatar_url": msg.sender.profile.avatar_url if msg.sender.profile else None,
        }

    reply_preview = None
    if msg.reply_to_id:
        parent = db.query(Message).filter(Message.id == msg.reply_to_id).first()
        if parent:
            reply_preview = {
                "id": parent.id,
                "sender_name": (
                    parent.sender.profile.display_name
                    if parent.sender and parent.sender.profile
                    else (parent.sender.username if parent.sender else "Deleted")
                ),
                "content": "This message was deleted" if parent.is_deleted else parent.content[:120],
                "message_type": parent.message_type,
            }

    return {
        "id": msg.id,
        "conversation_id": msg.conversation_id,
        "sender_id": msg.sender_id,
        "sender": sender_data,
        "content": "This message was deleted" if msg.is_deleted else msg.content,
        "message_type": msg.message_type,
        "reply_to_id": msg.reply_to_id,
        "reply_preview": reply_preview,
        "forwarded_from_id": msg.forwarded_from_id,
        "is_edited": msg.is_edited,
        "edited_at": msg.edited_at.isoformat() if msg.edited_at else None,
        "is_deleted": msg.is_deleted,
        "created_at": msg.created_at.isoformat(),
        "attachments": []
        if msg.is_deleted
        else [
            {
                "id": a.id,
                "file_name": a.file_name,
                "file_url": a.file_url,
                "file_type": a.file_type,
                "mime_type": a.mime_type,
                "file_size": a.file_size,
                "thumbnail_url": a.thumbnail_url,
            }
            for a in msg.attachments
        ],
        "reactions": [
            {"id": r.id, "user_id": r.user_id, "emoji": r.emoji}
            for r in msg.reactions
        ],
        "receipts": [
            {
                "user_id": rc.user_id,
                "status": rc.status,
                "delivered_at": rc.delivered_at.isoformat() if rc.delivered_at else None,
                "read_at": rc.read_at.isoformat() if rc.read_at else None,
            }
            for rc in msg.receipts
        ],
    }


def serialize_conversation(conv: Conversation, current_user_id: int, db: Session) -> dict:
    membership = (
        db.query(ConversationMember)
        .filter(
            ConversationMember.conversation_id == conv.id,
            ConversationMember.user_id == current_user_id,
        )
        .first()
    )
    members = (
        db.query(ConversationMember)
        .filter(ConversationMember.conversation_id == conv.id)
        .all()
    )
    member_list = []
    other_user = None
    for m in members:
        u = m.user
        if not u:
            continue
        u_dict = serialize_user(u)
        u_dict["role"] = m.role
        member_list.append(u_dict)
        if conv.type == "direct" and u.id != current_user_id:
            other_user = u_dict

    last_msg = (
        db.query(Message)
        .filter(Message.conversation_id == conv.id)
        .order_by(Message.created_at.desc(), Message.id.desc())
        .first()
    )

    title = conv.title
    avatar_url = conv.avatar_url
    if conv.type == "direct" and other_user:
        title = other_user["profile"]["display_name"]
        avatar_url = other_user["profile"]["avatar_url"]
    elif conv.type == "group" and conv.group:
        title = conv.group.name
        avatar_url = conv.group.avatar_url or conv.avatar_url

    return {
        "id": conv.id,
        "type": conv.type,
        "title": title or "Conversation",
        "avatar_url": avatar_url,
        "description": conv.group.description if conv.group else None,
        "is_pinned": membership.is_pinned if membership else False,
        "is_archived": membership.is_archived if membership else False,
        "is_muted": membership.is_muted if membership else False,
        "unread_count": membership.unread_count if membership else 0,
        "last_message_at": conv.last_message_at.isoformat() if conv.last_message_at else conv.created_at.isoformat(),
        "last_message": serialize_message(last_msg, db) if last_msg else None,
        "other_user": other_user,
        "members": member_list,
    }
